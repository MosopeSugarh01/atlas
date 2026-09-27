import { describe, it, expect } from "vitest";
import { resolveRolePermissions } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { RoleType } from "@/types/database.types";

/**
 * SIMULATED TRIGGER TESTS — Phase 2 column protection.
 *
 * These tests mirror the logic of the two BEFORE INSERT/UPDATE trigger functions
 * created in supabase/migrations/20260102000000_phase2_employee_access.sql:
 *
 *   - protect_profile_authorization_fields (profiles: role / organization_id / status)
 *   - protect_employee_restricted_fields  (employees: self-service field whitelist)
 *
 * They exercise the real ROLE_DEFAULT_PERMISSIONS map, but they do NOT execute
 * against a live PostgreSQL database and therefore do NOT prove trigger behavior.
 * Live verification: supabase/verification/phase2_stage1_verification.sql.
 */

// ---------------------------------------------------------------------------
// Profiles trigger simulation
// ---------------------------------------------------------------------------

interface ProfileRow {
  id: string;
  role: string;
  organization_id: string | null;
  status: string;
  first_name?: string | null;
}

interface ProfileUpdateAttempt {
  /** auth.uid() — null represents the service-role / bootstrap context. */
  actorUid: string | null;
  actorHasUsersManage: boolean;
  oldRow: ProfileRow;
  newRow: ProfileRow;
}

/** Mirrors protect_profile_authorization_fields for UPDATE. */
function profileUpdateAllowed(attempt: ProfileUpdateAttempt): boolean {
  const { actorUid, actorHasUsersManage, oldRow, newRow } = attempt;
  if (actorUid === null) return true;

  const protectedChanged =
    newRow.role !== oldRow.role ||
    newRow.organization_id !== oldRow.organization_id ||
    newRow.status !== oldRow.status;

  if (!protectedChanged) return true;
  if (oldRow.id === actorUid) return false; // never self-escalate, even with users.manage
  return actorHasUsersManage;
}

/** Mirrors protect_profile_authorization_fields for INSERT. */
function profileInsertAllowed(actorUid: string | null, newRow: ProfileRow): boolean {
  if (actorUid === null) return true; // service-role bootstrap (signup flow)
  return newRow.role === "employee" && newRow.organization_id === null;
}

function hasUsersManage(role: RoleType): boolean {
  return resolveRolePermissions(role).includes(PERMISSIONS.USERS_MANAGE);
}

const selfProfile: ProfileRow = {
  id: "user-self",
  role: "employee",
  organization_id: "org-alpha",
  status: "active",
  first_name: "Ada",
};

describe("Profile authorization-field protection (simulated Phase 2 trigger)", () => {
  it("should reject self role escalation", () => {
    expect(
      profileUpdateAllowed({
        actorUid: "user-self",
        actorHasUsersManage: false,
        oldRow: selfProfile,
        newRow: { ...selfProfile, role: "organization_admin" },
      })
    ).toBe(false);
  });

  it("should reject self role escalation even for users.manage holders", () => {
    expect(hasUsersManage("hr_admin")).toBe(true);
    expect(
      profileUpdateAllowed({
        actorUid: "user-self",
        actorHasUsersManage: true,
        oldRow: { ...selfProfile, role: "hr_admin" },
        newRow: { ...selfProfile, role: "organization_admin" },
      })
    ).toBe(false);
  });

  it("should reject self organization (tenant) reassignment", () => {
    expect(
      profileUpdateAllowed({
        actorUid: "user-self",
        actorHasUsersManage: false,
        oldRow: selfProfile,
        newRow: { ...selfProfile, organization_id: "org-beta" },
      })
    ).toBe(false);
  });

  it("should reject self status escalation", () => {
    expect(
      profileUpdateAllowed({
        actorUid: "user-self",
        actorHasUsersManage: false,
        oldRow: { ...selfProfile, status: "suspended" },
        newRow: { ...selfProfile, status: "active" },
      })
    ).toBe(false);
  });

  it("should allow self updates to non-protected fields", () => {
    expect(
      profileUpdateAllowed({
        actorUid: "user-self",
        actorHasUsersManage: false,
        oldRow: selfProfile,
        newRow: { ...selfProfile, first_name: "Grace" },
      })
    ).toBe(true);
  });

  it("should allow admins with users.manage to change another user's role", () => {
    expect(
      profileUpdateAllowed({
        actorUid: "user-admin",
        actorHasUsersManage: hasUsersManage("organization_admin"),
        oldRow: selfProfile,
        newRow: { ...selfProfile, role: "manager" },
      })
    ).toBe(true);
  });

  it("should reject changing another user's role without users.manage", () => {
    expect(hasUsersManage("manager")).toBe(false);
    expect(
      profileUpdateAllowed({
        actorUid: "user-manager",
        actorHasUsersManage: hasUsersManage("manager"),
        oldRow: selfProfile,
        newRow: { ...selfProfile, role: "manager" },
      })
    ).toBe(false);
  });

  it("should allow the service-role bootstrap to create/update organization_admin profiles", () => {
    // Mirrors the signup flow: adminSupabase (service role => auth.uid() IS NULL).
    expect(
      profileInsertAllowed(null, {
        id: "new-user",
        role: "organization_admin",
        organization_id: "org-new",
        status: "active",
      })
    ).toBe(true);
    expect(
      profileUpdateAllowed({
        actorUid: null,
        actorHasUsersManage: false,
        oldRow: selfProfile,
        newRow: { ...selfProfile, role: "organization_admin" },
      })
    ).toBe(true);
  });

  it("should reject authenticated self-inserts with elevated role or org attachment", () => {
    expect(
      profileInsertAllowed("user-new", {
        id: "user-new",
        role: "organization_admin",
        organization_id: null,
        status: "active",
      })
    ).toBe(false);
    expect(
      profileInsertAllowed("user-new", {
        id: "user-new",
        role: "employee",
        organization_id: "org-alpha",
        status: "active",
      })
    ).toBe(false);
    expect(
      profileInsertAllowed("user-new", {
        id: "user-new",
        role: "employee",
        organization_id: null,
        status: "active",
      })
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Employees trigger simulation
// ---------------------------------------------------------------------------

/** Whitelist from the migration (updated_at is managed by the Phase 0 timestamp trigger). */
const SELF_SERVICE_FIELDS = [
  "phone",
  "address",
  "emergency_contact_name",
  "emergency_contact_phone",
  "updated_at",
] as const;

type EmployeeRecord = Record<string, unknown> & { user_id: string | null };

interface EmployeeUpdateAttempt {
  actorUid: string | null;
  actorHasEmployeesUpdate: boolean;
  oldRow: EmployeeRecord;
  newRow: EmployeeRecord;
}

/** Mirrors protect_employee_restricted_fields (jsonb whitelist-strip comparison). */
function employeeUpdateAllowed(attempt: EmployeeUpdateAttempt): boolean {
  const { actorUid, actorHasEmployeesUpdate, oldRow, newRow } = attempt;
  if (actorUid === null) return true;
  if (actorHasEmployeesUpdate) return true;
  if (oldRow.user_id === null || oldRow.user_id !== actorUid) return false;

  const strip = (row: EmployeeRecord) => {
    const copy: Record<string, unknown> = { ...row };
    SELF_SERVICE_FIELDS.forEach((f) => delete copy[f]);
    return copy;
  };
  return JSON.stringify(strip(newRow)) === JSON.stringify(strip(oldRow));
}

function hasEmployeesUpdate(role: RoleType): boolean {
  return resolveRolePermissions(role).includes(PERMISSIONS.EMPLOYEES_UPDATE);
}

const ownRecord: EmployeeRecord = {
  id: "emp-1",
  organization_id: "org-alpha",
  user_id: "user-self",
  employee_number: "EMP-001",
  first_name: "Ada",
  last_name: "Lovelace",
  email: "ada@org-alpha.com",
  phone: "+2348000000000",
  address: null,
  emergency_contact_name: null,
  emergency_contact_phone: null,
  job_title: "Engineer",
  department_id: "dept-1",
  manager_id: "emp-9",
  employment_type: "full_time",
  employment_status: "active",
  start_date: "2026-01-01",
};

describe("Employee restricted-field protection (simulated Phase 2 trigger)", () => {
  it("should allow self-update of every approved self-service field", () => {
    const changes: Array<Partial<EmployeeRecord>> = [
      { phone: "+2348111111111" },
      { address: "12 Marina Road, Lagos" },
      { emergency_contact_name: "Charles Babbage" },
      { emergency_contact_phone: "+2348222222222" },
      {
        phone: "+2348111111111",
        address: "12 Marina Road, Lagos",
        emergency_contact_name: "Charles Babbage",
        emergency_contact_phone: "+2348222222222",
      },
    ];
    changes.forEach((change) => {
      expect(
        employeeUpdateAllowed({
          actorUid: "user-self",
          actorHasEmployeesUpdate: false,
          oldRow: ownRecord,
          newRow: { ...ownRecord, ...change },
        })
      ).toBe(true);
    });
  });

  it("should reject self-update of every protected field", () => {
    const forbiddenChanges: Array<Partial<EmployeeRecord>> = [
      { employee_number: "EMP-999" },
      { first_name: "Root" },
      { last_name: "Admin" },
      { email: "elevated@org-alpha.com" },
      { job_title: "Chief Executive Officer" },
      { department_id: "dept-2" },
      { manager_id: null },
      { employment_type: "contract" },
      { employment_status: "offboarded" },
      { start_date: "2020-01-01" },
      { organization_id: "org-beta" },
      { user_id: "user-other" },
      { id: "emp-2" },
    ];
    forbiddenChanges.forEach((change) => {
      expect(
        employeeUpdateAllowed({
          actorUid: "user-self",
          actorHasEmployeesUpdate: false,
          oldRow: ownRecord,
          newRow: { ...ownRecord, ...change },
        })
      ).toBe(false);
    });
  });

  it("should reject a whitelist edit smuggled together with a protected-field change", () => {
    expect(
      employeeUpdateAllowed({
        actorUid: "user-self",
        actorHasEmployeesUpdate: false,
        oldRow: ownRecord,
        newRow: { ...ownRecord, phone: "+2348111111111", employment_status: "active", employee_number: "EMP-000" },
      })
    ).toBe(false);
  });

  it("should reject updates to a record not linked to the caller", () => {
    expect(
      employeeUpdateAllowed({
        actorUid: "user-intruder",
        actorHasEmployeesUpdate: false,
        oldRow: ownRecord,
        newRow: { ...ownRecord, phone: "+2348111111111" },
      })
    ).toBe(false);
  });

  it("should reject updates to an unlinked record even by an employee-role caller", () => {
    const unlinked = { ...ownRecord, user_id: null };
    expect(
      employeeUpdateAllowed({
        actorUid: "user-self",
        actorHasEmployeesUpdate: false,
        oldRow: unlinked,
        newRow: { ...unlinked, phone: "+2348111111111" },
      })
    ).toBe(false);
  });

  it("should preserve full-record updates for HR Admin and Organization Admin", () => {
    (["hr_admin", "organization_admin"] as RoleType[]).forEach((role) => {
      expect(hasEmployeesUpdate(role)).toBe(true);
      expect(
        employeeUpdateAllowed({
          actorUid: "user-admin",
          actorHasEmployeesUpdate: hasEmployeesUpdate(role),
          oldRow: ownRecord,
          newRow: { ...ownRecord, employment_status: "suspended", department_id: "dept-2" },
        })
      ).toBe(true);
    });
  });

  it("should confirm manager and employee roles lack employees.update", () => {
    expect(hasEmployeesUpdate("manager")).toBe(false);
    expect(hasEmployeesUpdate("employee")).toBe(false);
  });

  it("should allow the service-role context full updates (bootstrap/admin tooling)", () => {
    expect(
      employeeUpdateAllowed({
        actorUid: null,
        actorHasEmployeesUpdate: false,
        oldRow: ownRecord,
        newRow: { ...ownRecord, user_id: "user-linked" },
      })
    ).toBe(true);
  });
});
