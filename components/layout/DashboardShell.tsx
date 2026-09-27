import { CurrentUserSession } from "@/types/auth.types";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";

interface DashboardShellProps {
  session: CurrentUserSession;
  children: React.ReactNode;
}

export function DashboardShell({ session, children }: DashboardShellProps) {
  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar session={session} />
      <div className="flex flex-1 flex-col overflow-x-hidden">
        <Header session={session} />
        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto animate-in fade-in-50">
          {children}
        </main>
      </div>
    </div>
  );
}
