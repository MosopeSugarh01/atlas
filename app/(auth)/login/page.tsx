import { Suspense } from "react";
import Link from "next/link";
import { LoginForm } from "@/features/auth/components/LoginForm";
import { Skeleton } from "@/components/ui/skeleton";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-bold tracking-tight text-foreground">
          Welcome back
        </h1>
        <p className="text-xs text-muted-foreground">
          Enter your email and password to access your organization
        </p>
      </div>

      <Suspense fallback={<Skeleton className="h-48 w-full rounded-md" />}>
        <LoginForm />
      </Suspense>

      <div className="text-center text-xs text-muted-foreground">
        Don&apos;t have an organization workspace?{" "}
        <Link href="/signup" className="text-primary hover:underline font-medium">
          Create Organization
        </Link>
      </div>
    </div>
  );
}
