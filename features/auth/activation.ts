import { isBlockedEmploymentStatus, readEmploymentAccess } from "@/lib/auth/employment-access";
import { createClient } from "@/lib/supabase/server";

export type ActivationContext =
  | { kind: "invalid" }
  | { kind: "check-failed" }
  | { kind: "employment-blocked" }
  | { kind: "already-active" }
  | { kind: "unavailable" }
  | { kind: "ready"; email: string };

type ProfileRow = {
  id: string;
  organization_id: string | null;
  status: string;
  email: string;
};

type EmployeeRow = {
  organization_id: string;
  employment_status: string;
};

/**
 * Reads the signed-in invitation. The caller never supplies a user id or
 * organization. A profile that is not invited, or an employee row outside
 * that profile's organization, cannot be activated.
 */
export async function loadActivationContext(): Promise<ActivationContext> {
  try {
    const supabase = createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) return { kind: "invalid" };

    const access = await readEmploymentAccess(supabase);
    if (access.checkFailed) return { kind: "check-failed" };
    if (access.blocked) return { kind: "employment-blocked" };

    const { data: profileData, error: profileError } = await supabase
      .from("profiles")
      .select("id,organization_id,status,email")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) return { kind: "check-failed" };
    const profile = profileData as ProfileRow | null;
    if (!profile || profile.id !== user.id) return { kind: "invalid" };
    if (profile.status === "active") return { kind: "already-active" };
    if (profile.status !== "invited" || !profile.organization_id) return { kind: "unavailable" };

    const { data: employeeData, error: employeeError } = await supabase
      .from("employees")
      .select("organization_id,employment_status")
      .eq("user_id", user.id)
      .eq("organization_id", profile.organization_id)
      .maybeSingle();
    if (employeeError) return { kind: "check-failed" };
    const employee = employeeData as EmployeeRow | null;
    if (!employee || employee.organization_id !== profile.organization_id) return { kind: "unavailable" };
    if (isBlockedEmploymentStatus(employee.employment_status)) return { kind: "employment-blocked" };

    return { kind: "ready", email: profile.email };
  } catch (error) {
    console.error("[activation context]", error);
    return { kind: "check-failed" };
  }
}
