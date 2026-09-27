import { describe, it, expect } from "vitest";
import { selfServiceProfileSchema } from "@/features/employees/validations/self-service.schema";
import {
  SELF_SERVICE_UPDATE_FIELDS,
  applyOwnEmployeeScope,
  selfServiceView,
  toSelfServiceUpdate,
} from "@/features/employees/self-service";

/**
 * Application-level tests for employee self-service.
 *
 * These tests execute the real Zod schema and the real query-scope / update
 * payload helpers used by the profile page and updateMyEmployeeProfileAction.
 * They do NOT connect to PostgreSQL and do NOT prove RLS or the Stage 1
 * column-protection trigger. Database enforcement remains covered by
 * supabase/verification/phase2_stage1_verification.sql.
 */

const FORBIDDEN_FIELDS = [
  "employee_number",
  "first_name",
  "last_name",
  "email",
  "job_title",
  "department_id",
  "manager_id",
  "employment_type",
  "employment_status",
  "start_date",
  "organization_id",
  "user_id",
  "id",
] as const;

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

describe("Employee self-service profile", () => {
  describe("Own-record resolution", () => {
    it("retrieves a profile by the authenticated user and organization only", () => {
      const { query, calls } = recorder();
      applyOwnEmployeeScope(query, "user-self", "org-alpha");

      expect(calls).toEqual([
        ["user_id", "user-self"],
        ["organization_id", "org-alpha"],
      ]);
      expect(calls.map(([column]) => column)).not.toContain("id");
    });

    it("treats a linked employee row as the profile view", () => {
      expect(selfServiceView({ id: "emp-1", user_id: "user-self" })).toBe("linked");
    });

    it("treats a missing employee row as the empty state", () => {
      expect(selfServiceView(null)).toBe("unlinked");
      expect(selfServiceView(undefined)).toBe("unlinked");
    });

    it("cannot target another employee: scope has no client employee id", () => {
      const { query, calls } = recorder();
      applyOwnEmployeeScope(query, "user-a", "org-a");

      expect(calls).not.toContainEqual(["id", expect.any(String)]);
      expect(calls).not.toContainEqual(["user_id", "user-b"]);
      expect(calls).not.toContainEqual(["organization_id", "org-b"]);
    });
  });

  describe("Permitted updates", () => {
    it("accepts a phone update", () => {
      const result = selfServiceProfileSchema.safeParse({ phone: "08012345678" });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(toSelfServiceUpdate(result.data).phone).toBe("08012345678");
      }
    });

    it("accepts an address update and trims it", () => {
      const result = selfServiceProfileSchema.safeParse({
        address: "  12 Marina Road, Lagos  ",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(toSelfServiceUpdate(result.data).address).toBe("12 Marina Road, Lagos");
      }
    });

    it("accepts an emergency contact name update", () => {
      const result = selfServiceProfileSchema.safeParse({
        emergency_contact_name: "Pat Doe",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(toSelfServiceUpdate(result.data).emergency_contact_name).toBe("Pat Doe");
      }
    });

    it("accepts an emergency contact phone update", () => {
      const result = selfServiceProfileSchema.safeParse({
        emergency_contact_phone: "08099999999",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(toSelfServiceUpdate(result.data).emergency_contact_phone).toBe("08099999999");
      }
    });

    it("writes only the four approved columns, storing blanks as null", () => {
      const parsed = selfServiceProfileSchema.parse({
        phone: "08012345678",
        address: "",
        emergency_contact_name: null,
        emergency_contact_phone: "   ",
      });
      const update = toSelfServiceUpdate(parsed);

      expect(Object.keys(update).sort()).toEqual([...SELF_SERVICE_UPDATE_FIELDS].sort());
      expect(update).toEqual({
        phone: "08012345678",
        address: null,
        emergency_contact_name: null,
        emergency_contact_phone: null,
      });
    });
  });

  describe("Rejected fields", () => {
    it.each(FORBIDDEN_FIELDS)("rejects %s even when sent with a valid phone", (field) => {
      const result = selfServiceProfileSchema.safeParse({
        phone: "08012345678",
        [field]: field === "start_date" ? "2026-01-01" : "not-allowed",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("Field lengths", () => {
    it("rejects a phone longer than 30 characters", () => {
      const result = selfServiceProfileSchema.safeParse({ phone: "1".repeat(31) });
      expect(result.success).toBe(false);
    });

    it("rejects an address longer than 500 characters", () => {
      const result = selfServiceProfileSchema.safeParse({ address: "a".repeat(501) });
      expect(result.success).toBe(false);
    });

    it("rejects an emergency contact name longer than 100 characters", () => {
      const result = selfServiceProfileSchema.safeParse({
        emergency_contact_name: "n".repeat(101),
      });
      expect(result.success).toBe(false);
    });

    it("rejects an emergency contact phone longer than 30 characters", () => {
      const result = selfServiceProfileSchema.safeParse({
        emergency_contact_phone: "9".repeat(31),
      });
      expect(result.success).toBe(false);
    });

    it("accepts values at the maximum length", () => {
      const result = selfServiceProfileSchema.safeParse({
        phone: "1".repeat(30),
        address: "a".repeat(500),
        emergency_contact_name: "n".repeat(100),
        emergency_contact_phone: "9".repeat(30),
      });
      expect(result.success).toBe(true);
    });
  });
});
