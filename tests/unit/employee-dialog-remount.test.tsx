import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  EmployeeTable,
  EmployeeWithRelations,
} from "@/features/employees/components/EmployeeTable";
import { Department } from "@/types/database.types";

/**
 * EmployeeDialog seeds its form state from the `employee` prop in a useState
 * initializer, and the reset inside its onOpenChange handler never runs because
 * Radix only reports close events for a parent-controlled dialog. The directory
 * therefore has to give the dialog a per-selection key so each selection gets a
 * fresh instance. These tests cover that contract from the table's side.
 */

vi.mock("@/features/employees/actions/employee.actions", () => ({
  createEmployeeAction: vi.fn(),
  updateEmployeeAction: vi.fn(),
}));

vi.mock("@/features/employees/actions/import.actions", () => ({
  previewEmployeeImportAction: vi.fn(),
  commitEmployeeImportAction: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const ORG = "org-alpha";
const NOW = "2026-01-01T00:00:00.000Z";

const DEPARTMENTS: Department[] = [
  {
    id: "dept-eng",
    organization_id: ORG,
    name: "Engineering",
    description: null,
    department_head_id: null,
    status: "active",
    created_at: NOW,
    updated_at: NOW,
  },
];

function employee(
  overrides: Partial<EmployeeWithRelations> = {}
): EmployeeWithRelations {
  return {
    id: "emp-placeholder",
    organization_id: ORG,
    user_id: null,
    employee_number: null,
    first_name: "Placeholder",
    last_name: "Person",
    email: "placeholder@atlas.test",
    phone: null,
    address: null,
    emergency_contact_name: null,
    emergency_contact_phone: null,
    job_title: null,
    department_id: null,
    manager_id: null,
    employment_type: "full_time",
    employment_status: "active",
    start_date: null,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

const ADA = employee({
  id: "emp-ada",
  employee_number: "EMP-001",
  first_name: "Ada",
  last_name: "Okafor",
  email: "ada@atlas.test",
  phone: "+234 800 000 0001",
  job_title: "Staff Engineer",
  department_id: "dept-eng",
  start_date: "2024-03-01",
});

const BELLO = employee({
  id: "emp-bello",
  employee_number: "EMP-002",
  first_name: "Bello",
  last_name: "Ibrahim",
  email: "bello@atlas.test",
  phone: null,
  job_title: null,
  department_id: null,
  start_date: null,
});

const FIELD_IDS = [
  "emp-num",
  "emp-email",
  "emp-fname",
  "emp-lname",
  "emp-phone",
  "emp-job",
  "emp-start",
] as const;

type FieldId = (typeof FIELD_IDS)[number];

function renderDirectory() {
  return render(
    <EmployeeTable
      employees={[ADA, BELLO]}
      departments={DEPARTMENTS}
      canCreate
      canEdit
    />
  );
}

function field(id: FieldId): HTMLInputElement {
  const input = document.getElementById(id);
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`Expected an input with id "${id}" in the open dialog.`);
  }
  return input;
}

function formValues(): Record<FieldId, string> {
  return Object.fromEntries(
    FIELD_IDS.map((id) => [id, field(id).value])
  ) as Record<FieldId, string>;
}

function openEdit(employeeName: string) {
  const row = screen
    .getAllByRole("row")
    .find((candidate) => candidate.textContent?.includes(employeeName));
  if (!row) {
    throw new Error(`No directory row found for "${employeeName}".`);
  }
  fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
}

function openCreate() {
  fireEvent.click(screen.getByRole("button", { name: /Add Employee/ }));
}

/**
 * Radix marks the rest of the document aria-hidden while the dialog is open, so
 * the table rows are unreachable by role until the dialog has closed again.
 */
async function closeDialog() {
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
}

describe("employee directory dialog remounting", () => {
  it("initializes the edit form with the selected employee's values", () => {
    renderDirectory();
    openEdit("Ada");

    expect(formValues()).toEqual({
      "emp-num": "EMP-001",
      "emp-email": "ada@atlas.test",
      "emp-fname": "Ada",
      "emp-lname": "Okafor",
      "emp-phone": "+234 800 000 0001",
      "emp-job": "Staff Engineer",
      "emp-start": "2024-03-01",
    });
  });

  it("does not retain the previous employee's values when another employee is selected", async () => {
    renderDirectory();

    openEdit("Ada");
    expect(field("emp-fname").value).toBe("Ada");
    await closeDialog();

    openEdit("Bello");

    expect(formValues()).toEqual({
      "emp-num": "EMP-002",
      "emp-email": "bello@atlas.test",
      "emp-fname": "Bello",
      "emp-lname": "Ibrahim",
      "emp-phone": "",
      "emp-job": "",
      "emp-start": "",
    });
    expect(screen.getByRole("heading", { name: "Edit Employee" })).toBeTruthy();
  });

  it("discards unsaved changes when the same employee is reopened", async () => {
    renderDirectory();

    openEdit("Ada");
    fireEvent.change(field("emp-fname"), { target: { value: "Adaeze" } });
    fireEvent.change(field("emp-job"), {
      target: { value: "Principal Engineer" },
    });
    await closeDialog();

    openEdit("Ada");

    expect(field("emp-fname").value).toBe("Ada");
    expect(field("emp-job").value).toBe("Staff Engineer");
  });

  it("does not carry edits to one employee into another employee's form", async () => {
    renderDirectory();

    openEdit("Ada");
    fireEvent.change(field("emp-fname"), { target: { value: "Adaeze" } });
    fireEvent.change(field("emp-job"), {
      target: { value: "Principal Engineer" },
    });
    await closeDialog();

    openEdit("Bello");

    expect(field("emp-fname").value).toBe("Bello");
    expect(field("emp-job").value).toBe("");
  });

  it("opens an empty create form after an employee has been edited", async () => {
    renderDirectory();

    openEdit("Ada");
    await closeDialog();

    openCreate();

    expect(formValues()).toEqual({
      "emp-num": "",
      "emp-email": "",
      "emp-fname": "",
      "emp-lname": "",
      "emp-phone": "",
      "emp-job": "",
      "emp-start": "",
    });
    expect(
      screen.getByRole("heading", { name: "Add New Employee" })
    ).toBeTruthy();
  });

  it("does not carry text typed into the create form into a later edit", async () => {
    renderDirectory();

    openCreate();
    fireEvent.change(field("emp-num"), { target: { value: "EMP-999" } });
    fireEvent.change(field("emp-email"), {
      target: { value: "typed@atlas.test" },
    });
    await closeDialog();

    openEdit("Bello");

    expect(field("emp-num").value).toBe("EMP-002");
    expect(field("emp-email").value).toBe("bello@atlas.test");
  });
});
