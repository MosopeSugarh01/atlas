"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PERMISSIONS } from "@/types/permissions.types";
import type { ActionResult } from "@/types/auth.types";
import { employeeInvitationSchema, invitationEligibility } from "../invitations/invitation-policy";
import {
  invitationRefusalMessage,
  mayDeleteCreatedAuthUser,
  planEmployeeInvitation,
  type InvitationAuthUser,
  type InvitationPlan,
  type InvitationProfileLink,
} from "../invitations/invitation-provisioning";

type AdminClient = ReturnType<typeof createAdminClient>;

type InvitationEmployee = {
  id: string;
  organization_id: string;
  user_id: string | null;
  email: string | null;
  employment_status: string;
};

const PROVISION_FAILED =
  "Account setup could not be completed. The invitation was not sent.";
const RECONCILE_REQUIRED =
  "Account setup could not be completed. The invitation was not sent. Retry the invitation; an existing unlinked account will be reused instead of creating another one.";
const EMAIL_FAILED =
  "The account was provisioned, but the invitation email could not be sent. Retry the invitation to resend it without creating another account.";
const SEND_FAILED = "Invitation could not be sent.";
const ACCOUNT_EXISTS =
  "Invitation could not be sent. The address may already have an account.";

/**
 * Invite a pre-existing employee into the caller's organization.
 *
 * Auth admin behavior this relies on (supabase-js 2.45 / GoTrue):
 * - inviteUserByEmail posts to /invite. For a new address it creates the user
 *   and sends the email in the same request, so it cannot be used before
 *   provisioning. For an existing unconfirmed user it only sends the email.
 * - createUser posts to /admin/users, does not send email, and rejects an
 *   address that already exists. email_confirm stays false.
 * - deleteUser hard-deletes unless the second argument is true.
 * - signInWithOtp posts to /otp. With shouldCreateUser false it never creates a
 *   user. For a confirmed user it sends the magic link email.
 * The invite email is sent only after provision_employee_invitation commits.
 * A resend for an employee who opened an earlier link but did not finish
 * activation goes out as a sign-in link, because /invite rejects a confirmed
 * address. Nothing is sent once profiles.status has left invited.
 * Both emails must link to /auth/confirm with the token hash; see
 * supabase/templates. The redirectTo value is not used by those templates.
 * Deletion is allowed only for an Auth user created by this request when that
 * provisioning transaction has not committed. A later email or cache failure
 * never deletes the provisioned account.
 */
export async function inviteEmployeeAction(raw: unknown): Promise<ActionResult> {
  const parsed = employeeInvitationSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Invalid employee selection." };

  const session = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const orgId = session.organization?.id;
  if (!orgId) return { success: false, message: "No active organization." };

  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return { success: false, message: "Employee invitations are not configured." };
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from("employees")
    .select("id,organization_id,user_id,email,employment_status")
    .eq("id", parsed.data.employeeId)
    .eq("organization_id", orgId)
    .maybeSingle();
  const employee = data as InvitationEmployee | null;

  if (error || !employee || employee.organization_id !== orgId) {
    return { success: false, message: "Employee not found in your organization." };
  }

  const eligibility = invitationEligibility(employee);
  if (!eligibility.allowed && eligibility.reason !== "already-linked") {
    return { success: false, message: "This employee is not eligible for an invitation." };
  }
  if (!employee.email || !employee.email.trim()) {
    return { success: false, message: "This employee is not eligible for an invitation." };
  }
  const email = employee.email;

  const admin = createAdminClient();
  const redirectTo = `${appUrl.replace(/\/$/, "")}/auth/callback?next=%2Factivate-account`;
  let createdAuthUserId: string | null = null;
  let provisioningCommitted = false;
  let invitationDelivered = false;

  async function removeUnprovisionedAuthUser(): Promise<ActionResult> {
    if (!createdAuthUserId || !mayDeleteCreatedAuthUser({
      createdInThisRequest: true,
      provisioningCommitted,
    })) {
      return { success: false, message: provisioningCommitted ? EMAIL_FAILED : PROVISION_FAILED };
    }
    const authUserId = createdAuthUserId;
    const { error: deleteError } = await admin.auth.admin.deleteUser(authUserId, false);
    if (deleteError) {
      console.error("[inviteEmployeeAction] reconciliation required", { authUserId });
      return { success: false, message: RECONCILE_REQUIRED };
    }
    return { success: false, message: PROVISION_FAILED };
  }

  try {
    const state = await readInvitationState(admin, email, employee.user_id);
    if (!state.ok) return { success: false, message: state.message };

    const plan = planEmployeeInvitation({
      organizationId: orgId,
      employee,
      authUser: state.authUser,
      profile: state.profile,
      linkedEmployeeId: state.linkedEmployeeId,
    });

    if (plan.action === "resend") {
      const delivered =
        plan.delivery === "sign-in-link"
          ? await deliverSignInLink(admin, email, redirectTo)
          : await deliverInvitation(admin, email, redirectTo);
      if (!delivered) return { success: false, message: EMAIL_FAILED };
      revalidatePath("/dashboard/employees");
      return { success: true, message: "Employee invitation sent." };
    }

    if (plan.action === "refuse") {
      return { success: false, message: invitationRefusalMessage(plan.reason) };
    }

    let authUserId: string;
    if (plan.action === "create") {
      const created = await admin.auth.admin.createUser({
        email,
        email_confirm: false,
      });
      if (created.error || !created.data.user) {
        if (!isDuplicateEmail(created.error)) {
          console.error("[inviteEmployeeAction] Auth user was not created", {
            employeeId: employee.id,
            code: created.error?.code ?? created.error?.status ?? null,
          });
          return { success: false, message: SEND_FAILED };
        }
        const raced = await adoptExistingAccount(admin, orgId, { ...employee, email });
        if (!raced.ok) return { success: false, message: raced.message };
        authUserId = raced.authUserId;
      } else {
        createdAuthUserId = created.data.user.id;
        authUserId = created.data.user.id;
      }
    } else {
      authUserId = plan.authUserId;
    }

    const { error: provisionError } = await admin.rpc("provision_employee_invitation", {
      p_organization_id: orgId,
      p_employee_id: employee.id,
      p_auth_user_id: authUserId,
    });
    if (provisionError) {
      console.error("[inviteEmployeeAction] provisioning failed", {
        employeeId: employee.id,
        authUserId,
        code: provisionError.code,
      });
      if (!mayDeleteCreatedAuthUser({
        createdInThisRequest: createdAuthUserId !== null,
        provisioningCommitted,
      })) {
        return { success: false, message: PROVISION_FAILED };
      }
      return removeUnprovisionedAuthUser();
    }

    provisioningCommitted = true;

    const delivered = await deliverInvitation(admin, email, redirectTo);
    if (!delivered) {
      revalidatePath("/dashboard/employees");
      return { success: false, message: EMAIL_FAILED };
    }

    invitationDelivered = true;
    revalidatePath("/dashboard/employees");
    return { success: true, message: "Employee invitation sent." };
  } catch {
    console.error("[inviteEmployeeAction] invitation failed", {
      employeeId: employee.id,
      createdAuthUser: Boolean(createdAuthUserId),
      provisioningCommitted,
    });
    if (provisioningCommitted) {
      return invitationDelivered
        ? { success: true, message: "Employee invitation sent." }
        : { success: false, message: EMAIL_FAILED };
    }
    if (mayDeleteCreatedAuthUser({
      createdInThisRequest: createdAuthUserId !== null,
      provisioningCommitted,
    })) {
      return removeUnprovisionedAuthUser();
    }
    return { success: false, message: SEND_FAILED };
  }
}

async function deliverInvitation(admin: AdminClient, email: string, redirectTo: string): Promise<boolean> {
  const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (error) {
    console.error("[inviteEmployeeAction] invitation email was not sent", {
      code: error.code ?? error.status ?? null,
    });
    return false;
  }
  return true;
}

async function deliverSignInLink(admin: AdminClient, email: string, redirectTo: string): Promise<boolean> {
  const { error } = await admin.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
  });
  if (error) {
    console.error("[inviteEmployeeAction] sign-in link email was not sent", {
      code: error.code ?? error.status ?? null,
    });
    return false;
  }
  return true;
}

async function adoptExistingAccount(
  admin: AdminClient,
  organizationId: string,
  employee: {
    id: string;
    organization_id: string;
    user_id: string | null;
    email: string;
    employment_status: string;
  }
): Promise<{ ok: true; plan: Extract<InvitationPlan, { action: "reuse" }>; authUserId: string } | { ok: false; message: string }> {
  const state = await readInvitationState(admin, employee.email, employee.user_id);
  if (!state.ok) return state;
  const plan = planEmployeeInvitation({
    organizationId,
    employee,
    authUser: state.authUser,
    profile: state.profile,
    linkedEmployeeId: state.linkedEmployeeId,
  });
  if (plan.action !== "reuse") return { ok: false, message: ACCOUNT_EXISTS };
  return { ok: true, plan, authUserId: plan.authUserId };
}

async function readInvitationState(
  admin: AdminClient,
  email: string,
  employeeUserId: string | null
): Promise<
  | {
      ok: true;
      authUser: InvitationAuthUser | null;
      profile: InvitationProfileLink | null;
      linkedEmployeeId: string | null;
    }
  | { ok: false; message: string }
> {
  const { data, error } = await admin.rpc("lookup_auth_user_by_email", { p_email: email });
  if (error) {
    console.error("[inviteEmployeeAction] auth lookup failed", { code: error.code });
    return { ok: false, message: SEND_FAILED };
  }
  if (data && data.length > 1) return { ok: false, message: ACCOUNT_EXISTS };

  const authUser = data?.[0] ?? null;
  const subjectId = authUser?.id ?? employeeUserId;
  if (!subjectId) {
    return { ok: true, authUser: null, profile: null, linkedEmployeeId: null };
  }

  const [profileResult, linkResult] = await Promise.all([
    admin.from("profiles").select("id,organization_id,status").eq("id", subjectId).maybeSingle(),
    admin.from("employees").select("id").eq("user_id", subjectId).maybeSingle(),
  ]);
  if (profileResult.error || linkResult.error) {
    return { ok: false, message: SEND_FAILED };
  }

  return {
    ok: true,
    authUser,
    profile: profileResult.data,
    linkedEmployeeId: linkResult.data?.id ?? null,
  };
}

function isDuplicateEmail(error: { code?: string; status?: number; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "email_exists") return true;
  return error.status === 422 && /already/i.test(error.message ?? "");
}
