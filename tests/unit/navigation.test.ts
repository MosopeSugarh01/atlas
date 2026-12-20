import { describe, it, expect } from "vitest";
import { getFilteredNavigation } from "@/lib/navigation/routes";
import { resolveRolePermissions } from "@/lib/permissions/rbac";

describe("Role-Aware Navigation Filtering", () => {
  it("should show restricted navigation to standard employees", () => {
    const role = "employee";
    const permissions = resolveRolePermissions(role);
    const groups = getFilteredNavigation(role, permissions);
    const allTitles = groups.flatMap((g) => g.items.map((i) => i.title));

    expect(allTitles).toContain("Home / Dashboard");
    expect(allTitles).toContain("My Profile");
    expect(allTitles).toContain("Onboarding");
    expect(allTitles).toContain("Leave");
    expect(allTitles).toContain("HR Requests");
    expect(allTitles).toContain("Documents & Knowledge");
    expect(allTitles).toContain("Announcements");
    expect(allTitles).toContain("AI Assistant");

    // Employee must NOT see:
    expect(allTitles).not.toContain("My Team");
    expect(allTitles).not.toContain("Employees Directory");
    expect(allTitles).not.toContain("Departments");
    expect(allTitles).not.toContain("Analytics");
    expect(allTitles).not.toContain("Organization Settings");
  });

  it("should show team management to managers", () => {
    const role = "manager";
    const permissions = resolveRolePermissions(role);
    const groups = getFilteredNavigation(role, permissions);
    const allTitles = groups.flatMap((g) => g.items.map((i) => i.title));

    expect(allTitles).toContain("My Team");
    expect(allTitles).toContain("Leave");
    expect(allTitles).toContain("Analytics");
    expect(allTitles).not.toContain("Audit Logs");
    expect(allTitles).not.toContain("Organization Settings");
    expect(allTitles).not.toContain("Departments");
    // Phase 2: managers do not hold employees.view and must not see the org directory.
    expect(allTitles).not.toContain("Employees Directory");
  });

  it("should show full organization administration to organization_admin", () => {
    const role = "organization_admin";
    const permissions = resolveRolePermissions(role);
    const groups = getFilteredNavigation(role, permissions);
    const allTitles = groups.flatMap((g) => g.items.map((i) => i.title));

    expect(allTitles).toContain("Employees Directory");
    expect(allTitles).toContain("Departments");
    expect(allTitles).toContain("Analytics");
    expect(allTitles).toContain("Audit Logs");
    expect(allTitles).toContain("Organization Settings");
  });
});
