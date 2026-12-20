import Link from "next/link";
import { redirect } from "next/navigation";
import { decideHomeSession, readEmploymentAccess } from "@/lib/auth/employment-access";
import { getCurrentUser } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { ArrowRight, ShieldCheck, Zap, Users, Sparkles } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getCurrentUser();
  const access = session
    ? await readEmploymentAccess(createClient())
    : { blocked: false, checkFailed: false };
  const decision = decideHomeSession({
    hasSession: Boolean(session),
    hasProfile: Boolean(session?.profile),
    blocked: access.blocked,
    checkFailed: access.checkFailed,
    activation: session?.profile?.status === "invited" ? "invited" : "allowed",
  });
  if (decision.kind === "login") {
    redirect(`/login?error=${decision.reason}`);
  }
  if (decision.kind === "activate") {
    redirect("/activate-account");
  }
  if (decision.kind === "dashboard") {
    redirect("/dashboard");
  }

  return (
    <div className="flex min-h-screen flex-col bg-background selection:bg-primary/20">
      {/* Navigation */}
      <header className="flex h-16 w-full items-center justify-between border-b px-6 lg:px-12">
        <div className="flex items-center space-x-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold tracking-wider shadow-sm">
            A
          </div>
          <span className="font-bold text-lg tracking-tight">ATLAS HR</span>
        </div>

        <div className="flex items-center space-x-3">
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Sign In</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/signup">Create Organization</Link>
          </Button>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 flex flex-col items-center justify-center text-center px-4 py-16 sm:py-24 max-w-4xl mx-auto">
        <div className="inline-flex items-center space-x-2 rounded-full border border-primary/20 bg-primary/5 px-3.5 py-1 text-xs font-medium text-primary mb-8 shadow-sm">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Phase 0 Technical Foundation Active</span>
        </div>

        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-[1.15]">
          AI-Powered HR & Self-Service for{" "}
          <span className="bg-gradient-to-r from-primary to-blue-600 bg-clip-text text-transparent">
            Modern Organizations
          </span>
        </h1>

        <p className="mt-6 text-base sm:text-lg text-muted-foreground max-w-2xl leading-relaxed">
          Atlas connects the entire employee lifecycle—from onboarding and leave management
          to HR service queues and permission-aware AI assistance.
        </p>

        <div className="mt-8 flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
          <Button asChild size="lg" className="w-full sm:w-auto font-medium">
            <Link href="/signup">
              Get Started with Atlas
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
            <Link href="/login">Sign In to Existing Workspace</Link>
          </Button>
        </div>

        {/* Feature Highlights */}
        <div className="mt-16 grid grid-cols-1 sm:grid-cols-3 gap-6 text-left w-full">
          <div className="rounded-xl border bg-card/60 p-5 shadow-sm">
            <div className="rounded-lg bg-primary/10 w-8 h-8 flex items-center justify-center text-primary mb-3">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <h3 className="font-semibold text-sm text-foreground">Multi-Tenant Isolation</h3>
            <p className="mt-1 text-xs text-muted-foreground leading-normal">
              Strict PostgreSQL Row-Level Security ensures tenant boundaries are enforced at the database level.
            </p>
          </div>

          <div className="rounded-xl border bg-card/60 p-5 shadow-sm">
            <div className="rounded-lg bg-primary/10 w-8 h-8 flex items-center justify-center text-primary mb-3">
              <Users className="h-4 w-4" />
            </div>
            <h3 className="font-semibold text-sm text-foreground">Four Core Roles</h3>
            <p className="mt-1 text-xs text-muted-foreground leading-normal">
              Fine-grained server-side RBAC customized for Admins, HR Managers, Team Leads, and Employees.
            </p>
          </div>

          <div className="rounded-xl border bg-card/60 p-5 shadow-sm">
            <div className="rounded-lg bg-primary/10 w-8 h-8 flex items-center justify-center text-primary mb-3">
              <Zap className="h-4 w-4" />
            </div>
            <h3 className="font-semibold text-sm text-foreground">Modular Monolith</h3>
            <p className="mt-1 text-xs text-muted-foreground leading-normal">
              Clean architecture ready to power future Onboarding, Leave, Documents, and AI assistant modules.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        <p>© {new Date().getFullYear()} Atlas HR Platform. Phase 0 Technical Foundation.</p>
      </footer>
    </div>
  );
}
