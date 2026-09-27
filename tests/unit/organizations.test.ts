import { describe, it, expect } from "vitest";
import { updateOrganizationSchema } from "@/features/organizations/validations/organization.schema";
import { resolveRolePermissions, hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";

describe("Organization Management Feature", () => {
  describe("Validation Schema", () => {
    it("should accept valid organization update data", () => {
      const validData = {
        name: "Acme Corporation",
        industry: "Enterprise Technology",
        country: "Nigeria",
        timezone: "Africa/Lagos",
        logo_url: "https://example.com/logo.png",
      };

      const result = updateOrganizationSchema.safeParse(validData);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.name).toBe("Acme Corporation");
        expect(result.data.timezone).toBe("Africa/Lagos");
      }
    });

    it("should accept empty or null logo_url and optional fields", () => {
      const validMinimal = {
        name: "Acme Corp",
        timezone: "Europe/London",
        logo_url: "",
        industry: null,
        country: null,
      };

      const result = updateOrganizationSchema.safeParse(validMinimal);
      expect(result.success).toBe(true);
    });

    it("should reject organization names shorter than 2 characters", () => {
      const invalidData = {
        name: "A",
        timezone: "Africa/Lagos",
      };

      const result = updateOrganizationSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.name).toBeDefined();
      }
    });

    it("should reject invalid logo URL format", () => {
      const invalidData = {
        name: "Acme Corporation",
        timezone: "Africa/Lagos",
        logo_url: "not-a-valid-url",
      };

      const result = updateOrganizationSchema.safeParse(invalidData);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.logo_url).toBeDefined();
      }
    });
  });

  describe("RBAC & Authorization Boundaries", () => {
    it("should allow Organization Admin to manage organization settings", () => {
      const perms = resolveRolePermissions("organization_admin");
      expect(hasPermission(perms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(true);
    });

    it("should deny HR Admin from managing organization settings", () => {
      const perms = resolveRolePermissions("hr_admin");
      expect(hasPermission(perms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
    });

    it("should deny Manager from managing organization settings", () => {
      const perms = resolveRolePermissions("manager");
      expect(hasPermission(perms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
    });

    it("should deny Employee from managing organization settings", () => {
      const perms = resolveRolePermissions("employee");
      expect(hasPermission(perms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
    });
  });
});
