import { describe, it, expect } from "vitest";
import {
  createEmployeeSchema,
  updateEmployeeSchema,
} from "@/features/employees/validations/employee.schema";
import { resolveRolePermissions, hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";

describe("Employee Foundation Feature", () => {
  describe("Validation Schemas", () => {
    it("should accept valid employee creation data", () => {
      const valid = {
        employee_number: "EMP-001",
        first_name: "Jane",
        last_name: "Doe",
        email: "jane.doe@company.com",
        phone: "+2348012345678",
        job_title: "Product Manager",
        department_id: "00000000-0000-0000-0000-000000000001",
        manager_id: "00000000-0000-0000-0000-000000000002",
        employment_type: "full_time" as const,
        employment_status: "active" as const,
        start_date: "2026-01-15",
      };

      const result = createEmployeeSchema.safeParse(valid);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.employee_number).toBe("EMP-001");
        expect(result.data.email).toBe("jane.doe@company.com");
      }
    });

    it("should reject employee creation when employee number is missing", () => {
      const invalid = {
        employee_number: "",
        first_name: "Jane",
        last_name: "Doe",
        email: "jane.doe@company.com",
      };

      const result = createEmployeeSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.employee_number).toBeDefined();
      }
    });

    it("should reject invalid email format", () => {
      const invalid = {
        employee_number: "EMP-002",
        first_name: "Jane",
        last_name: "Doe",
        email: "not-an-email",
      };

      const result = createEmployeeSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.email).toBeDefined();
      }
    });

    it("should reject invalid start date format", () => {
      const invalid = {
        employee_number: "EMP-003",
        first_name: "Jane",
        last_name: "Doe",
        email: "jane@company.com",
        start_date: "15-01-2026", // Invalid format, expected YYYY-MM-DD
      };

      const result = createEmployeeSchema.safeParse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.start_date).toBeDefined();
      }
    });

    it("should validate employee update schema", () => {
      const validUpdate = {
        id: "00000000-0000-0000-0000-000000000001",
        employee_number: "EMP-001",
        first_name: "Jane",
        last_name: "Smith",
        email: "jane.smith@company.com",
        employment_type: "full_time" as const,
        employment_status: "active" as const,
      };

      const result = updateEmployeeSchema.safeParse(validUpdate);
      expect(result.success).toBe(true);
    });
  });

  describe("RBAC & Authorization Boundaries", () => {
    it("should permit Organization Admin and HR Admin to create and update employees", () => {
      const orgAdminPerms = resolveRolePermissions("organization_admin");
      const hrAdminPerms = resolveRolePermissions("hr_admin");

      expect(hasPermission(orgAdminPerms, PERMISSIONS.EMPLOYEES_CREATE)).toBe(true);
      expect(hasPermission(orgAdminPerms, PERMISSIONS.EMPLOYEES_UPDATE)).toBe(true);

      expect(hasPermission(hrAdminPerms, PERMISSIONS.EMPLOYEES_CREATE)).toBe(true);
      expect(hasPermission(hrAdminPerms, PERMISSIONS.EMPLOYEES_UPDATE)).toBe(true);
    });

    it("should deny Manager from creating or updating global employee records", () => {
      const managerPerms = resolveRolePermissions("manager");
      expect(hasPermission(managerPerms, PERMISSIONS.EMPLOYEES_CREATE)).toBe(false);
      expect(hasPermission(managerPerms, PERMISSIONS.EMPLOYEES_UPDATE)).toBe(false);
    });

    it("should deny standard Employee from creating or updating global employee records", () => {
      const employeePerms = resolveRolePermissions("employee");
      expect(hasPermission(employeePerms, PERMISSIONS.EMPLOYEES_CREATE)).toBe(false);
      expect(hasPermission(employeePerms, PERMISSIONS.EMPLOYEES_UPDATE)).toBe(false);
    });
  });
});
