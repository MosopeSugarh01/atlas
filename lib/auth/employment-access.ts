/**
 * Account access for a signed-in user is decided by the employee row linked to
 * that user inside their own organization. profiles.status is a different
 * column and is not consulted.
 *
 * This is the same rule as public.auth_employee_access_blocked(): any linked
 * row in the caller's organization with status suspended or offboarded blocks
 * access, including when the profile role is hr_admin or organization_admin.
 * invited, onboarding, and active do not. No linked row does not block; there
 * is no employment status to enforce.
 */
export const BLOCKED_EMPLOYMENT_STATUSES = ["suspended", "offboarded"] as const;

export type BlockedEmploymentStatus = (typeof BLOCKED_EMPLOYMENT_STATUSES)[number];

export type LinkedEmploymentAccess = "unlinked" | "allowed" | "blocked";

export const EMPLOYMENT_ACCESS_DENIED_MESSAGE =
  "Your account cannot access Atlas while the linked employee record is suspended or offboarded. Contact your organization administrator.";

export const EMPLOYMENT_ACCESS_CHECK_FAILED_MESSAGE =
  "Atlas could not verify whether this account is allowed to sign in. Please try again.";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/employees",
  "/departments",
  "/onboarding",
  "/leave",
  "/requests",
  "/documents",
  "/announcements",
  "/analytics",
  "/assistant",
  "/settings",
];

const AUTH_PREFIXES = ["/login", "/signup", "/forgot-password", "/reset-password"];

export function isBlockedEmploymentStatus(
  status: string | null | undefined
): status is BlockedEmploymentStatus {
  return status === "suspended" || status === "offboarded";
}

/**
 * statuses are the employment_status values of every employee row linked to
 * the user inside the user's own organization. An empty list means unlinked.
 */
export function linkedEmploymentAccess(statuses: readonly string[]): LinkedEmploymentAccess {
  if (statuses.length === 0) return "unlinked";
  if (statuses.some((status) => isBlockedEmploymentStatus(status))) return "blocked";
  return "allowed";
}

export function employmentAccessAllowsUse(statuses: readonly string[]): boolean {
  return linkedEmploymentAccess(statuses) !== "blocked";
}

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function isAuthPath(pathname: string): boolean {
  return AUTH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export type EmploymentAccessCheck = {
  blocked: boolean;
  checkFailed: boolean;
};

export type RequestGate =
  | { kind: "next" }
  | { kind: "login"; reason?: "employment-access" | "employment-access-check" }
  | { kind: "dashboard" };

/**
 * Decides the navigation outcome for one request. A blocked or unverifiable
 * user is signed out by the caller; this function only chooses the response.
 * Protected paths go to login. Auth pages stay put so a blocked user is not
 * bounced back into the dashboard. Public pages stay put as well.
 */
export function decideRequestGate(input: {
  hasUser: boolean;
  pathname: string;
  blocked: boolean;
  checkFailed: boolean;
}): RequestGate {
  if (input.hasUser && (input.blocked || input.checkFailed)) {
    if (isProtectedPath(input.pathname) || isAuthPath(input.pathname)) {
      return {
        kind: "login",
        reason: input.checkFailed ? "employment-access-check" : "employment-access",
      };
    }
    return { kind: "next" };
  }

  if (!input.hasUser && isProtectedPath(input.pathname)) {
    return { kind: "login" };
  }

  if (input.hasUser && isAuthPath(input.pathname)) {
    return { kind: "dashboard" };
  }

  return { kind: "next" };
}

export function loginErrorMessage(reason: string | null | undefined): string | null {
  if (reason === "employment-access") return EMPLOYMENT_ACCESS_DENIED_MESSAGE;
  if (reason === "employment-access-check") return EMPLOYMENT_ACCESS_CHECK_FAILED_MESSAGE;
  return null;
}

type EmploymentAccessRpc = {
  rpc: (
    fn: "auth_employee_access_blocked"
  ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
};

/**
 * Reads the database helper. The helper is SECURITY DEFINER, so a user who is
 * already blocked can still be evaluated after RLS hides their employee row.
 * Anything other than an explicit boolean fails closed.
 */
export async function readEmploymentAccess(
  supabase: EmploymentAccessRpc
): Promise<EmploymentAccessCheck> {
  try {
    const { data, error } = await supabase.rpc("auth_employee_access_blocked");
    if (error || typeof data !== "boolean") {
      if (error) console.error("[employment access check]", error.message);
      return { blocked: false, checkFailed: true };
    }
    return { blocked: data, checkFailed: false };
  } catch (error) {
    console.error("[employment access check]", error);
    return { blocked: false, checkFailed: true };
  }
}
