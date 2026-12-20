"use server";

import { redirect } from "next/navigation";
import { parseEmailLink } from "@/lib/auth/email-link";
import { createClient } from "@/lib/supabase/server";

const VERIFIED_DESTINATION = "/activate-account";
const FAILED_DESTINATION = "/login?error=auth-callback";

/**
 * Exchanges the token hash from an invitation email for a session.
 *
 * This runs from a form submission, not from the link itself. Mail scanners
 * open links in incoming email, and a link that verified on open would be
 * used up before the employee saw it.
 *
 * The destination is fixed. Nothing in the request chooses where the user
 * lands: /activate-account shows the password form for an invited profile and
 * sends an already active one to the dashboard.
 */
export async function confirmEmailLink(formData: FormData): Promise<void> {
  const link = parseEmailLink({
    tokenHash: formData.get("token_hash"),
    type: formData.get("type"),
  });

  let verified = false;
  if (link) {
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({
        token_hash: link.tokenHash,
        type: link.type,
      });
      if (error) {
        console.error("[confirmEmailLink] link was not verified", {
          code: error.code ?? error.status ?? null,
        });
      } else {
        verified = true;
      }
    } catch {
      console.error("[confirmEmailLink] verification request failed");
    }
  }

  redirect(verified ? VERIFIED_DESTINATION : FAILED_DESTINATION);
}
