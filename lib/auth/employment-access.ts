/**
 * Account access for a signed-in user is decided by the employee row linked to
 * that user inside their own organization. profiles.status is a different
 * column and is not consulted here. Invitation activation is enforced separately.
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
 * Every path, including /, goes to login so the public home page cannot keep
 * a blocked session. Callers that have no user leave public and auth pages
 * alone and still send protected pages to login.
 */
export function decideRequestGate(input: {
  hasUser: boolean;
  pathname: string;
  blocked: boolean;
  checkFailed: boolean;
}): RequestGate {
  if (input.hasUser && (input.blocked || input.checkFailed)) {
    return {
      kind: "login",
      reason: input.checkFailed ? "employment-access-check" : "employment-access",
    };
  }

  if (!input.hasUser && isProtectedPath(input.pathname)) {
    return { kind: "login" };
  }

  if (input.hasUser && isAuthPath(input.pathname)) {
    return { kind: "dashboard" };
  }

  return { kind: "next" };
}

export type HomeSessionDecision =
  | { kind: "marketing" }
  | { kind: "dashboard" }
  | { kind: "activate" }
  | { kind: "login"; reason: "employment-access" | "employment-access-check" | "activation-check" };

/**
 * Home page outcome after middleware. A blocked session goes to the same login
 * notice as every other page. An authenticated visitor with no profile and no
 * block still sees the public page, which is the incomplete-signup case.
 */
export function decideHomeSession(input: {
  hasSession: boolean;
  hasProfile: boolean;
  blocked: boolean;
  checkFailed: boolean;
  activation?: "allowed" | "invited" | "unknown";
}): HomeSessionDecision {
  const activation = input.activation ?? "allowed";
  if (input.hasSession && (input.blocked || input.checkFailed)) {
    return {
      kind: "login",
      reason: input.checkFailed ? "employment-access-check" : "employment-access",
    };
  }
  if (input.hasSession && activation === "unknown") {
    return { kind: "login", reason: "activation-check" };
  }
  if (input.hasSession && activation === "invited") return { kind: "activate" };
  if (input.hasSession && input.hasProfile) return { kind: "dashboard" };
  return { kind: "marketing" };
}

export function loginErrorMessage(reason: string | null | undefined): string | null {
  if (reason === "employment-access") return EMPLOYMENT_ACCESS_DENIED_MESSAGE;
  if (reason === "employment-access-check") return EMPLOYMENT_ACCESS_CHECK_FAILED_MESSAGE;
  if (reason === "activation-check") {
    return "Atlas could not verify whether this account has been activated. Please try again.";
  }
  if (reason === "auth-callback") {
    return "This invitation link is invalid or has expired. Ask an administrator to send a new one.";
  }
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
