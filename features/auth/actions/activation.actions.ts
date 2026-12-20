"use server";

import { redirect } from "next/navigation";
import { loadActivationContext } from "@/features/auth/activation";
import { createClient } from "@/lib/supabase/server";
import { sanitizeErrorMessage } from "@/lib/utils/error";
import { resetPasswordSchema } from "@/lib/validation/auth.schema";
import type { ActionResult } from "@/types/auth.types";

const UNAVAILABLE = "This invitation cannot be activated.";
const INVALID = "This invitation is invalid or has expired. Ask an administrator to send a new one.";
const CHECK_FAILED = "Atlas could not verify whether this account has been activated. Please try again.";
const EMPLOYMENT_BLOCKED =
  "Your account cannot access Atlas while the linked employee record is suspended or offboarded. Contact your organization administrator.";
const PASSWORD_SAVED =
  "Your password was saved, but activation did not finish. Submit the form again.";

export async function activateAccount(raw: unknown): Promise<ActionResult> {
  const context = await loadActivationContext();
  if (context.kind === "already-active") {
    return { success: true, message: "This account is already active." };
  }
  if (context.kind === "employment-blocked") {
    const supabase = createClient();
    await supabase.auth.signOut({ scope: "global" });
    return { success: false, message: EMPLOYMENT_BLOCKED };
  }
  if (context.kind === "check-failed") return { success: false, message: CHECK_FAILED };
  if (context.kind === "invalid") return { success: false, message: INVALID };
  if (context.kind !== "ready") return { success: false, message: UNAVAILABLE };

  const parsed = resetPasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, message: "Password does not meet requirements." };
  }

  try {
    const supabase = createClient();
    const { error: passwordError } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });
    if (passwordError) {
      return { success: false, message: sanitizeErrorMessage(passwordError) };
    }

    const { error: activationError } = await supabase.rpc("activate_invited_profile");
    if (activationError) {
      console.error("[activateAccount] profile status was not updated", {
        code: activationError.code,
      });
      return { success: false, message: PASSWORD_SAVED };
    }

    return { success: true, message: "Your account is active." };
  } catch (error) {
    console.error("[activateAccount]", error);
    return { success: false, message: CHECK_FAILED };
  }
}

export async function signOutFromActivation(): Promise<void> {
  const supabase = createClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login");
}
