import Link from "next/link";
import { Search, Sparkles } from "lucide-react";
import { CurrentUserSession } from "@/types/auth.types";
import { UserNav } from "@/components/navigation/UserNav";
import { MobileNav } from "@/components/layout/MobileNav";
import { Button } from "@/components/ui/button";

interface HeaderProps {
  session: CurrentUserSession;
}

export function Header({ session }: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 flex h-16 w-full items-center justify-between border-b bg-background/95 px-4 md:px-6 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex items-center space-x-3">
        <MobileNav session={session} />
        <div className="hidden sm:flex items-center space-x-2">
          <Link
            href="/dashboard/assistant"
            className="flex items-center space-x-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs text-primary transition-colors hover:bg-primary/10"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="font-medium">Ask Atlas</span>
            <span className="text-[10px] bg-primary/20 px-1 rounded text-primary font-mono">
              Beta
            </span>
          </Link>
        </div>
      </div>

      <div className="flex items-center space-x-4">
        <UserNav session={session} />
      </div>
    </header>
  );
}
