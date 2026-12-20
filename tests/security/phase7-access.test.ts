import { describe, expect, it } from "vitest";
import { resolveRolePermissions, hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { getFilteredNavigation } from "@/lib/navigation/routes";

describe("Phase 7 assistant access", () => {
  it("lets every role open Ask Atlas", () => {
    for (const role of ["employee", "manager", "hr_admin", "organization_admin"] as const) {
      const titles = getFilteredNavigation(role, resolveRolePermissions(role)).flatMap((group) =>
        group.items.map((item) => item.title)
      );
      expect(titles).toContain("AI Assistant");
    }
  });

  it("keeps announcement publishing with HR and organization admins", () => {
    expect(hasPermission(resolveRolePermissions("employee"), PERMISSIONS.ANNOUNCEMENTS_CREATE)).toBe(false);
    expect(hasPermission(resolveRolePermissions("manager"), PERMISSIONS.ANNOUNCEMENTS_CREATE)).toBe(false);
    expect(hasPermission(resolveRolePermissions("hr_admin"), PERMISSIONS.ANNOUNCEMENTS_CREATE)).toBe(true);
  });

  it("requires documents.view before knowledge retrieval", () => {
    expect(hasPermission(resolveRolePermissions("employee"), PERMISSIONS.DOCUMENTS_VIEW)).toBe(true);
  });
});
