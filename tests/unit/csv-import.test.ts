/**
 * @vitest-environment node
 *
 * CSV employee import tests.
 * These exercise the parser, validator, and server actions with stand-in data.
 * They do not connect to Postgres and do not prove row-level security.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/types/permissions.types";
import { resolveRolePermissions } from "@/lib/permissions/rbac";
import {
  EMPLOYEE_IMPORT_CONFLICT_MESSAGE,
  EMPLOYEE_IMPORT_HEADERS,
  EMPLOYEE_IMPORT_MAX_BYTES,
  type EmployeeImportLookup,
  type EmployeeImportValidation,
  assessImportFile,
  getEmployeeImportAccessError,
  mapEmployeeImportInsertError,
  prepareEmployeeImport,
  shouldCommitEmployeeImport,
} from "@/features/employees/import-csv";
import {
  commitEmployeeImportAction,
  previewEmployeeImportAction,
} from "@/features/employees/actions/import.actions";

const mocks = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  createClient: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({
  requirePermission: mocks.requirePermission,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

const SESSION_ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";

const HEADERS = [...EMPLOYEE_IMPORT_HEADERS];

type RecordedQuery = {
  table: string;
  filters: Array<{ column: string; value: string }>;
  inserted?: unknown;
};

beforeEach(() => {
  mocks.requirePermission.mockReset();
  mocks.createClient.mockReset();
  mocks.revalidatePath.mockReset();
});

describe("CSV employee import", () => {
  it("accepts a valid CSV and normalizes the import rows", () => {
    const headers = [...HEADERS].reverse();
    const csv = buildCsv(
      [
        cells(headers, {
          employee_number: "EMP001",
          first_name: " John ",
          last_name: " Doe ",
          email: "John@Example.com",
          phone: " 08012345678 ",
          job_title: " Accountant ",
          department: " finance ",
          manager: "jane smith",
          employment_type: "full_time",
          employment_status: "active",
          start_date: "2026-10-01",
        }),
      ],
      headers
    );

    const result = importCsv(csv);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.totalRows).toBe(1);
    expect(result.validRows).toBe(1);
    expect(result.invalidRows).toBe(0);
    expect(result.errors).toEqual([]);
    expect(shouldCommitEmployeeImport(result)).toBe(true);
    expect(result.insertRows).toEqual([
      {
        id: expect.any(String),
        organization_id: SESSION_ORG,
        user_id: null,
        employee_number: "EMP001",
        first_name: "John",
        last_name: "Doe",
        email: "john@example.com",
        phone: "08012345678",
        job_title: "Accountant",
        department_id: "dept-finance",
        manager_id: "emp-jane",
        employment_type: "full_time",
        employment_status: "active",
        start_date: "2026-10-01",
      },
    ]);
  });

  it("rejects an empty CSV", () => {
    expect(prepareEmployeeImport("", baseLookup())).toEqual({
      ok: false,
      message: "The CSV file is empty.",
    });
    expect(prepareEmployeeImport("   \n\n", baseLookup())).toEqual({
      ok: false,
      message: "The CSV file is empty.",
    });
    expect(
      assessImportFile({ name: "employees.csv", type: "text/csv", size: 0 })
    ).toEqual({ ok: false, message: "The CSV file is empty." });
  });

  it("rejects a missing header", () => {
    const result = prepareEmployeeImport(
      buildCsv(["EMP001,John,Doe,john@example.com"], HEADERS.filter((header) => header !== "email")),
      baseLookup()
    );

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.message).toContain("Missing required columns: email.");
  });

  it("rejects headers the client must not supply", () => {
    for (const header of [
      "id",
      "organization_id",
      "user_id",
      "address",
      "emergency_contact_name",
      "emergency_contact_phone",
    ]) {
      const result = prepareEmployeeImport(
        buildCsv(["x"], [...HEADERS, header]),
        baseLookup()
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.message).toContain(`Unknown columns: ${header}.`);
      }
    }
  });

  it("accepts headers with surrounding spaces", () => {
    const headers = HEADERS.map((header) => ` ${header} `);
    const result = importCsv(
      buildCsv(
        [
          cells(HEADERS, {
            employee_number: "EMP001",
            first_name: "John",
            last_name: "Doe",
            email: "john@example.com",
            department: "Finance",
            manager: "Jane Smith",
          }),
        ],
        headers
      )
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([]);
    expect(result.insertRows).toHaveLength(1);
  });

  it("rejects an unknown header", () => {
    const headers = HEADERS.map((header) => (header === "first_name" ? "First Name" : header));
    const result = prepareEmployeeImport(
      buildCsv(["EMP001,John,Doe,john@example.com,,,,,,,"], headers),
      baseLookup()
    );

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.message).toContain("Unknown columns: First Name.");
    expect(result.message).toContain("Missing required columns: first_name.");
  });

  it("rejects a duplicate header", () => {
    const result = prepareEmployeeImport(
      buildCsv(["EMP001,EMP001,John"], ["employee_number", ...HEADERS]),
      baseLookup()
    );

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.message).toContain("Duplicate columns: employee_number.");
  });

  it("rejects an invalid email", () => {
    const result = importCsv(buildCsv([row({ email: "not-an-email" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.insertRows).toEqual([]);
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "email",
        message: "Please provide a valid email address.",
      }),
    ]);
  });

  it("marks every in-file duplicate email invalid", () => {
    const result = importCsv(
      buildCsv([
        row({ employee_number: "EMP001", email: "John@Example.com" }),
        row({ employee_number: "EMP002", first_name: "Mary", email: "john@example.com" }),
        row({ employee_number: "emp001", email: "other@example.com" }),
      ])
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(errorRows(result, "email")).toEqual([2, 3]);
    expect(result.errors.some((error) => error.rowNumber === 4 && error.field === "email")).toBe(
      false
    );
    expect(result.insertRows).toEqual([]);
    expect(shouldCommitEmployeeImport(result)).toBe(false);
  });

  it("rejects an email that already exists in the organization", () => {
    const result = importCsv(buildCsv([row({ email: "JOHN@example.com", manager: "" })]), {
      employees: [
        {
          id: "emp-existing",
          organizationId: SESSION_ORG,
          firstName: "Existing",
          lastName: "Person",
          email: "John@Example.com",
          employeeNumber: "EMP900",
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "email",
        message: 'Email "john@example.com" already exists in your organization.',
      }),
    ]);
  });

  it("marks every in-file duplicate employee number invalid", () => {
    const result = importCsv(
      buildCsv([
        row({ employee_number: "EMP001", email: "one@example.com" }),
        row({ employee_number: "EMP001", email: "two@example.com" }),
      ])
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(errorRows(result, "employee_number")).toEqual([2, 3]);
    expect(result.errors.every((error) => error.message.includes("duplicated in this file"))).toBe(
      true
    );
    expect(result.insertRows).toEqual([]);
  });

  it("rejects an employee number that already exists in the organization", () => {
    const result = importCsv(buildCsv([row({ manager: "" })]), {
      employees: [
        {
          id: "emp-existing",
          organizationId: SESSION_ORG,
          firstName: "Existing",
          lastName: "Person",
          email: "existing@example.com",
          employeeNumber: "EMP001",
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "employee_number",
        message: 'Employee number "EMP001" already exists in your organization.',
      }),
    ]);
    expect(result.insertRows).toEqual([]);
  });

  it("rejects an unknown department", () => {
    const result = importCsv(buildCsv([row({ department: "Payroll" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "department",
        message: 'No department named "Payroll" was found in your organization.',
      }),
    ]);
  });

  it("rejects an archived department", () => {
    const result = importCsv(buildCsv([row({ department: "Finance" })]), {
      departments: [
        {
          id: "dept-finance",
          organizationId: SESSION_ORG,
          name: "Finance",
          status: "archived",
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "department",
        message: 'The department "Finance" is archived.',
      }),
    ]);
  });

  it("rejects an ambiguous department", () => {
    const result = importCsv(buildCsv([row({ department: "Finance" })]), {
      departments: [
        {
          id: "dept-finance-a",
          organizationId: SESSION_ORG,
          name: "Finance",
          status: "active",
        },
        {
          id: "dept-finance-b",
          organizationId: SESSION_ORG,
          name: "finance",
          status: "active",
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "department",
        message: 'More than one active department matches "Finance".',
      }),
    ]);
    expect(result.insertRows).toEqual([]);
  });

  it("resolves a manager named in the same file", () => {
    const result = importCsv(
      buildCsv([
        row({
          employee_number: "EMP002",
          first_name: "John",
          last_name: "Doe",
          email: "john@example.com",
          manager: "Jane Smith",
        }),
        row({
          employee_number: "EMP010",
          first_name: "Jane",
          last_name: "Smith",
          email: "jane.smith@example.com",
          manager: "",
        }),
      ]),
      { employees: [] }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([]);
    expect(result.insertRows).toHaveLength(2);
    const jane = result.insertRows.find((inserted) => inserted.email === "jane.smith@example.com");
    const john = result.insertRows.find((inserted) => inserted.email === "john@example.com");
    expect(jane?.id).toEqual(expect.any(String));
    expect(john?.manager_id).toBe(jane?.id);
    expect(jane?.manager_id).toBeNull();
  });

  it("rejects a same-file manager name that also matches an existing employee", () => {
    const result = importCsv(
      buildCsv([
        row({
          employee_number: "EMP002",
          manager: "Jane Smith",
        }),
        row({
          employee_number: "EMP010",
          first_name: "Jane",
          last_name: "Smith",
          email: "jane.other@example.com",
          manager: "",
        }),
      ])
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rowNumber: 2,
          field: "manager",
          message: 'More than one employee matches "Jane Smith".',
        }),
      ])
    );
    expect(result.insertRows).toEqual([]);
  });

  it("rejects an unknown manager", () => {
    const result = importCsv(buildCsv([row({ manager: "Alex Stone" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "manager",
        message: 'No employee named "Alex Stone" was found in your organization.',
      }),
    ]);
  });

  it("rejects an ambiguous manager", () => {
    const result = importCsv(buildCsv([row({ manager: "Jane  Smith" })]), {
      employees: [
        manager("emp-jane-a", "Jane", "Smith"),
        manager("emp-jane-b", "jane", "smith"),
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "manager",
        message: 'More than one employee matches "Jane Smith".',
      }),
    ]);
    expect(result.insertRows).toEqual([]);
  });

  it("rejects a self-manager assignment", () => {
    const result = importCsv(buildCsv([row({ manager: "John   Doe" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "manager",
        message: "An employee cannot be assigned as their own manager.",
      }),
    ]);
    expect(result.insertRows).toEqual([]);
  });

  it("does not resolve a manager from another organization", () => {
    const result = importCsv(buildCsv([row({ manager: "Jane Smith" })]), {
      employees: [manager("emp-other-jane", "Jane", "Smith", OTHER_ORG)],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "manager",
      }),
    ]);
    expect(JSON.stringify(result.insertRows)).not.toContain("emp-other-jane");
    expect(result.insertRows).toEqual([]);
  });

  it("denies an unauthorized employee import", async () => {
    expect(
      getEmployeeImportAccessError({
        permissions: resolveRolePermissions("manager"),
        organizationId: SESSION_ORG,
      })
    ).toMatch(/permission/i);
    expect(
      getEmployeeImportAccessError({
        permissions: resolveRolePermissions("employee"),
        organizationId: SESSION_ORG,
      })
    ).toMatch(/permission/i);

    const formData = new FormData();
    formData.set("organization_id", OTHER_ORG);
    formData.set("file", csvFile(buildCsv([row()])));

    for (const role of ["manager", "employee"] as const) {
      mocks.requirePermission.mockImplementation(async (permission: string) => {
        expect(permission).toBe(PERMISSIONS.EMPLOYEES_CREATE);
        expect(resolveRolePermissions(role)).not.toContain(PERMISSIONS.EMPLOYEES_CREATE);
        const error = new Error("NEXT_REDIRECT");
        (error as Error & { digest: string }).digest =
          "NEXT_REDIRECT;replace;/dashboard?error=unauthorized;307;";
        throw error;
      });

      await expect(previewEmployeeImportAction(formData)).rejects.toThrow(/NEXT_REDIRECT/);
      await expect(commitEmployeeImportAction(formData)).rejects.toThrow(/NEXT_REDIRECT/);
    }

    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("scopes department, manager, and duplicate checks to the session organization", async () => {
    const result = importCsv(buildCsv([row()]), {
      departments: [
        {
          id: "dept-other",
          organizationId: OTHER_ORG,
          name: "Finance",
          status: "active",
        },
      ],
      employees: [
        {
          ...manager("emp-other-jane", "Jane", "Smith", OTHER_ORG),
          email: "john@example.com",
          employeeNumber: "EMP001",
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(errorFields(result)).toEqual(["department", "manager"]);
    expect(result.errors.some((error) => error.message.includes("already exists"))).toBe(false);
    expect(result.insertRows).toEqual([]);

    authorize();
    const queries = installClient({
      departments: [
        {
          id: "dept-other",
          organization_id: OTHER_ORG,
          name: "Finance",
          status: "active",
        },
      ],
      employees: [
        {
          id: "emp-other-jane",
          organization_id: OTHER_ORG,
          first_name: "Jane",
          last_name: "Smith",
          email: "john@example.com",
          employee_number: "EMP001",
        },
      ],
    });

    const formData = new FormData();
    formData.set("organization_id", OTHER_ORG);
    formData.set("file", csvFile(buildCsv([row()])));

    const preview = await previewEmployeeImportAction(formData);
    expect(preview.success).toBe(true);
    expect(preview.data?.errors.map((error) => error.field).sort()).toEqual([
      "department",
      "manager",
    ]);
    expect(queries.every((query) => query.filters.every((filter) => filter.value === SESSION_ORG))).toBe(
      true
    );
    expect(queries.some((query) => query.filters.some((filter) => filter.value === OTHER_ORG))).toBe(
      false
    );
    expect(queries.some((query) => query.inserted !== undefined)).toBe(false);

    const committed = await commitEmployeeImportAction(formData);
    expect(committed.success).toBe(false);
    expect(committed.message).toMatch(/No employees were imported/);
    expect(queries.some((query) => query.inserted !== undefined)).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("keeps user_id null and does not create an auth account", async () => {
    const prepared = importCsv(buildCsv([row()]));
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) {
      return;
    }
    expect(prepared.insertRows.every((rowToInsert) => rowToInsert.user_id === null)).toBe(true);

    authorize();
    const queries = installClient(sessionRecords());
    const formData = new FormData();
    formData.set("file", csvFile(buildCsv([row()])));

    const committed = await commitEmployeeImportAction(formData);
    expect(committed.success).toBe(true);

    const inserted = insertedPayloads(queries);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toHaveLength(1);
    expect(inserted[0][0].user_id).toBeNull();
    expect(inserted[0][0].id).toEqual(expect.any(String));
    expect(Object.keys(inserted[0][0]).sort()).toEqual(
      [
        "department_id",
        "email",
        "employee_number",
        "employment_status",
        "employment_type",
        "first_name",
        "id",
        "job_title",
        "last_name",
        "manager_id",
        "organization_id",
        "phone",
        "start_date",
        "user_id",
      ].sort()
    );
  });

  it("commits same-file manager links in one insert", async () => {
    authorize();
    const queries = installClient({
      departments: sessionRecords().departments,
      employees: [],
    });
    const formData = new FormData();
    formData.set(
      "file",
      csvFile(
        buildCsv([
          row({
            employee_number: "EMP002",
            first_name: "John",
            last_name: "Doe",
            email: "john@example.com",
            manager: "Jane Smith",
          }),
          row({
            employee_number: "EMP010",
            first_name: "Jane",
            last_name: "Smith",
            email: "jane.smith@example.com",
            manager: "",
          }),
        ])
      )
    );

    const committed = await commitEmployeeImportAction(formData);
    expect(committed.success).toBe(true);
    expect(committed.data?.importedCount).toBe(2);

    const inserted = insertedPayloads(queries);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toHaveLength(2);
    const jane = inserted[0].find((employee) => employee.email === "jane.smith@example.com");
    const john = inserted[0].find((employee) => employee.email === "john@example.com");
    expect(jane?.id).toEqual(expect.any(String));
    expect(john?.manager_id).toBe(jane?.id);
    expect(jane?.manager_id).toBeNull();
  });

  it("takes organization_id from the session", async () => {
    const prepared = importCsv(buildCsv([row()]));
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) {
      return;
    }
    expect(prepared.insertRows[0]?.organization_id).toBe(SESSION_ORG);

    authorize();
    const queries = installClient(sessionRecords());
    const formData = new FormData();
    formData.set("organization_id", OTHER_ORG);
    formData.set("file", csvFile(buildCsv([row()])));

    const preview = await previewEmployeeImportAction(formData);
    expect(preview.success).toBe(true);
    expect(queries.filter((query) => query.inserted !== undefined)).toHaveLength(0);

    const committed = await commitEmployeeImportAction(formData);
    expect(committed.success).toBe(true);
    expect(committed.data?.importedCount).toBe(1);

    const inserted = insertedPayloads(queries);
    expect(inserted).toHaveLength(1);
    expect(inserted[0][0].organization_id).toBe(SESSION_ORG);
    expect(inserted[0][0].organization_id).not.toBe(OTHER_ORG);
    expect(
      queries
        .filter((query) => query.inserted === undefined)
        .every((query) => query.filters.some((filter) => filter.column === "organization_id" && filter.value === SESSION_ORG))
    ).toBe(true);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard/employees");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard/departments");
  });

  it("prevents the entire commit when any row is invalid", async () => {
    const prepared = importCsv(
      buildCsv([
        row({ email: "one@example.com" }),
        row({ employee_number: "EMP002", email: "not-an-email" }),
      ])
    );
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) {
      return;
    }
    expect(prepared.validRows).toBe(1);
    expect(prepared.invalidRows).toBe(1);
    expect(prepared.insertRows).toEqual([]);
    expect(shouldCommitEmployeeImport(prepared)).toBe(false);

    authorize();
    const queries = installClient(sessionRecords());
    const committed = await commitEmployeeImportAction(
      fileForm(
        buildCsv([
          row({ email: "one@example.com" }),
          row({ employee_number: "EMP002", email: "not-an-email" }),
        ])
      )
    );

    expect(committed.success).toBe(false);
    expect(committed.message).toMatch(/No employees were imported/);
    expect(committed.data?.importedCount).toBe(0);
    expect(committed.data?.preview?.invalidRows).toBe(1);
    expect(queries.some((query) => query.inserted !== undefined)).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("skips completely blank lines", () => {
    const result = importCsv(
      [
        HEADERS.join(","),
        row({ email: "one@example.com" }),
        "",
        "   ,   ,   ",
        row({ employee_number: "EMP002", email: "not-an-email" }),
      ].join("\n")
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.totalRows).toBe(2);
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 5,
        field: "email",
      }),
    ]);
  });

  it("validates a partially populated row", () => {
    const result = importCsv(buildCsv(["EMP010,,,,,,,,,,"]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.totalRows).toBe(1);
    expect(errorFields(result)).toEqual(["email", "first_name", "last_name"]);
    expect(result.insertRows).toEqual([]);
  });

  it("rejects a malformed CSV", () => {
    const result = prepareEmployeeImport(
      `${HEADERS.join(",")}\n"EMP001,John,Doe,john@example.com,,,,,,,\n`,
      baseLookup()
    );

    expect(result).toEqual({
      ok: false,
      message: "The CSV file is malformed and could not be read.",
    });
  });

  it("rejects a file over 1 MB", async () => {
    expect(
      assessImportFile({
        name: "employees.csv",
        type: "text/csv",
        size: EMPLOYEE_IMPORT_MAX_BYTES + 1,
      })
    ).toEqual({
      ok: false,
      message: "The CSV file must be 1 MB or smaller.",
    });
    expect(
      assessImportFile({
        name: "employees.csv",
        type: "text/csv",
        size: EMPLOYEE_IMPORT_MAX_BYTES,
      })
    ).toEqual({ ok: true });

    authorize();
    const queries = installClient(sessionRecords());
    const oversized = await previewEmployeeImportAction(
      fileForm("employee_number\n", "employees.csv", {
        type: "text/csv",
        size: EMPLOYEE_IMPORT_MAX_BYTES + 1,
      })
    );

    expect(oversized).toEqual({
      success: false,
      message: "The CSV file must be 1 MB or smaller.",
    });
    expect(queries).toHaveLength(0);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("rejects more than 500 data rows", () => {
    const rows = Array.from({ length: 501 }, (_, index) =>
      row({
        employee_number: `EMP${index}`,
        email: `person${index}@example.com`,
        department: "",
        manager: "",
      })
    );

    const result = prepareEmployeeImport(buildCsv(rows), baseLookup());
    expect(result).toEqual({
      ok: false,
      message: "The CSV file contains more than 500 employee rows.",
    });
  });

  it("defaults a blank employment type to full_time", () => {
    const result = importCsv(buildCsv([row({ employment_type: "" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([]);
    expect(result.insertRows[0]?.employment_type).toBe("full_time");
  });

  it("defaults a blank employment status to active", () => {
    const result = importCsv(buildCsv([row({ employment_status: "" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([]);
    expect(result.insertRows[0]?.employment_status).toBe("active");
  });

  it("rejects an invalid employment type", () => {
    const result = importCsv(buildCsv([row({ employment_type: "Full Time" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "employment_type",
        message: "Employment type must be full_time, part_time, contract, or intern.",
      }),
    ]);
  });

  it("rejects an invalid employment status", () => {
    const result = importCsv(buildCsv([row({ employment_status: "employed" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "employment_status",
        message:
          "Employment status must be invited, onboarding, active, suspended, or offboarded.",
      }),
    ]);
  });

  it("rejects an invalid start date format", () => {
    const result = importCsv(buildCsv([row({ start_date: "15-01-2026" })]));

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.errors).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        field: "start_date",
        message: "Start date must be in YYYY-MM-DD format.",
      }),
    ]);
  });

  it("returns a generic conflict when insert hits a unique constraint", async () => {
    authorize();
    const queries = installClient(sessionRecords(), {
      code: "23505",
      message: 'duplicate key value violates unique constraint "uq_employee_email_per_org"',
    });

    const committed = await commitEmployeeImportAction(fileForm(buildCsv([row()])));

    expect(committed.success).toBe(false);
    expect(committed.message).toBe(EMPLOYEE_IMPORT_CONFLICT_MESSAGE);
    expect(committed.message).not.toMatch(/account with this email/i);
    expect(queries.some((query) => query.inserted !== undefined)).toBe(true);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(
      mapEmployeeImportInsertError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "uq_employee_number_per_org"',
      })
    ).toBe(EMPLOYEE_IMPORT_CONFLICT_MESSAGE);
  });

  it("rejects a file that is not CSV", () => {
    expect(
      assessImportFile({
        name: "employees.xlsx",
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        size: 128,
      })
    ).toEqual({ ok: false, message: "Please upload a CSV file." });
  });
});

function importCsv(
  csv: string,
  overrides: Partial<EmployeeImportLookup> = {}
): { ok: false; message: string } | ({ ok: true } & EmployeeImportValidation) {
  return prepareEmployeeImport(csv, { ...baseLookup(), ...overrides });
}

function baseLookup(): EmployeeImportLookup {
  return {
    sessionOrganizationId: SESSION_ORG,
    departments: [
      {
        id: "dept-finance",
        organizationId: SESSION_ORG,
        name: "Finance",
        status: "active",
      },
    ],
    employees: [manager("emp-jane", "Jane", "Smith")],
  };
}

function manager(
  id: string,
  firstName: string,
  lastName: string,
  organizationId = SESSION_ORG
) {
  return {
    id,
    organizationId,
    firstName,
    lastName,
    email: `${id}@example.com`,
    employeeNumber: id.toUpperCase(),
  };
}

function row(overrides: Partial<Record<(typeof HEADERS)[number], string>> = {}): string {
  return cells(HEADERS, {
    employee_number: "EMP001",
    first_name: "John",
    last_name: "Doe",
    email: "john@example.com",
    phone: "08012345678",
    job_title: "Accountant",
    department: "Finance",
    manager: "Jane Smith",
    employment_type: "full_time",
    employment_status: "active",
    start_date: "2026-10-01",
    ...overrides,
  });
}

function cells(
  headers: readonly string[],
  values: Partial<Record<(typeof HEADERS)[number], string>>
): string {
  return headers
    .map((header) => values[header as (typeof HEADERS)[number]] ?? "")
    .join(",");
}

function buildCsv(rows: string[], headers: readonly string[] = HEADERS): string {
  return [headers.join(","), ...rows].join("\n");
}

function errorRows(result: EmployeeImportValidation, field: string): number[] {
  return result.errors.filter((error) => error.field === field).map((error) => error.rowNumber);
}

function errorFields(result: EmployeeImportValidation): string[] {
  return result.errors.map((error) => error.field).sort();
}

function authorize() {
  mocks.requirePermission.mockResolvedValue({
    id: "user-hr",
    email: "hr@example.com",
    profile: {
      id: "user-hr",
      organization_id: SESSION_ORG,
      role: "hr_admin",
    },
    organization: { id: SESSION_ORG },
    role: "hr_admin",
    permissions: resolveRolePermissions("hr_admin"),
  });
}

function sessionRecords() {
  return {
    departments: [
      {
        id: "dept-finance",
        organization_id: SESSION_ORG,
        name: "Finance",
        status: "active",
      },
    ],
    employees: [
      {
        id: "emp-jane",
        organization_id: SESSION_ORG,
        first_name: "Jane",
        last_name: "Smith",
        email: "jane.smith@example.com",
        employee_number: "EMP100",
      },
    ],
  };
}

function installClient(
  state: {
    departments: Array<Record<string, string>>;
    employees: Array<Record<string, string | null>>;
  },
  insertError: { code: string; message: string } | null = null
): RecordedQuery[] {
  const queries: RecordedQuery[] = [];
  mocks.createClient.mockReturnValue({
    from(table: string) {
      const query: RecordedQuery = { table, filters: [] };
      queries.push(query);
      const builder = {
        select() {
          return builder;
        },
        eq(column: string, value: string) {
          query.filters.push({ column, value });
          return builder;
        },
        insert(rows: unknown) {
          query.inserted = rows;
          return Promise.resolve({ error: insertError });
        },
        then(
          onFulfilled: (value: { data: unknown[]; error: null }) => unknown,
          onRejected?: (reason: unknown) => unknown
        ) {
          const organizationId = query.filters.find(
            (filter) => filter.column === "organization_id"
          )?.value;
          const source = table === "departments" ? state.departments : state.employees;
          const data = source.filter((record) => record.organization_id === organizationId);
          return Promise.resolve({ data, error: null }).then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
  });
  return queries;
}

function insertedPayloads(queries: RecordedQuery[]): Array<Array<Record<string, unknown>>> {
  return queries
    .filter((query) => query.inserted !== undefined)
    .map((query) => query.inserted as Array<Record<string, unknown>>);
}

function csvFile(contents: string, name = "employees.csv", type = "text/csv"): File {
  return new File([contents], name, { type });
}

function fileForm(
  contents: string,
  name = "employees.csv",
  options?: { type?: string; size?: number }
): FormData {
  const file = csvFile(contents, name, options?.type ?? "text/csv");
  if (options?.size !== undefined) {
    Object.defineProperty(file, "size", { value: options.size });
  }
  const formData = new FormData();
  formData.set("file", file);
  return formData;
}
