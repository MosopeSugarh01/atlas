import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4 sm:p-6 lg:p-8">
      {/* Brand Header */}
      <div className="mb-6 flex flex-col items-center text-center">
        <Link href="/" className="flex items-center space-x-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold tracking-wider shadow-md">
            A
          </div>
          <span className="font-bold text-2xl tracking-tight text-foreground">
            ATLAS
          </span>
        </Link>
        <p className="mt-1 text-xs text-muted-foreground">
          AI-Powered HR & Workforce Management
        </p>
      </div>

      {/* Card Container */}
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 sm:p-8 shadow-sm">
        {children}
      </div>

      {/* Footer info */}
      <div className="mt-6 text-center text-xs text-muted-foreground">
        <p>Phase 0 Technical Foundation • Secure Multi-Tenant Architecture</p>
      </div>
    </div>
  );
}
