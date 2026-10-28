import { describe, expect, it } from "vitest";
import { employeeInvitationSchema, invitationEligibility } from "@/features/employees/invitations/invitation-policy";

describe("employee invitation policy", () => {
  const employee = { user_id: null, email: "person@example.com", employment_status: "active" };
  it("requires an employee UUID rather than accepting an arbitrary email", () => {
    expect(employeeInvitationSchema.safeParse({ employeeId: "invalid", email: "other@example.com" }).success).toBe(false);
    expect(employeeInvitationSchema.safeParse({ employeeId: "11111111-1111-4111-8111-111111111111" }).success).toBe(true);
  });
  it("permits inviting an unlinked active employee", () => {
    expect(invitationEligibility(employee)).toEqual({ allowed: true });
  });
  it("refuses already linked employees", () => {
    expect(invitationEligibility({ ...employee, user_id: "some-auth-user" })).toEqual({ allowed: false, reason: "already-linked" });
  });
  it.each(["suspended", "offboarded"])("refuses %s employees", (employment_status) => {
    expect(invitationEligibility({ ...employee, employment_status })).toEqual({ allowed: false, reason: "inactive-employee" });
  });
  it("refuses records with missing email", () => {
    expect(invitationEligibility({ ...employee, email: " " })).toEqual({ allowed: false, reason: "missing-email" });
  });
});
