import { describe, it, expect } from "vitest";
import { getFilteredNavigation } from "@/lib/navigation/routes";
import { resolveRolePermissions } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { RoleType } from "@/types/database.types";
import {
  DIRECT_REPORT_DISPLAY_FIELDS,
  DirectReportSource,
  applyDirectReportScope,
  canAccessMyTeam,
  isDirectReport,
  teamAccountState,
  teamListState,
  toDirectReportDisplay,
} from "@/features/employees/team";

/**
 * Application-level tests for My Team.
 *
 * These tests run the real role check, navigation filter, and direct-report
 * helpers used by /dashboard/team. They do not connect to PostgreSQL and do
 * not prove the Stage 1 employees SELECT policy. That policy remains the
 * database boundary for who a manager can read.
 */

function recorder() {
  const calls: Array<[string, string]> = [];
  const query = {
    eq(column: string, value: string) {
      calls.push([column, value]);
      return query;
    },
  };
  return { query, calls };
}

const ORG = "org-alpha";
const MANAGER_ID = "emp-manager";

describe("My Team access", () => {
  it("allows a manager to access My Team", () => {
    expect(canAccessMyTeam("manager")).toBe(true);
  });

  it.each(["employee", "hr_admin", "organization_admin"] as RoleType[])(
    "denies %s access to My Team",
    (role) => {
      expect(canAccessMyTeam(role)).toBe(false);
    }
  );

  it("shows My Team to managers and hides the organization directory", () => {
    const titles = getFilteredNavigation("manager", resolveRolePermissions("manager")).flatMap(
      (group) => group.items.map((item) => item.title)
    );
    expect(titles).toContain("My Team");
    expect(titles).not.toContain("Employees Directory");
  });

  it("hides My Team from employees", () => {
    const titles = getFilteredNavigation("employee", resolveRolePermissions("employee")).flatMap(
      (group) => group.items.map((item) => item.title)
    );
    expect(titles).not.toContain("My Team");
    expect(titles).not.toContain("Employees Directory");
  });

  it("keeps HR and organization admins on the directory, not My Team", () => {
    (["hr_admin", "organization_admin"] as RoleType[]).forEach((role) => {
      const titles = getFilteredNavigation(role, resolveRolePermissions(role)).flatMap((group) =>
        group.items.map((item) => item.title)
      );
      expect(titles).toContain("Employees Directory");
      expect(titles).not.toContain("My Team");
      expect(resolveRolePermissions(role)).toContain(PERMISSIONS.EMPLOYEES_VIEW);
    });
  });

  it("does not give managers employee directory or mutation permissions", () => {
    const permissions = resolveRolePermissions("manager");
    expect(permissions).not.toContain(PERMISSIONS.EMPLOYEES_VIEW);
    expect(permissions).not.toContain(PERMISSIONS.EMPLOYEES_CREATE);
    expect(permissions).not.toContain(PERMISSIONS.EMPLOYEES_UPDATE);
    expect(permissions).not.toContain(PERMISSIONS.EMPLOYEES_DELETE);
  });
});

describe("Direct reports", () => {
  const reports = [
    { id: "emp-a", organization_id: ORG, manager_id: MANAGER_ID },
    { id: "emp-b", organization_id: ORG, manager_id: "emp-other-manager" },
    { id: "emp-c", organization_id: ORG, manager_id: null },
    { id: "emp-d", organization_id: "org-beta", manager_id: MANAGER_ID },
  ];

  it("includes only this manager's direct reports in the same organization", () => {
    const visible = reports.filter((employee) =>
      isDirectReport(employee, MANAGER_ID, ORG)
    );
    expect(visible.map((employee) => employee.id)).toEqual(["emp-a"]);
  });

  it("does not include another manager's team", () => {
    expect(isDirectReport(reports[1], MANAGER_ID, ORG)).toBe(false);
  });

  it("does not include unrelated employees", () => {
    expect(isDirectReport(reports[2], MANAGER_ID, ORG)).toBe(false);
  });

  it("does not include a same manager id from another organization", () => {
    expect(isDirectReport(reports[3], MANAGER_ID, ORG)).toBe(false);
  });

  it("scopes the query to the resolved manager employee and session organization", () => {
    const { query, calls } = recorder();
    applyDirectReportScope(query, MANAGER_ID, ORG);
    expect(calls).toEqual([
      ["organization_id", ORG],
      ["manager_id", MANAGER_ID],
    ]);
    expect(calls.map(([column]) => column)).not.toContain("id");
  });

  it("does not take a client-supplied manager id as a separate argument", () => {
    expect(applyDirectReportScope.length).toBe(3);
  });

  it("treats a manager without a linked employee record as unlinked", () => {
    expect(teamAccountState(null)).toBe("unlinked");
    expect(teamAccountState(undefined)).toBe("unlinked");
    expect(teamAccountState({ id: MANAGER_ID })).toBe("linked");
  });

  it("treats an empty report list as an empty team, not an error", () => {
    expect(teamListState(0)).toBe("empty");
    expect(teamListState(2)).toBe("reports");
  });
});

describe("Direct report display", () => {
  it("exposes only the approved read-only columns", () => {
    const display = toDirectReportDisplay(
      {
        first_name: "Ada",
        last_name: "Lovelace",
        employee_number: "EMP-2",
        email: "ada@example.com",
        job_title: "Engineer",
        department_id: "dept-1",
        employment_type: "full_time",
        employment_status: "active",
        start_date: "2026-01-15",
        phone: "08000000000",
        address: "Secret address",
        emergency_contact_name: "Pat",
        user_id: "user-ada",
      } as DirectReportSource & Record<string, string>,
      "Engineering"
    );

    expect(Object.keys(display).sort()).toEqual([...DIRECT_REPORT_DISPLAY_FIELDS].sort());
    expect(display).toEqual({
      name: "Ada Lovelace",
      employeeNumber: "EMP-2",
      email: "ada@example.com",
      jobTitle: "Engineer",
      department: "Engineering",
      employmentType: "Full time",
      employmentStatus: "Active",
      startDate: "2026-01-15",
    });
    expect(display).not.toHaveProperty("phone");
    expect(display).not.toHaveProperty("address");
    expect(display).not.toHaveProperty("emergency_contact_name");
    expect(display).not.toHaveProperty("user_id");
  });
});
