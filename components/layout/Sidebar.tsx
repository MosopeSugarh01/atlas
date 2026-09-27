import Link from "next/link";
import { Sparkles } from "lucide-react";
import { CurrentUserSession } from "@/types/auth.types";
import { getFilteredNavigation } from "@/lib/navigation/routes";
import { SidebarNav } from "@/components/navigation/SidebarNav";
import { Badge } from "@/components/ui/badge";

interface SidebarProps {
  session: CurrentUserSession;
}

export function Sidebar({ session }: SidebarProps) {
  const navGroups = getFilteredNavigation(session.role, session.permissions);

  return (
    <aside className="hidden lg:flex h-screen w-64 flex-col border-r bg-card/60 backdrop-blur-md">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b px-6">
        <Link href="/dashboard" className="flex items-center space-x-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold tracking-wider shadow-sm">
            A
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-base tracking-tight text-foreground">
                ATLAS
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-primary bg-primary/10 px-1.5 py-0.2 rounded">
                HR
              </span>
            </div>
          </div>
        </Link>
      </div>

      {/* Organization Badge / Indicator */}
      <div className="border-b px-4 py-3 bg-muted/30">
        <div className="flex items-center justify-between">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">
              {session.organization?.name || "Atlas Organization"}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              {session.organization?.slug ? `@${session.organization.slug}` : "Tenant Workspace"}
            </p>
          </div>
          <Badge variant="success" className="text-[9px] px-1.5 py-0 uppercase">
            {session.organization?.status || "Active"}
          </Badge>
        </div>
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-1 py-2">
        <SidebarNav groups={navGroups} role={session.role} />
      </div>

      {/* Footer / Foundation Status */}
      <div className="border-t p-4 bg-muted/20">
        <div className="flex items-center space-x-2 rounded-lg bg-primary/5 p-2.5 text-xs text-muted-foreground border border-primary/10">
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-foreground text-[11px]">Phase 0 Active</p>
            <p className="text-[10px] text-muted-foreground truncate">Technical Foundation</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
