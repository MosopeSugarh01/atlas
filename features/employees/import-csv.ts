import Papa from "papaparse";
import type { ZodIssue } from "zod";
import { createEmployeeSchema } from "@/features/employees/validations/employee.schema";
import { hasPermission } from "@/lib/permissions/rbac";
import { sanitizeErrorMessage } from "@/lib/utils/error";
import { PERMISSIONS, type PermissionKey } from "@/types/permissions.types";
import type { EmploymentStatus, EmploymentType } from "@/types/database.types";

export const EMPLOYEE_IMPORT_PERMISSION = PERMISSIONS.EMPLOYEES_CREATE;
export const EMPLOYEE_IMPORT_MAX_BYTES = 1024 * 1024;
export const EMPLOYEE_IMPORT_MAX_ROWS = 500;

export const EMPLOYEE_IMPORT_CONFLICT_MESSAGE =
  "This import conflicts with existing employee records. No employees were imported.";

export const EMPLOYEE_IMPORT_HEADERS = [
  "employee_number",
  "first_name",
  "last_name",
  "email",
  "phone",
  "job_title",
  "department",
  "manager",
  "employment_type",
  "employment_status",
  "start_date",
] as const;

export type EmployeeImportHeader = (typeof EMPLOYEE_IMPORT_HEADERS)[number];

const HEADER_SET = new Set<string>(EMPLOYEE_IMPORT_HEADERS);

const CSV_MIME_TYPES = new Set([
  "",
  "text/csv",
  "application/csv",
  "text/plain",
  "application/vnd.ms-excel",
  "application/octet-stream",
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ImportRowError = {
  rowNumber: number;
  field: string;
  message: string;
};

export type EmployeeImportPreview = {
  fileName: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errors: ImportRowError[];
};

export type EmployeeImportInsert = {
  id: string;
  organization_id: string;
  user_id: null;
  employee_number: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  job_title: string | null;
  department_id: string | null;
  manager_id: string | null;
  employment_type: EmploymentType;
  employment_status: EmploymentStatus;
  start_date: string | null;
};

export type ImportDepartmentRecord = {
  id: string;
  organizationId: string;
  name: string;
  status: "active" | "archived";
};

export type ImportEmployeeRecord = {
  id: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  email: string;
  employeeNumber: string | null;
};

export type EmployeeImportLookup = {
  sessionOrganizationId: string;
  departments: ImportDepartmentRecord[];
  employees: ImportEmployeeRecord[];
};

export type ParsedEmployeeImportRow = {
  rowNumber: number;
  cells: Record<EmployeeImportHeader, string>;
};

export type EmployeeImportValidation = {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errors: ImportRowError[];
  insertRows: EmployeeImportInsert[];
};

type FileAssessment = { ok: true } | { ok: false; message: string };

type ParsedEmployeeCsv =
  | { ok: false; message: string }
  | { ok: true; rows: ParsedEmployeeImportRow[] };

export function getEmployeeImportAccessError(input: {
  permissions: PermissionKey[] | null | undefined;
  organizationId: string | null;
}): string | null {
  if (!hasPermission(input.permissions, EMPLOYEE_IMPORT_PERMISSION)) {
    return "You don't have permission to perform this action.";
  }

  if (!input.organizationId) {
    return "No active organization found.";
  }

  return null;
}

export function assessImportFile(file: {
  name: string;
  type: string;
  size: number;
}): FileAssessment {
  const name = file.name.trim().toLowerCase();
  if (!name.endsWith(".csv")) {
    return { ok: false, message: "Please upload a CSV file." };
  }

  const mimeType = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!CSV_MIME_TYPES.has(mimeType)) {
    return { ok: false, message: "Please upload a CSV file." };
  }

  if (file.size <= 0) {
    return { ok: false, message: "The CSV file is empty." };
  }

  if (file.size > EMPLOYEE_IMPORT_MAX_BYTES) {
    return { ok: false, message: "The CSV file must be 1 MB or smaller." };
  }

  return { ok: true };
}

export function parseEmployeeCsv(text: string): ParsedEmployeeCsv {
  if (new TextEncoder().encode(text).length > EMPLOYEE_IMPORT_MAX_BYTES) {
    return { ok: false, message: "The CSV file must be 1 MB or smaller." };
  }

  if (text.trim() === "") {
    return { ok: false, message: "The CSV file is empty." };
  }

  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: false,
    delimiter: ",",
  });

  if (
    parsed.errors.some(
      (error) =>
        error.type === "Quotes" ||
        error.code === "MissingQuotes" ||
        error.code === "InvalidQuotes"
    )
  ) {
    return {
      ok: false,
      message: "The CSV file is malformed and could not be read.",
    };
  }

  const records = parsed.data.filter((row): row is string[] => Array.isArray(row));
  const headerIndex = records.findIndex((row) => !isBlankRow(row));
  if (headerIndex === -1) {
    return { ok: false, message: "The CSV file is empty." };
  }

  const headerCells = records[headerIndex].map((cell, index) => {
    const value = `${cell ?? ""}`;
    const withoutBom = index === 0 ? value.replace(/^\uFEFF/, "") : value;
    return withoutBom.trim();
  });

  const headerError = validateHeaders(headerCells);
  if (headerError) {
    return { ok: false, message: headerError };
  }

  const headerIndexes = new Map<EmployeeImportHeader, number>();
  headerCells.forEach((header, index) => {
    if (isEmployeeImportHeader(header)) {
      headerIndexes.set(header, index);
    }
  });

  const rows: ParsedEmployeeImportRow[] = [];
  for (let index = headerIndex + 1; index < records.length; index += 1) {
    const record = records[index];
    if (isBlankRow(record)) {
      continue;
    }

    const cells = {} as Record<EmployeeImportHeader, string>;
    for (const header of EMPLOYEE_IMPORT_HEADERS) {
      const columnIndex = headerIndexes.get(header);
      cells[header] =
        columnIndex === undefined ? "" : `${record[columnIndex] ?? ""}`;
    }

    rows.push({
      rowNumber: index + 1,
      cells,
    });
  }

  if (rows.length === 0) {
    return {
      ok: false,
      message: "The CSV file does not contain any employee rows.",
    };
  }

  if (rows.length > EMPLOYEE_IMPORT_MAX_ROWS) {
    return {
      ok: false,
      message: "The CSV file contains more than 500 employee rows.",
    };
  }

  return { ok: true, rows };
}

export function validateEmployeeImport(
  rows: ParsedEmployeeImportRow[],
  lookup: EmployeeImportLookup
): EmployeeImportValidation {
  const departments = indexDepartments(
    lookup.departments,
    lookup.sessionOrganizationId
  );
  // Pre-assign ids so a manager named in this same file can be referenced
  // before any row is inserted. PostgreSQL accepts those references in one
  // multi-row INSERT, including when the report appears before the manager.
  const rowIds = new Map<ParsedEmployeeImportRow, string>();
  const fileEmployees: ImportEmployeeRecord[] = rows.map((row) => {
    const id = crypto.randomUUID();
    rowIds.set(row, id);
    return {
      id,
      organizationId: lookup.sessionOrganizationId,
      firstName: row.cells.first_name,
      lastName: row.cells.last_name,
      email: row.cells.email,
      employeeNumber: row.cells.employee_number.trim() || null,
    };
  });
  const managers = indexManagers(
    [...lookup.employees, ...fileEmployees],
    lookup.sessionOrganizationId
  );
  const existingNumbers = new Set<string>();
  const existingEmails = new Set<string>();

  for (const employee of lookup.employees) {
    if (employee.organizationId !== lookup.sessionOrganizationId) {
      continue;
    }
    if (employee.employeeNumber) {
      existingNumbers.add(employee.employeeNumber);
    }
    if (employee.email.trim()) {
      existingEmails.add(employee.email.trim().toLowerCase());
    }
  }

  const duplicateNumbers = duplicateKeys(
    rows.map((row) => row.cells.employee_number.trim())
  );
  const duplicateEmails = duplicateKeys(
    rows.map((row) => row.cells.email.trim().toLowerCase())
  );

  const errors: ImportRowError[] = [];
  const validInserts: EmployeeImportInsert[] = [];

  for (const row of rows) {
    const rowErrors: ImportRowError[] = [];
    const parsed = createEmployeeSchema.safeParse({
      employee_number: row.cells.employee_number,
      first_name: row.cells.first_name,
      last_name: row.cells.last_name,
      email: row.cells.email,
      phone: row.cells.phone,
      job_title: row.cells.job_title,
      employment_type: blankToUndefined(row.cells.employment_type),
      employment_status: blankToUndefined(row.cells.employment_status),
      start_date: blankToUndefined(row.cells.start_date),
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        rowErrors.push(toRowError(row.rowNumber, issue));
      }
    }

    const employeeNumber = row.cells.employee_number.trim();
    if (employeeNumber && duplicateNumbers.has(employeeNumber)) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        field: "employee_number",
        message: `Employee number "${employeeNumber}" is duplicated in this file.`,
      });
    }
    if (employeeNumber && existingNumbers.has(employeeNumber)) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        field: "employee_number",
        message: `Employee number "${employeeNumber}" already exists in your organization.`,
      });
    }

    const email = row.cells.email.trim().toLowerCase();
    if (email && duplicateEmails.has(email)) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        field: "email",
        message: `Email "${email}" is duplicated in this file.`,
      });
    }
    if (email && existingEmails.has(email)) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        field: "email",
        message: `Email "${email}" already exists in your organization.`,
      });
    }

    const department = resolveDepartment(row.cells.department, departments);
    if (department.error) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        field: "department",
        message: department.error,
      });
    }

    const manager = resolveManager(row, managers);
    if (manager.error) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        field: "manager",
        message: manager.error,
      });
    }

    if (rowErrors.length > 0 || !parsed.success) {
      errors.push(...rowErrors);
      continue;
    }

    const rowId = rowIds.get(row);
    if (!rowId) {
      errors.push({
        rowNumber: row.rowNumber,
        field: "row",
        message: "The import row could not be prepared.",
      });
      continue;
    }

    validInserts.push({
      id: rowId,
      organization_id: lookup.sessionOrganizationId,
      user_id: null,
      employee_number: parsed.data.employee_number,
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      email: parsed.data.email,
      phone: parsed.data.phone ? parsed.data.phone : null,
      job_title: parsed.data.job_title ? parsed.data.job_title : null,
      department_id: department.id,
      manager_id: manager.id,
      employment_type: parsed.data.employment_type,
      employment_status: parsed.data.employment_status,
      start_date: parsed.data.start_date ? parsed.data.start_date : null,
    });
  }

  errors.sort(
    (left, right) =>
      left.rowNumber - right.rowNumber || left.field.localeCompare(right.field)
  );

  const invalidRows = new Set(errors.map((error) => error.rowNumber)).size;
  const canInsert = errors.length === 0;

  return {
    totalRows: rows.length,
    validRows: rows.length - invalidRows,
    invalidRows,
    errors,
    insertRows: canInsert ? validInserts : [],
  };
}

export function prepareEmployeeImport(
  text: string,
  lookup: EmployeeImportLookup
): { ok: false; message: string } | ({ ok: true } & EmployeeImportValidation) {
  const parsed = parseEmployeeCsv(text);
  if (!parsed.ok) {
    return parsed;
  }

  return { ok: true, ...validateEmployeeImport(parsed.rows, lookup) };
}

export function shouldCommitEmployeeImport(
  validation: EmployeeImportValidation
): boolean {
  return (
    validation.totalRows > 0 &&
    validation.invalidRows === 0 &&
    validation.errors.length === 0 &&
    validation.insertRows.length === validation.totalRows
  );
}

export function toEmployeeImportPreview(
  fileName: string,
  validation: EmployeeImportValidation
): EmployeeImportPreview {
  return {
    fileName,
    totalRows: validation.totalRows,
    validRows: validation.validRows,
    invalidRows: validation.invalidRows,
    errors: validation.errors,
  };
}

export function mapEmployeeImportInsertError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : "";

  if (
    code === "23505" ||
    message.includes("uq_employee_number_per_org") ||
    message.includes("uq_employee_email_per_org")
  ) {
    return EMPLOYEE_IMPORT_CONFLICT_MESSAGE;
  }

  return sanitizeErrorMessage(error);
}

function validateHeaders(headers: string[]): string | null {
  const counts = new Map<string, number>();
  for (const header of headers) {
    counts.set(header, (counts.get(header) ?? 0) + 1);
  }

  const duplicate = Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .map(([header]) => header);
  const missing = EMPLOYEE_IMPORT_HEADERS.filter((header) => !counts.has(header));
  const unknown = headers.filter((header) => !HEADER_SET.has(header));

  if (duplicate.length === 0 && missing.length === 0 && unknown.length === 0) {
    return null;
  }

  const problems: string[] = [];
  if (duplicate.length > 0) {
    problems.push(`Duplicate columns: ${duplicate.join(", ")}.`);
  }
  if (missing.length > 0) {
    problems.push(`Missing required columns: ${missing.join(", ")}.`);
  }
  if (unknown.length > 0) {
    problems.push(`Unknown columns: ${unknown.join(", ")}.`);
  }

  return `The CSV headers are invalid. ${problems.join(" ")}`;
}

function isEmployeeImportHeader(value: string): value is EmployeeImportHeader {
  return HEADER_SET.has(value);
}

function isBlankRow(row: string[] | undefined): boolean {
  if (!row || row.length === 0) {
    return true;
  }

  return row.every((cell) => `${cell ?? ""}`.trim() === "");
}

function blankToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? undefined : trimmed;
}

function toRowError(rowNumber: number, issue: ZodIssue): ImportRowError {
  const field = typeof issue.path[0] === "string" ? issue.path[0] : "row";

  if (issue.code === "invalid_enum_value" && field === "employment_type") {
    return {
      rowNumber,
      field,
      message: "Employment type must be full_time, part_time, contract, or intern.",
    };
  }

  if (issue.code === "invalid_enum_value" && field === "employment_status") {
    return {
      rowNumber,
      field,
      message:
        "Employment status must be invited, onboarding, active, suspended, or offboarded.",
    };
  }

  return {
    rowNumber,
    field,
    message: issue.message,
  };
}

function duplicateKeys(values: string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (!value) {
      continue;
    }
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return new Set(
    Array.from(counts.entries())
      .filter(([, count]) => count > 1)
      .map(([value]) => value)
  );
}

function indexDepartments(
  departments: ImportDepartmentRecord[],
  organizationId: string
): Map<string, { active: ImportDepartmentRecord[]; archived: ImportDepartmentRecord[] }> {
  const index = new Map<
    string,
    { active: ImportDepartmentRecord[]; archived: ImportDepartmentRecord[] }
  >();

  for (const department of departments) {
    if (department.organizationId !== organizationId) {
      continue;
    }

    const key = department.name.trim().toLowerCase();
    const bucket = index.get(key) ?? { active: [], archived: [] };
    if (department.status === "active") {
      bucket.active.push(department);
    } else {
      bucket.archived.push(department);
    }
    index.set(key, bucket);
  }

  return index;
}

function indexManagers(
  employees: ImportEmployeeRecord[],
  organizationId: string
): Map<string, ImportEmployeeRecord[]> {
  const index = new Map<string, ImportEmployeeRecord[]>();

  for (const employee of employees) {
    if (employee.organizationId !== organizationId) {
      continue;
    }

    const key = personKey(employee.firstName, employee.lastName);
    if (!key) {
      continue;
    }
    const matches = index.get(key) ?? [];
    matches.push(employee);
    index.set(key, matches);
  }

  return index;
}

function resolveDepartment(
  value: string,
  departments: Map<string, { active: ImportDepartmentRecord[]; archived: ImportDepartmentRecord[] }>
): { id: string | null; error: string | null } {
  const name = value.trim();
  if (!name) {
    return { id: null, error: null };
  }

  if (UUID_PATTERN.test(name)) {
    return { id: null, error: "Enter a department name, not an id." };
  }

  const bucket = departments.get(name.toLowerCase());
  if (!bucket) {
    return {
      id: null,
      error: `No department named "${name}" was found in your organization.`,
    };
  }

  if (bucket.active.length > 1) {
    return {
      id: null,
      error: `More than one active department matches "${name}".`,
    };
  }

  if (bucket.active.length === 1) {
    return { id: bucket.active[0].id, error: null };
  }

  return {
    id: null,
    error: `The department "${name}" is archived.`,
  };
}

function resolveManager(
  row: ParsedEmployeeImportRow,
  managers: Map<string, ImportEmployeeRecord[]>
): { id: string | null; error: string | null } {
  const name = row.cells.manager.trim();
  if (!name) {
    return { id: null, error: null };
  }

  if (UUID_PATTERN.test(name)) {
    return {
      id: null,
      error: "Enter the manager's first and last name, not an id.",
    };
  }

  if (name.includes("@")) {
    return {
      id: null,
      error: "Enter the manager's first and last name, not an email address.",
    };
  }

  const normalized = normalizePersonName(name);
  const displayName = name.trim().replace(/\s+/g, " ");
  const ownName = personKey(row.cells.first_name, row.cells.last_name);
  if (ownName && ownName === normalized) {
    return {
      id: null,
      error: "An employee cannot be assigned as their own manager.",
    };
  }

  const matches = managers.get(normalized) ?? [];
  if (matches.length === 0) {
    return {
      id: null,
      error: `No employee named "${displayName}" was found in your organization.`,
    };
  }

  if (matches.length > 1) {
    return {
      id: null,
      error: `More than one employee matches "${displayName}".`,
    };
  }

  return { id: matches[0].id, error: null };
}

function personKey(firstName: string, lastName: string): string {
  return normalizePersonName(`${firstName} ${lastName}`);
}

function normalizePersonName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}
