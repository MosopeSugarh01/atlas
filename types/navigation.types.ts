import { LucideIcon } from "lucide-react";
import { PermissionKey } from "./permissions.types";
import { RoleType } from "./database.types";

export interface NavItem {
  title: string;
  href: string;
  iconName: string;
  badge?: string;
  requiredPermission?: PermissionKey;
  allowedRoles?: RoleType[];
  subLabel?: Partial<Record<RoleType, string>>;
}

export interface NavGroup {
  heading: string;
  items: NavItem[];
}
