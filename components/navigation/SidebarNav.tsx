"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  User,
  Users,
  Users2,
  Building2,
  UserCheck,
  CalendarDays,
  LifeBuoy,
  FileText,
  Megaphone,
  BarChart3,
  Bot,
  Settings,
  Shield,
  LucideIcon,
} from "lucide-react";
import { NavGroup, NavItem } from "@/types/navigation.types";
import { RoleType } from "@/types/database.types";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

const ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard,
  User,
  Users,
  Users2,
  Building2,
  UserCheck,
  CalendarDays,
  LifeBuoy,
  FileText,
  Megaphone,
  BarChart3,
  Bot,
  Settings,
  Shield,
};

interface SidebarNavProps {
  groups: NavGroup[];
  role: RoleType;
  onItemClick?: () => void;
}

export function SidebarNav({ groups, role, onItemClick }: SidebarNavProps) {
  const pathname = usePathname();

  return (
    <div className="space-y-6 py-2">
      {groups.map((group, groupIdx) => (
        <div key={groupIdx} className="px-3">
          <h4 className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
            {group.heading}
          </h4>
          <div className="space-y-1">
            {group.items.map((item) => {
              const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
              const isActive =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const subLabel = item.subLabel?.[role];

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onItemClick}
                  className={cn(
                    "group flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  <div className="flex items-center space-x-3">
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        isActive
                          ? "text-primary-foreground"
                          : "text-muted-foreground group-hover:text-foreground"
                      )}
                    />
                    <span className="truncate">{item.title}</span>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    {subLabel && (
                      <span
                        className={cn(
                          "text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded tracking-wide",
                          isActive
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {subLabel}
                      </span>
                    )}
                    {item.badge && (
                      <Badge
                        variant={isActive ? "secondary" : "default"}
                        className="text-[10px] px-1.5 py-0"
                      >
                        {item.badge}
                      </Badge>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
