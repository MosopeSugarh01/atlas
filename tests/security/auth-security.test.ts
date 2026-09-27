import { describe, it, expect } from "vitest";
import { sanitizeErrorMessage, AppError } from "@/lib/utils/error";
import { resolveRolePermissions, hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";

describe("Security & Authorization Boundary Audit", () => {
  describe("Information Leakage Prevention", () => {
    it("should never leak internal SQL / database errors to clients", () => {
      const dbError = new Error('duplicate key value violates unique constraint "organizations_slug_key"');
      const sanitized = sanitizeErrorMessage(dbError);
      expect(sanitized).not.toContain("organizations_slug_key");
      expect(sanitized).not.toContain("constraint");
      expect(sanitized).toBe("An account with this email address already exists.");
    });

    it("should mask generic internal server exceptions", () => {
      const internalFatal = new Error("FATAL: connection pool exhausted at postgres:5432 /var/run/secret.sock");
      const sanitized = sanitizeErrorMessage(internalFatal);
      expect(sanitized).not.toContain("postgres");
      expect(sanitized).not.toContain("secret.sock");
      expect(sanitized).toBe("Something went wrong. Please try again or contact support.");
    });

    it("should safely surface AppError user messages", () => {
      const appErr = new AppError("Invalid department code", 400, { internalSql: "SELECT 1" });
      const sanitized = sanitizeErrorMessage(appErr);
      expect(sanitized).toBe("Invalid department code");
    });
  });

  describe("Privilege Escalation & Role Boundaries", () => {
    it("should strictly prevent Employee from exercising Admin permissions", () => {
      const employeePerms = resolveRolePermissions("employee");
      expect(hasPermission(employeePerms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
      expect(hasPermission(employeePerms, PERMISSIONS.USERS_MANAGE)).toBe(false);
      expect(hasPermission(employeePerms, PERMISSIONS.EMPLOYEES_DELETE)).toBe(false);
      expect(hasPermission(employeePerms, PERMISSIONS.EMPLOYEES_CREATE)).toBe(false);
    });

    it("should strictly prevent Manager from managing organization settings", () => {
      const managerPerms = resolveRolePermissions("manager");
      expect(hasPermission(managerPerms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
      expect(hasPermission(managerPerms, PERMISSIONS.USERS_MANAGE)).toBe(false);
      expect(hasPermission(managerPerms, PERMISSIONS.EMPLOYEES_DELETE)).toBe(false);
    });

    it("should prevent HR Admin from managing top-level organization root settings", () => {
      const hrAdminPerms = resolveRolePermissions("hr_admin");
      expect(hasPermission(hrAdminPerms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
      // But HR admin CAN manage users and employees
      expect(hasPermission(hrAdminPerms, PERMISSIONS.USERS_MANAGE)).toBe(true);
      expect(hasPermission(hrAdminPerms, PERMISSIONS.EMPLOYEES_CREATE)).toBe(true);
    });
  });
});
