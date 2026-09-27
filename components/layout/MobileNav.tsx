"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X, Sparkles } from "lucide-react";
import { CurrentUserSession } from "@/types/auth.types";
import { getFilteredNavigation } from "@/lib/navigation/routes";
import { SidebarNav } from "@/components/navigation/SidebarNav";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface MobileNavProps {
  session: CurrentUserSession;
}

export function MobileNav({ session }: MobileNavProps) {
  const [isOpen, setIsOpen] = useState(false);
  const navGroups = getFilteredNavigation(session.role, session.permissions);

  return (
    <div className="lg:hidden">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setIsOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex">
          {/* Overlay */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
            onClick={() => setIsOpen(false)}
          />

          {/* Drawer Panel */}
          <div className="relative flex w-full max-w-xs flex-1 flex-col bg-background p-4 shadow-xl">
            <div className="flex items-center justify-between border-b pb-4">
              <Link
                href="/dashboard"
                onClick={() => setIsOpen(false)}
                className="flex items-center space-x-2"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold tracking-wider">
                  A
                </div>
                <span className="font-bold text-lg tracking-tight">ATLAS HR</span>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <div className="my-3 rounded-lg border bg-muted/40 p-3">
              <p className="text-xs font-semibold text-foreground">
                {session.organization?.name || "Atlas Organization"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {session.organization?.slug ? `@${session.organization.slug}` : "Workspace"}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto">
              <SidebarNav
                groups={navGroups}
                role={session.role}
                onItemClick={() => setIsOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
