"use client";

import { useRouter } from "next/navigation";
import { LogOut, User, Settings, Shield } from "lucide-react";
import { CurrentUserSession } from "@/types/auth.types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { formatFullName, formatInitials, formatRoleLabel } from "@/lib/utils/format";
import { createClient } from "@/lib/supabase/client";

interface UserNavProps {
  session: CurrentUserSession;
}

export function UserNav({ session }: UserNavProps) {
  const router = useRouter();
  const { profile, role, organization } = session;
  const fullName = formatFullName(profile?.first_name, profile?.last_name);
  const initials = formatInitials(profile?.first_name, profile?.last_name);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center space-x-3 rounded-full p-1 text-left transition-colors hover:bg-muted/80 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
          <Avatar className="h-8 w-8 border border-border">
            <AvatarImage src={profile?.avatar_url || ""} alt={fullName} />
            <AvatarFallback className="bg-primary/10 text-primary font-medium text-xs">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="hidden md:flex flex-col text-left">
            <span className="text-sm font-medium leading-none text-foreground">
              {fullName}
            </span>
            <span className="text-[11px] text-muted-foreground mt-0.5">
              {formatRoleLabel(role)}
            </span>
          </div>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end" forceMount>
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-semibold leading-none text-foreground">{fullName}</p>
            <p className="text-xs leading-none text-muted-foreground truncate">
              {session.email}
            </p>
            <div className="pt-1 flex items-center gap-1.5">
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                {formatRoleLabel(role)}
              </Badge>
              {organization && (
                <span className="text-[10px] text-muted-foreground truncate">
                  • {organization.name}
                </span>
              )}
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => router.push("/dashboard/profile")}>
            <User className="mr-2 h-4 w-4 text-muted-foreground" />
            <span>My Profile</span>
          </DropdownMenuItem>
          {role === "organization_admin" && (
            <DropdownMenuItem onClick={() => router.push("/dashboard/settings")}>
              <Settings className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>Org Settings</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleSignOut}
          className="text-destructive focus:text-destructive cursor-pointer"
        >
          <LogOut className="mr-2 h-4 w-4" />
          <span>Sign out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
