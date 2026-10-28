"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PERMISSIONS } from "@/types/permissions.types";
import { employeeInvitationSchema, invitationEligibility } from "../invitations/invitation-policy";
import type { ActionResult } from "@/types/auth.types";

/**
 * Invite a pre-existing employee to their own organization.
 * Never accepts a browser-supplied organization, email, or role.
 * The service-role client must never be imported into client components.
 */
export async function inviteEmployeeAction(raw: unknown): Promise<ActionResult> {
  const parsed = employeeInvitationSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Invalid employee selection." };

  const session = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const orgId = session.organization?.id;
  if (!orgId) return { success: false, message: "No active organization." };

  // Fail closed if configuration is incomplete. No mock admin credentials.
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return { success: false, message: "Employee invitations are not configured." };
  }

  const supabase = createClient();
  const { data: employee, error } = await supabase.from("employees")
    .select("id,organization_id,user_id,email,employment_status")
    .eq("id", parsed.data.employeeId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (error || !employee) return { success: false, message: "Employee not found in your organization." };
  const eligibility = invitationEligibility(employee);
  if (!eligibility.allowed) return { success: false, message: "This employee is not eligible for an invitation." };

  const admin = createAdminClient();
  // Supabase sends the invite email. This creates an Auth user before the
  // provisioning RPC, so a failed RPC requires manual reconciliation.
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
    employee.email,
    { redirectTo: `${appUrl.replace(/\/$/, "")}/auth/callback?next=%2Factivate-account` }
  );
  if (inviteError || !invited.user) {
    console.error("[inviteEmployeeAction] Supabase invitation failed", inviteError);
    return { success: false, message: "Invitation could not be sent. The address may already have an account." };
  }

  const { error: provisionError } = await (admin as any).rpc("provision_employee_invitation", {
    p_organization_id: orgId,
    p_employee_id: employee.id,
    p_auth_user_id: invited.user.id,
  });
  if (provisionError) {
    console.error("[inviteEmployeeAction] Account needs reconciliation", {
      employeeId: employee.id, authUserId: invited.user.id, error: provisionError,
    });
    return { success: false, message: "The invitation was sent but account setup is incomplete. Contact an administrator before retrying." };
  }

  revalidatePath("/dashboard/employees");
  return { success: true, message: "Employee invitation sent." };
}
