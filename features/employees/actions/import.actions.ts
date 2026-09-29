"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/server";
import { ActionResult } from "@/types/auth.types";
import { sanitizeErrorMessage } from "@/lib/utils/error";
import {
  EMPLOYEE_IMPORT_PERMISSION,
  EmployeeImportInsert,
  EmployeeImportLookup,
  EmployeeImportPreview,
  EmployeeImportValidation,
  assessImportFile,
  getEmployeeImportAccessError,
  mapEmployeeImportInsertError,
  parseEmployeeCsv,
  shouldCommitEmployeeImport,
  toEmployeeImportPreview,
  validateEmployeeImport,
} from "../import-csv";

export type EmployeeImportCommitData = {
  importedCount: number;
  preview: EmployeeImportPreview | null;
};

type PreparedImport =
  | { ok: false; message: string }
  | {
      ok: true;
      fileName: string;
      validation: EmployeeImportValidation;
    };

export async function previewEmployeeImportAction(
  formData: FormData
): Promise<ActionResult<EmployeeImportPreview>> {
  try {
    const session = await requirePermission(EMPLOYEE_IMPORT_PERMISSION);
    const organizationId = session.organization?.id ?? null;
    const accessError = getEmployeeImportAccessError({
      permissions: session.permissions,
      organizationId,
    });

    if (accessError || !organizationId) {
      return {
        success: false,
        message: accessError ?? "No active organization found.",
      };
    }

    const prepared = await prepareEmployeeImportFromForm(formData, organizationId);
    if (!prepared.ok) {
      return { success: false, message: prepared.message };
    }

    return {
      success: true,
      message: "Import preview is ready.",
      data: toEmployeeImportPreview(prepared.fileName, prepared.validation),
    };
  } catch (error) {
    rethrowNavigationError(error);
    console.error("[previewEmployeeImportAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}

export async function commitEmployeeImportAction(
  formData: FormData
): Promise<ActionResult<EmployeeImportCommitData>> {
  try {
    const session = await requirePermission(EMPLOYEE_IMPORT_PERMISSION);
    const organizationId = session.organization?.id ?? null;
    const accessError = getEmployeeImportAccessError({
      permissions: session.permissions,
      organizationId,
    });

    if (accessError || !organizationId) {
      return {
        success: false,
        message: accessError ?? "No active organization found.",
      };
    }

    const prepared = await prepareEmployeeImportFromForm(formData, organizationId);
    if (!prepared.ok) {
      return { success: false, message: prepared.message };
    }

    if (!shouldCommitEmployeeImport(prepared.validation)) {
      return {
        success: false,
        message:
          "Import was not completed because one or more rows are invalid. No employees were imported.",
        data: {
          importedCount: 0,
          preview: toEmployeeImportPreview(prepared.fileName, prepared.validation),
        },
      };
    }

    const rows = stampImportRows(prepared.validation.insertRows, organizationId);
    const supabase = importSupabase();
    const { error: insertError } = await supabase.from("employees").insert(rows);

    if (insertError) {
      console.error("[commitEmployeeImportAction error]:", insertError);
      return {
        success: false,
        message: mapEmployeeImportInsertError(insertError),
      };
    }

    revalidatePath("/dashboard/employees");
    revalidatePath("/dashboard/departments");

    const importedCount = rows.length;
    return {
      success: true,
      message: `Imported ${importedCount} employee${importedCount === 1 ? "" : "s"}.`,
      data: {
        importedCount,
        preview: null,
      },
    };
  } catch (error) {
    rethrowNavigationError(error);
    console.error("[commitEmployeeImportAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}

async function prepareEmployeeImportFromForm(
  formData: FormData,
  organizationId: string
): Promise<PreparedImport> {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, message: "Choose a CSV file to import." };
  }

  const assessment = assessImportFile({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!assessment.ok) {
    return assessment;
  }

  const parsed = parseEmployeeCsv(await file.text());
  if (!parsed.ok) {
    return parsed;
  }

  const lookup = await loadEmployeeImportLookup(organizationId);
  if (!lookup.ok) {
    return lookup;
  }

  return {
    ok: true,
    fileName: file.name,
    validation: validateEmployeeImport(parsed.rows, lookup.lookup),
  };
}

async function loadEmployeeImportLookup(
  organizationId: string
): Promise<{ ok: true; lookup: EmployeeImportLookup } | { ok: false; message: string }> {
  const supabase = importSupabase();

  const { data: departmentRows, error: departmentError } = await supabase
    .from("departments")
    .select("id, name, status, organization_id")
    .eq("organization_id", organizationId);

  if (departmentError) {
    console.error("[employee import department lookup]:", departmentError);
    return { ok: false, message: sanitizeErrorMessage(departmentError) };
  }

  const { data: employeeRows, error: employeeError } = await supabase
    .from("employees")
    .select("id, first_name, last_name, email, employee_number, organization_id")
    .eq("organization_id", organizationId);

  if (employeeError) {
    console.error("[employee import employee lookup]:", employeeError);
    return { ok: false, message: sanitizeErrorMessage(employeeError) };
  }

  return {
    ok: true,
    lookup: {
      sessionOrganizationId: organizationId,
      departments: (departmentRows ?? []).map((department) => ({
        id: department.id,
        organizationId: department.organization_id,
        name: department.name,
        status: department.status === "active" ? "active" : "archived",
      })),
      employees: (employeeRows ?? []).map((employee) => ({
        id: employee.id,
        organizationId: employee.organization_id,
        firstName: employee.first_name,
        lastName: employee.last_name,
        email: employee.email,
        employeeNumber: employee.employee_number,
      })),
    },
  };
}

type DepartmentImportRow = {
  id: string;
  name: string;
  status: string | null;
  organization_id: string;
};

type EmployeeImportRow = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  employee_number: string | null;
  organization_id: string;
};

type ImportQueryError = { message?: string; code?: string } | null;

type ImportQuery<T> = PromiseLike<{ data: T[] | null; error: ImportQueryError }>;

type ImportSupabase = {
  from(table: "departments"): {
    select(columns: string): {
      eq(column: string, value: string): ImportQuery<DepartmentImportRow>;
    };
  };
  from(table: "employees"): {
    select(columns: string): {
      eq(column: string, value: string): ImportQuery<EmployeeImportRow>;
    };
    insert(values: EmployeeImportInsert[]): PromiseLike<{ error: ImportQueryError }>;
  };
};

function importSupabase(): ImportSupabase {
  // The hand-written Database generic collapses these builders to never.
  return createClient() as unknown as ImportSupabase;
}

function stampImportRows(
  rows: EmployeeImportInsert[],
  organizationId: string
): EmployeeImportInsert[] {
  return rows.map((row) => ({
    organization_id: organizationId,
    user_id: null,
    employee_number: row.employee_number,
    first_name: row.first_name,
    last_name: row.last_name,
    email: row.email,
    phone: row.phone,
    job_title: row.job_title,
    department_id: row.department_id,
    manager_id: row.manager_id,
    employment_type: row.employment_type,
    employment_status: row.employment_status,
    start_date: row.start_date,
  }));
}

function rethrowNavigationError(error: unknown): void {
  if (typeof error === "object" && error !== null && "digest" in error) {
    const digest = (error as { digest?: unknown }).digest;
    if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) {
      throw error;
    }
  }
}
