import { describe, it, expect } from "vitest";
import {
  createDepartmentSchema,
  updateDepartmentSchema,
  archiveDepartmentSchema,
} from "@/features/departments/validations/department.schema";
import { resolveRolePermissions, hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";

describe("Department Management Feature", () => {
  describe("Validation Schemas", () => {
    it("should accept valid department creation data", () => {
      const valid = {
        name: "Engineering",
        description: "Core software engineering and architecture team",
        department_head_id: "00000000-0000-0000-0000-000000000001",
      };

      const result = createDepartmentSchema.safeParse(valid);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.name).toBe("Engineering");
      }
    });

    it("should accept department creation with unassigned head", () => {
      const valid = {
        name: "Human Resources",
        description: null,
        department_head_id: "",
      };

      const result = createDepartmentSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it("should reject department with empty name", () => {
      const invalid = {
        name: "   ",
        description: "Some description",
      };

      const result = createDepartmentSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.name).toBeDefined();
      }
    });

    it("should validate department update schema including ID and status", () => {
      const validUpdate = {
        id: "00000000-0000-0000-0000-000000000001",
        name: "Engineering & QA",
        description: "Updated description",
        status: "active" as const,
        department_head_id: null,
      };

      const result = updateDepartmentSchema.safeParse(validUpdate);
      expect(result.success).toBe(true);
    });

    it("should validate archive department schema", () => {
      const validArchive = {
        id: "00000000-0000-0000-0000-000000000001",
      };

      const result = archiveDepartmentSchema.safeParse(validArchive);
      expect(result.success).toBe(true);
    });
  });

  describe("RBAC & Authorization Boundaries", () => {
    it("should permit Organization Admin to manage departments", () => {
      const perms = resolveRolePermissions("organization_admin");
      expect(hasPermission(perms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(true);
    });

    it("should deny HR Admin from managing departments", () => {
      const perms = resolveRolePermissions("hr_admin");
      expect(hasPermission(perms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
    });

    it("should deny Manager from managing departments", () => {
      const perms = resolveRolePermissions("manager");
      expect(hasPermission(perms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
    });

    it("should deny Employee from managing departments", () => {
      const perms = resolveRolePermissions("employee");
      expect(hasPermission(perms, PERMISSIONS.ORGANIZATION_MANAGE)).toBe(false);
    });
  });
});
