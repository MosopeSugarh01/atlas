import { EMAIL_LINK_PATH } from "@/lib/auth/email-link";
import { decideRequestGate, type RequestGate } from "@/lib/auth/employment-access";

/**
 * Account activation is separate from employment suspension. profiles.status
 * invited cannot use protected Atlas pages. A missing profile is not invited.
 * A failed profile read is unknown and fails closed.
 */
export type ActivationState = "allowed" | "invited" | "unknown";

export const ACTIVATION_CHECK_FAILED_MESSAGE =
  "Atlas could not verify whether this account has been activated. Please try again.";

export const AUTH_CALLBACK_FAILED_MESSAGE =
  "This invitation link is invalid or has expired. Ask an administrator to send a new one.";

export type ActivationDecision = { kind: "next" } | { kind: "activate" } | { kind: "login"; reason: "activation-check" };

export type AppRequestDecision =
  | RequestGate
  | { kind: "activate" }
  | { kind: "login"; reason: "activation-check" };

// /auth/confirm is here so an invited user who still has a session from an
// earlier link can open a fresh one.
const ACTIVATION_PATHS = ["/activate-account", "/auth/callback", EMAIL_LINK_PATH];

export function isActivationPath(pathname: string): boolean {
  return ACTIVATION_PATHS.some((path) => pathname === path);
}

export function decideActivationGate(input: {
  pathname: string;
  activation: ActivationState;
}): ActivationDecision {
  if (input.activation === "unknown") {
    return { kind: "login", reason: "activation-check" };
  }
  if (input.activation === "invited" && !isActivationPath(input.pathname)) {
    return { kind: "activate" };
  }
  return { kind: "next" };
}

/**
 * Employment suspension is decided first. Invited users are sent to activation
 * only after that check allows the session. The gate does not look at role.
 */
export function applyRequestGates(input: {
  hasUser: boolean;
  pathname: string;
  blocked: boolean;
  checkFailed: boolean;
  activation: ActivationState;
}): AppRequestDecision {
  const employment = decideRequestGate({
    hasUser: input.hasUser,
    pathname: input.pathname,
    blocked: input.blocked,
    checkFailed: input.checkFailed,
  });
  if (!input.hasUser || employment.kind === "login") return employment;

  const activation = decideActivationGate({
    pathname: input.pathname,
    activation: input.activation,
  });
  if (activation.kind !== "next") return activation;
  return employment;
}

/**
 * Callback destinations must be same-origin relative paths. Absolute URLs,
 * protocol-relative URLs, and values that do not survive decoding are replaced
 * with the dashboard path.
 */
export function safeCallbackPath(next: string | null | undefined, origin: string): string {
  const fallback = "/dashboard";
  if (!next) return fallback;
  const trimmed = next.trim();
  if (!isRelativeAppPath(trimmed)) return fallback;

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return fallback;
  }
  if (!isRelativeAppPath(decoded)) return fallback;

  try {
    const destination = new URL(decoded, origin);
    if (destination.origin !== origin) return fallback;
    return `${destination.pathname}${destination.search}`;
  } catch {
    return fallback;
  }
}

function isRelativeAppPath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return false;
  if (value.includes("\\") || value.includes("://") || value.includes(":")) return false;
  if (/[\u0000-\u001F\u007F]/.test(value)) return false;
  return true;
}
