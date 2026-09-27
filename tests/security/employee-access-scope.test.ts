import { describe, it, expect } from "vitest";
import { resolveRolePermissions } from "@/lib/permissions/rbac";
import { PERMISSIONS, PermissionKey } from "@/types/permissions.types";
import { RoleType } from "@/types/database.types";

/**
 * SIMULATED RLS TESTS — Phase 2 employee SELECT scope.
 *
 * These tests mirror the logic of the employees SELECT policy created in
 * supabase/migrations/20260102000000_phase2_employee_access.sql:
 *
 *   organization_id = auth_org_id() AND (
 *     user_id = auth.uid() OR
 *     manager_id = auth_employee_id() OR
 *     auth_has_permission('employees.view')
 *   )
 *
 * They exercise the real ROLE_DEFAULT_PERMISSIONS map, but they do NOT execute
 * against a live PostgreSQL database and therefore do NOT prove RLS behavior.
 * Live verification: supabase/verification/phase2_stage1_verification.sql.
 */

interface EmployeeRow {
  id: string;
  organization_id: string;
  user_id: string | null;
  manager_id: string | null;
}

interface AccessContext {
  userId: string;
  orgId: string;
  /** Result of auth_employee_id(): caller's linked employee id within their own org, or null. */
  employeeId: string | null;
  permissions: PermissionKey[];
}

/** Mirrors the SELECT policy USING expression. */
function canSelectEmployee(ctx: AccessContext, row: EmployeeRow): boolean {
  if (row.organization_id !== ctx.orgId) return false;
  if (row.user_id !== null && row.user_id === ctx.userId) return true;
  if (ctx.employeeId !== null && row.manager_id === ctx.employeeId) return true;
  if (ctx.permissions.includes(PERMISSIONS.EMPLOYEES_VIEW)) return true;
  return false;
}

function contextFor(role: RoleType, overrides: Partial<AccessContext> = {}): AccessContext {
  return {
    userId: "user-self",
    orgId: "org-alpha",
    employeeId: null,
    permissions: resolveRolePermissions(role),
    ...overrides,
  };
}

// Fixture: org-alpha with a manager (emp-mgr), their report (emp-report),
// another manager's report (emp-other-report), and an unrelated employee (emp-lone).
const ORG = "org-alpha";
const OTHER_ORG = "org-beta";

const managerRow: EmployeeRow = { id: "emp-mgr", organization_id: ORG, user_id: "user-mgr", manager_id: null };
const directReport: EmployeeRow = { id: "emp-report", organization_id: ORG, user_id: "user-report", manager_id: "emp-mgr" };
const otherManagersReport: EmployeeRow = { id: "emp-other-report", organization_id: ORG, user_id: "user-or", manager_id: "emp-mgr-2" };
const unrelatedEmployee: EmployeeRow = { id: "emp-lone", organization_id: ORG, user_id: "user-lone", manager_id: null };
const crossOrgEmployee: EmployeeRow = { id: "emp-foreign", organization_id: OTHER_ORG, user_id: "user-foreign", manager_id: null };

describe("Employee SELECT scope (simulated Phase 2 RLS policy)", () => {
  describe("HR Admin / Organization Admin", () => {
    (["hr_admin", "organization_admin"] as RoleType[]).forEach((role) => {
      it(`should give ${role} organization-wide employee visibility`, () => {
        const ctx = contextFor(role, { userId: "user-admin" });
        expect(canSelectEmployee(ctx, managerRow)).toBe(true);
        expect(canSelectEmployee(ctx, directReport)).toBe(true);
        expect(canSelectEmployee(ctx, otherManagersReport)).toBe(true);
        expect(canSelectEmployee(ctx, unrelatedEmployee)).toBe(true);
      });

      it(`should never let ${role} cross the tenant boundary`, () => {
        const ctx = contextFor(role, { userId: "user-admin" });
        expect(canSelectEmployee(ctx, crossOrgEmployee)).toBe(false);
      });
    });
  });

  describe("Manager", () => {
    const managerCtx = contextFor("manager", { userId: "user-mgr", employeeId: "emp-mgr" });

    it("should let a manager view their direct reports", () => {
      expect(canSelectEmployee(managerCtx, directReport)).toBe(true);
    });

    it("should let a manager view their own employee record", () => {
      expect(canSelectEmployee(managerCtx, managerRow)).toBe(true);
    });

    it("should NOT let a manager view unrelated employees", () => {
      expect(canSelectEmployee(managerCtx, unrelatedEmployee)).toBe(false);
    });

    it("should NOT let a manager view another manager's reports", () => {
      expect(canSelectEmployee(managerCtx, otherManagersReport)).toBe(false);
    });

    it("should NOT let a manager cross the tenant boundary", () => {
      expect(canSelectEmployee(managerCtx, crossOrgEmployee)).toBe(false);
    });

    it("should confirm managers do not hold org-wide employees.view", () => {
      expect(resolveRolePermissions("manager")).not.toContain(PERMISSIONS.EMPLOYEES_VIEW);
    });

    it("should return no team rows for a manager without a linked employee record", () => {
      const unlinkedManager = contextFor("manager", { userId: "user-mgr", employeeId: null });
      expect(canSelectEmployee(unlinkedManager, directReport)).toBe(false);
      expect(canSelectEmployee(unlinkedManager, unrelatedEmployee)).toBe(false);
    });
  });

  describe("Employee", () => {
    it("should let an employee view only their own record", () => {
      const ctx = contextFor("employee", { userId: "user-lone", employeeId: "emp-lone" });
      expect(canSelectEmployee(ctx, unrelatedEmployee)).toBe(true); // own row (user_id matches)
      expect(canSelectEmployee(ctx, managerRow)).toBe(false);
      expect(canSelectEmployee(ctx, directReport)).toBe(false);
    });

    it("should NOT let an employee view another employee's record", () => {
      const ctx = contextFor("employee", { userId: "user-report", employeeId: "emp-report" });
      expect(canSelectEmployee(ctx, unrelatedEmployee)).toBe(false);
    });

    it("should NOT let an employee cross the tenant boundary", () => {
      const ctx = contextFor("employee", { userId: "user-foreign", employeeId: null });
      // Same auth user, but their session org is org-alpha: foreign row stays invisible.
      expect(canSelectEmployee(ctx, crossOrgEmployee)).toBe(false);
    });
  });
});
