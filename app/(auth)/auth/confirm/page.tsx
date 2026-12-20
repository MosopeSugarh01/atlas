import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { confirmEmailLink } from "@/features/auth/actions/email-link.actions";
import { parseEmailLink } from "@/lib/auth/email-link";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open your invitation",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Landing page for the link in an invitation email. Opening it does not use
 * the link. The token is verified only when the form is submitted.
 */
export default function ConfirmEmailLinkPage({ searchParams }: { searchParams: SearchParams }) {
  const link = parseEmailLink({
    tokenHash: searchParams.token_hash,
    type: searchParams.type,
  });
  if (!link) redirect("/login?error=auth-callback");

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-bold tracking-tight text-foreground">Open your invitation</h1>
        <p className="text-xs text-muted-foreground">
          Continue to set a password and activate your Atlas account. This link works once.
        </p>
      </div>

      <form action={confirmEmailLink}>
        <input type="hidden" name="token_hash" value={link.tokenHash} />
        <input type="hidden" name="type" value={link.type} />
        <Button type="submit" className="w-full">
          Continue
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
