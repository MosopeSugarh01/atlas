/**
 * Decides how an invitation may use an Auth account.
 * The server action performs the Auth calls. This module does not.
 */

export type InvitationAuthUser = {
  id: string;
  email: string;
  email_confirmed_at: string | null;
};

export type InvitationProfileLink = {
  id: string;
  organization_id: string | null;
  status: string;
};

export type InvitationRefusalReason =
  | "wrong-organization"
  | "inactive-employee"
  | "missing-email"
  | "already-active"
  | "confirmed-account"
  | "linked-elsewhere"
  | "inconsistent-link"
  | "email-mismatch";

/**
 * How a resend reaches an employee whose account is already provisioned.
 * - invitation: the address is unconfirmed, so the invite email can be sent again.
 * - sign-in-link: the employee opened an earlier link, which confirmed the
 *   address, but never finished activation. Auth refuses to invite a confirmed
 *   address, so a one-time sign-in link is sent instead.
 */
export type InvitationResendDelivery = "invitation" | "sign-in-link";

export type InvitationPlan =
  | { action: "create" }
  | { action: "reuse"; authUserId: string }
  | { action: "resend"; delivery: InvitationResendDelivery }
  | { action: "refuse"; reason: InvitationRefusalReason };

export function planEmployeeInvitation(input: {
  organizationId: string;
  employee: {
    id: string;
    organization_id: string;
    user_id: string | null;
    email: string | null;
    employment_status: string;
  };
  authUser: InvitationAuthUser | null;
  profile: InvitationProfileLink | null;
  linkedEmployeeId: string | null;
}): InvitationPlan {
  const { organizationId, employee, authUser, profile, linkedEmployeeId } = input;

  if (employee.organization_id !== organizationId) {
    return { action: "refuse", reason: "wrong-organization" };
  }
  if (employee.employment_status === "suspended" || employee.employment_status === "offboarded") {
    return { action: "refuse", reason: "inactive-employee" };
  }
  if (!employee.email?.trim()) {
    return { action: "refuse", reason: "missing-email" };
  }
  if (authUser && authUser.email.toLowerCase() !== employee.email.toLowerCase()) {
    return { action: "refuse", reason: "email-mismatch" };
  }

  if (employee.user_id) {
    if (!authUser || authUser.id !== employee.user_id) {
      return { action: "refuse", reason: "inconsistent-link" };
    }
    if (!profile || profile.id !== authUser.id || profile.organization_id !== organizationId) {
      return { action: "refuse", reason: "linked-elsewhere" };
    }
    // profiles.status is the activation record. Once it leaves invited, nothing
    // is sent again, whether or not the address is confirmed.
    if (profile.status !== "invited") {
      return { action: "refuse", reason: "already-active" };
    }
    if (linkedEmployeeId && linkedEmployeeId !== employee.id) {
      return { action: "refuse", reason: "linked-elsewhere" };
    }
    return { action: "resend", delivery: isConfirmed(authUser) ? "sign-in-link" : "invitation" };
  }

  if (!authUser) return { action: "create" };
  if (isConfirmed(authUser)) return { action: "refuse", reason: "confirmed-account" };
  if (profile || linkedEmployeeId) return { action: "refuse", reason: "linked-elsewhere" };
  return { action: "reuse", authUserId: authUser.id };
}

export function invitationRefusalMessage(reason: InvitationRefusalReason): string {
  switch (reason) {
    case "wrong-organization":
      return "Employee not found in your organization.";
    case "inactive-employee":
    case "missing-email":
    case "already-active":
      return "This employee is not eligible for an invitation.";
    default:
      return "Invitation could not be sent. The address may already have an account.";
  }
}

function isConfirmed(user: InvitationAuthUser): boolean {
  return Boolean(user.email_confirmed_at);
}

/**
 * Compensation may remove an Auth user only when this request created it and
 * the organization provisioning transaction has not committed.
 */
export function mayDeleteCreatedAuthUser(state: {
  createdInThisRequest: boolean;
  provisioningCommitted: boolean;
}): boolean {
  return state.createdInThisRequest && !state.provisioningCommitted;
}
