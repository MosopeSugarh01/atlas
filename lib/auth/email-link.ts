/**
 * Links in invitation emails point at /auth/confirm and carry a token hash.
 *
 * Supabase does not support PKCE for invitations, so its default email link
 * returns the session in the URL fragment, which the server never receives.
 * The documented alternative is to put {{ .TokenHash }} in the email template
 * and verify it from the server with verifyOtp.
 */
export const EMAIL_LINK_PATH = "/auth/confirm";

/**
 * invite is the first invitation. email and magiclink are the one-time
 * sign-in link sent when the address is already confirmed. Recovery, signup,
 * and email-change links are not accepted here.
 */
export const EMAIL_LINK_TYPES = ["invite", "email", "magiclink"] as const;

export type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number];

export type EmailLink = {
  tokenHash: string;
  type: EmailLinkType;
};

const TOKEN_HASH_PATTERN = /^[A-Za-z0-9_-]{16,256}$/;

export function isEmailLinkType(value: unknown): value is EmailLinkType {
  return typeof value === "string" && (EMAIL_LINK_TYPES as readonly string[]).includes(value);
}

/**
 * Returns null unless both values are present, single-valued, and well formed.
 * This only rejects values that cannot be a token hash. Supabase Auth decides
 * whether the hash is genuine, unused, and unexpired.
 */
export function parseEmailLink(input: { tokenHash: unknown; type: unknown }): EmailLink | null {
  if (typeof input.tokenHash !== "string" || !TOKEN_HASH_PATTERN.test(input.tokenHash)) return null;
  if (!isEmailLinkType(input.type)) return null;
  return { tokenHash: input.tokenHash, type: input.type };
}
