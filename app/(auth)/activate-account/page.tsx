import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutFromActivation } from "@/features/auth/actions/activation.actions";
import { loadActivationContext } from "@/features/auth/activation";
import { ActivateAccountForm } from "@/features/auth/components/ActivateAccountForm";
import {
  ACTIVATION_CHECK_FAILED_MESSAGE,
  AUTH_CALLBACK_FAILED_MESSAGE,
} from "@/lib/auth/activation-access";
import { EMPLOYMENT_ACCESS_DENIED_MESSAGE } from "@/lib/auth/employment-access";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function ActivateAccountPage() {
  const context = await loadActivationContext();
  if (context.kind === "already-active") redirect("/dashboard");

  const message =
    context.kind === "check-failed"
      ? ACTIVATION_CHECK_FAILED_MESSAGE
      : context.kind === "employment-blocked"
        ? EMPLOYMENT_ACCESS_DENIED_MESSAGE
        : context.kind === "invalid"
          ? AUTH_CALLBACK_FAILED_MESSAGE
          : context.kind === "unavailable"
            ? "This invitation cannot be activated."
            : null;

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-bold tracking-tight text-foreground">Activate your account</h1>
        <p className="text-xs text-muted-foreground">
          Set a password to finish joining your organization.
        </p>
      </div>

      {context.kind === "ready" ? (
        <ActivateAccountForm email={context.email} />
      ) : (
        <div className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground">{message}</p>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">Return to sign in</Link>
          </Button>
        </div>
      )}

      {context.kind === "ready" && (
        <form action={signOutFromActivation} className="text-center">
          <Button type="submit" variant="ghost" className="text-xs">
            Sign out
          </Button>
        </form>
      )}
    </div>
  );
}
