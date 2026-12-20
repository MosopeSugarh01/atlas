import { describe, it, expect } from "vitest";
import {
  resolveRolePermissions,
  hasPermission,
  hasAnyPermission,
  hasAllPermissions,
  isRoleAllowed,
} from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";

describe("RBAC Permission Engine", () => {
  it("should grant all permissions to organization_admin", () => {
    const permissions = resolveRolePermissions("organization_admin");
    expect(permissions).toContain(PERMISSIONS.ORGANIZATION_MANAGE);
    expect(permissions).toContain(PERMISSIONS.EMPLOYEES_CREATE);
    expect(permissions).toContain(PERMISSIONS.LEAVE_MANAGE);
    expect(permissions.length).toBe(Object.keys(PERMISSIONS).length);
  });

  it("should grant operations permissions to hr_admin without organization.manage", () => {
    const permissions = resolveRolePermissions("hr_admin");
    expect(permissions).toContain(PERMISSIONS.EMPLOYEES_VIEW);
    expect(permissions).toContain(PERMISSIONS.EMPLOYEES_CREATE);
    expect(permissions).toContain(PERMISSIONS.LEAVE_MANAGE);
    expect(permissions).toContain(PERMISSIONS.REQUESTS_MANAGE);
    expect(permissions).not.toContain(PERMISSIONS.ORGANIZATION_MANAGE);
  });

  it("should grant approval permissions to manager without org-wide employee visibility", () => {
    const permissions = resolveRolePermissions("manager");
    expect(permissions).toContain(PERMISSIONS.LEAVE_APPROVE);
    expect(permissions).toContain(PERMISSIONS.LEAVE_VIEW);
    expect(permissions).toContain(PERMISSIONS.LEAVE_CREATE);
    // Phase 2: direct-report visibility is a database scope rule
    // (employees SELECT RLS: manager_id = auth_employee_id()),
    // NOT the org-wide employees.view permission.
    expect(permissions).not.toContain(PERMISSIONS.EMPLOYEES_VIEW);
    expect(permissions).not.toContain(PERMISSIONS.EMPLOYEES_CREATE);
    expect(permissions).not.toContain(PERMISSIONS.EMPLOYEES_UPDATE);
    expect(permissions).not.toContain(PERMISSIONS.ORGANIZATION_MANAGE);
    expect(permissions).toContain(PERMISSIONS.ANALYTICS_VIEW);
  });

  it("should grant basic self-service permissions to employee", () => {
    const permissions = resolveRolePermissions("employee");
    expect(permissions).toContain(PERMISSIONS.LEAVE_VIEW);
    expect(permissions).toContain(PERMISSIONS.LEAVE_CREATE);
    expect(permissions).toContain(PERMISSIONS.REQUESTS_CREATE);
    expect(permissions).toContain(PERMISSIONS.DOCUMENTS_VIEW);
    expect(permissions).toContain(PERMISSIONS.ANNOUNCEMENTS_VIEW);

    expect(permissions).not.toContain(PERMISSIONS.EMPLOYEES_VIEW);
    expect(permissions).not.toContain(PERMISSIONS.LEAVE_APPROVE);
    expect(permissions).not.toContain(PERMISSIONS.ORGANIZATION_MANAGE);
  });

  it("should correctly evaluate hasPermission", () => {
    const userPermissions = [PERMISSIONS.LEAVE_VIEW, PERMISSIONS.LEAVE_CREATE];
    expect(hasPermission(userPermissions, PERMISSIONS.LEAVE_VIEW)).toBe(true);
    expect(hasPermission(userPermissions, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
    expect(hasPermission(null, PERMISSIONS.LEAVE_VIEW)).toBe(false);
  });

  it("should correctly evaluate hasAnyPermission", () => {
    const userPermissions = [PERMISSIONS.LEAVE_VIEW];
    expect(
      hasAnyPermission(userPermissions, [
        PERMISSIONS.LEAVE_VIEW,
        PERMISSIONS.ORGANIZATION_MANAGE,
      ])
    ).toBe(true);
    expect(
      hasAnyPermission(userPermissions, [
        PERMISSIONS.ORGANIZATION_MANAGE,
        PERMISSIONS.EMPLOYEES_DELETE,
      ])
    ).toBe(false);
  });

  it("should correctly evaluate hasAllPermissions", () => {
    const userPermissions = [PERMISSIONS.LEAVE_VIEW, PERMISSIONS.LEAVE_CREATE];
    expect(
      hasAllPermissions(userPermissions, [
        PERMISSIONS.LEAVE_VIEW,
        PERMISSIONS.LEAVE_CREATE,
      ])
    ).toBe(true);
    expect(
      hasAllPermissions(userPermissions, [
        PERMISSIONS.LEAVE_VIEW,
        PERMISSIONS.ORGANIZATION_MANAGE,
      ])
    ).toBe(false);
  });

  it("should correctly evaluate isRoleAllowed", () => {
    expect(isRoleAllowed("organization_admin", ["organization_admin", "hr_admin"])).toBe(true);
    expect(isRoleAllowed("employee", ["organization_admin", "hr_admin"])).toBe(false);
  });
});
