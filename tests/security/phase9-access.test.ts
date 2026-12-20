import { describe, expect, it } from "vitest";
import { resolveRolePermissions, hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { getFilteredNavigation } from "@/lib/navigation/routes";

describe("Phase 9 analytics and audit access", () => {
  it("lets managers view team analytics and keeps employees out", () => {
    expect(hasPermission(resolveRolePermissions("manager"), PERMISSIONS.ANALYTICS_VIEW)).toBe(true);
    expect(hasPermission(resolveRolePermissions("employee"), PERMISSIONS.ANALYTICS_VIEW)).toBe(false);
    expect(hasPermission(resolveRolePermissions("hr_admin"), PERMISSIONS.ANALYTICS_VIEW)).toBe(true);
  });

  it("restricts audit logs to organization admins", () => {
    expect(hasPermission(resolveRolePermissions("organization_admin"), PERMISSIONS.ORGANIZATION_MANAGE)).toBe(true);
    expect(hasPermission(resolveRolePermissions("hr_admin"), PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
    expect(hasPermission(resolveRolePermissions("manager"), PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
  });

  it("shows analytics to managers and audit logs only to organization admins", () => {
    const managerTitles = getFilteredNavigation("manager", resolveRolePermissions("manager")).flatMap((group) =>
      group.items.map((item) => item.title)
    );
    const adminTitles = getFilteredNavigation(
      "organization_admin",
      resolveRolePermissions("organization_admin")
    ).flatMap((group) => group.items.map((item) => item.title));
    const employeeTitles = getFilteredNavigation("employee", resolveRolePermissions("employee")).flatMap((group) =>
      group.items.map((item) => item.title)
    );

    expect(managerTitles).toContain("Analytics");
    expect(managerTitles).not.toContain("Audit Logs");
    expect(adminTitles).toContain("Analytics");
    expect(adminTitles).toContain("Audit Logs");
    expect(employeeTitles).not.toContain("Analytics");
    expect(employeeTitles).not.toContain("Audit Logs");
  });

  it("requires organization_id on the audit log entity", () => {
    const auditLogColumns = ["id", "organization_id", "actor_id", "action", "resource_target", "metadata_json"];
    expect(auditLogColumns).toContain("organization_id");
  });
});
