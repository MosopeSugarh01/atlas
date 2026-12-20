import { describe, expect, it } from "vitest";
import { employeeInvitationSchema, invitationEligibility } from "@/features/employees/invitations/invitation-policy";
import { mayDeleteCreatedAuthUser, planEmployeeInvitation } from "@/features/employees/invitations/invitation-provisioning";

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

describe("employee invitation provisioning plan", () => {
  const organizationId = "11111111-1111-4111-8111-111111111111";
  const employee = {
    id: "33333333-3333-4333-8333-333333333333",
    organization_id: organizationId,
    user_id: null,
    email: "person@example.com",
    employment_status: "active",
  };
  const authUser = {
    id: "44444444-4444-4444-8444-444444444444",
    email: "Person@Example.com",
    email_confirmed_at: null,
  };

  it("creates an Auth user only when the address is not already registered", () => {
    expect(planEmployeeInvitation({
      organizationId,
      employee,
      authUser: null,
      profile: null,
      linkedEmployeeId: null,
    })).toEqual({ action: "create" });
  });

  it("reuses an unconfirmed Auth user that is not linked to a profile or employee", () => {
    expect(planEmployeeInvitation({
      organizationId,
      employee,
      authUser,
      profile: null,
      linkedEmployeeId: null,
    })).toEqual({ action: "reuse", authUserId: authUser.id });
  });

  it("refuses an Auth user already linked in another organization", () => {
    expect(planEmployeeInvitation({
      organizationId,
      employee,
      authUser,
      profile: {
        id: authUser.id,
        organization_id: "22222222-2222-4222-8222-222222222222",
        status: "invited",
      },
      linkedEmployeeId: null,
    })).toEqual({ action: "refuse", reason: "linked-elsewhere" });
  });

  it("refuses a confirmed Auth user without creating or reusing it", () => {
    expect(planEmployeeInvitation({
      organizationId,
      employee,
      authUser: { ...authUser, email_confirmed_at: "2026-01-01T00:00:00Z" },
      profile: null,
      linkedEmployeeId: null,
    })).toEqual({ action: "refuse", reason: "confirmed-account" });
  });

  it("resends only for this organization's still-invited profile", () => {
    expect(planEmployeeInvitation({
      organizationId,
      employee: { ...employee, user_id: authUser.id, employment_status: "invited" },
      authUser,
      profile: { id: authUser.id, organization_id: organizationId, status: "invited" },
      linkedEmployeeId: employee.id,
    })).toEqual({ action: "resend", delivery: "invitation" });
  });

  describe("after the employee opened a link and the address is confirmed", () => {
    const confirmed = { ...authUser, email_confirmed_at: "2026-01-01T00:00:00Z" };
    const linked = { ...employee, user_id: authUser.id, employment_status: "invited" };
    const invitedProfile = { id: authUser.id, organization_id: organizationId, status: "invited" };

    it("sends a sign-in link while the profile is still invited", () => {
      expect(planEmployeeInvitation({
        organizationId,
        employee: linked,
        authUser: confirmed,
        profile: invitedProfile,
        linkedEmployeeId: employee.id,
      })).toEqual({ action: "resend", delivery: "sign-in-link" });
    });

    it.each(["active", "suspended", "archived"])("sends nothing once the profile is %s", (status) => {
      expect(planEmployeeInvitation({
        organizationId,
        employee: linked,
        authUser: confirmed,
        profile: { ...invitedProfile, status },
        linkedEmployeeId: employee.id,
      })).toEqual({ action: "refuse", reason: "already-active" });
    });

    it.each(["suspended", "offboarded"])("sends nothing to a %s employee", (employment_status) => {
      expect(planEmployeeInvitation({
        organizationId,
        employee: { ...linked, employment_status },
        authUser: confirmed,
        profile: invitedProfile,
        linkedEmployeeId: employee.id,
      })).toEqual({ action: "refuse", reason: "inactive-employee" });
    });

    it("sends nothing when the profile belongs to another organization", () => {
      expect(planEmployeeInvitation({
        organizationId,
        employee: linked,
        authUser: confirmed,
        profile: { ...invitedProfile, organization_id: "22222222-2222-4222-8222-222222222222" },
        linkedEmployeeId: employee.id,
      })).toEqual({ action: "refuse", reason: "linked-elsewhere" });
    });

    it("sends nothing when the profile is missing", () => {
      expect(planEmployeeInvitation({
        organizationId,
        employee: linked,
        authUser: confirmed,
        profile: null,
        linkedEmployeeId: employee.id,
      })).toEqual({ action: "refuse", reason: "linked-elsewhere" });
    });

    it("sends nothing when the account is linked to a different employee", () => {
      expect(planEmployeeInvitation({
        organizationId,
        employee: linked,
        authUser: confirmed,
        profile: invitedProfile,
        linkedEmployeeId: "55555555-5555-4555-8555-555555555555",
      })).toEqual({ action: "refuse", reason: "linked-elsewhere" });
    });

    it("sends nothing when the employee is linked to a different account", () => {
      expect(planEmployeeInvitation({
        organizationId,
        employee: { ...linked, user_id: "66666666-6666-4666-8666-666666666666" },
        authUser: confirmed,
        profile: invitedProfile,
        linkedEmployeeId: employee.id,
      })).toEqual({ action: "refuse", reason: "inconsistent-link" });
    });

    it("does not adopt a confirmed account for an employee with no link, even with an invited profile", () => {
      expect(planEmployeeInvitation({
        organizationId,
        employee,
        authUser: confirmed,
        profile: invitedProfile,
        linkedEmployeeId: null,
      })).toEqual({ action: "refuse", reason: "confirmed-account" });
    });
  });

  it("does not resend after the profile leaves the invited status", () => {
    expect(planEmployeeInvitation({
      organizationId,
      employee: { ...employee, user_id: authUser.id },
      authUser,
      profile: { id: authUser.id, organization_id: organizationId, status: "active" },
      linkedEmployeeId: employee.id,
    })).toEqual({ action: "refuse", reason: "already-active" });
  });

  it("deletes an Auth user only when this request created it and provisioning has not committed", () => {
    expect(mayDeleteCreatedAuthUser({ createdInThisRequest: true, provisioningCommitted: false })).toBe(true);
    expect(mayDeleteCreatedAuthUser({ createdInThisRequest: true, provisioningCommitted: true })).toBe(false);
    expect(mayDeleteCreatedAuthUser({ createdInThisRequest: false, provisioningCommitted: false })).toBe(false);
    expect(mayDeleteCreatedAuthUser({ createdInThisRequest: false, provisioningCommitted: true })).toBe(false);
  });

  it("refuses an employee that belongs to another organization", () => {
    expect(planEmployeeInvitation({
      organizationId,
      employee: { ...employee, organization_id: "22222222-2222-4222-8222-222222222222" },
      authUser: null,
      profile: null,
      linkedEmployeeId: null,
    })).toEqual({ action: "refuse", reason: "wrong-organization" });
  });
});
