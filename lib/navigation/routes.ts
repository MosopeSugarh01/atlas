import { NavGroup, NavItem } from "@/types/navigation.types";
import { PERMISSIONS } from "@/types/permissions.types";
import { RoleType } from "@/types/database.types";
import { hasPermission, isRoleAllowed } from "@/lib/permissions/rbac";
import { PermissionKey } from "@/types/permissions.types";

export const NAVIGATION_CONFIG: NavGroup[] = [
  {
    heading: "Core",
    items: [
      {
        title: "Home / Dashboard",
        href: "/dashboard",
        iconName: "LayoutDashboard",
      },
      {
        title: "My Profile",
        href: "/dashboard/profile",
        iconName: "User",
      },
    ],
  },
  {
    heading: "Workforce",
    items: [
      {
        title: "My Team",
        href: "/dashboard/team",
        iconName: "Users2",
        allowedRoles: ["manager"],
      },
      {
        title: "Employees Directory",
        href: "/dashboard/employees",
        iconName: "Users",
        requiredPermission: PERMISSIONS.EMPLOYEES_VIEW,
        allowedRoles: ["hr_admin", "organization_admin"],
      },
      {
        title: "Departments",
        href: "/dashboard/departments",
        iconName: "Building2",
        allowedRoles: ["organization_admin"],
      },
      {
        title: "Onboarding",
        href: "/dashboard/onboarding",
        iconName: "UserCheck",
        requiredPermission: PERMISSIONS.ONBOARDING_VIEW,
        subLabel: {
          employee: "Tasks",
          manager: "Monitor",
          hr_admin: "Manage",
          organization_admin: "Manage",
        },
      },
    ],
  },
  {
    heading: "Operations",
    items: [
      {
        title: "Leave",
        href: "/dashboard/leave",
        iconName: "CalendarDays",
        requiredPermission: PERMISSIONS.LEAVE_VIEW,
        subLabel: {
          employee: "Request",
          manager: "Approve",
          hr_admin: "Manage",
          organization_admin: "Manage",
        },
      },
      {
        title: "HR Requests",
        href: "/dashboard/requests",
        iconName: "LifeBuoy",
        requiredPermission: PERMISSIONS.REQUESTS_VIEW,
        subLabel: {
          employee: "Submit",
          manager: "Submit",
          hr_admin: "Manage Queue",
          organization_admin: "Manage Queue",
        },
      },
      {
        title: "Documents & Knowledge",
        href: "/dashboard/documents",
        iconName: "FileText",
        requiredPermission: PERMISSIONS.DOCUMENTS_VIEW,
        subLabel: {
          employee: "View",
          manager: "View",
          hr_admin: "Manage",
          organization_admin: "Manage",
        },
      },
      {
        title: "Announcements",
        href: "/dashboard/announcements",
        iconName: "Megaphone",
        requiredPermission: PERMISSIONS.ANNOUNCEMENTS_VIEW,
        subLabel: {
          employee: "View",
          manager: "View",
          hr_admin: "Publish",
          organization_admin: "Publish",
        },
      },
    ],
  },
  {
    heading: "Intelligence & Administration",
    items: [
      {
        title: "Analytics",
        href: "/dashboard/analytics",
        iconName: "BarChart3",
        requiredPermission: PERMISSIONS.ANALYTICS_VIEW,
        allowedRoles: ["manager", "hr_admin", "organization_admin"],
      },
      {
        title: "Audit Logs",
        href: "/dashboard/audit",
        iconName: "Shield",
        requiredPermission: PERMISSIONS.ORGANIZATION_MANAGE,
        allowedRoles: ["organization_admin"],
      },
      {
        title: "AI Assistant",
        href: "/dashboard/assistant",
        iconName: "Bot",
        badge: "Ask Atlas",
      },
      {
        title: "Organization Settings",
        href: "/dashboard/settings",
        iconName: "Settings",
        requiredPermission: PERMISSIONS.ORGANIZATION_MANAGE,
        allowedRoles: ["organization_admin"],
      },
    ],
  },
];

/**
 * Filter navigation items based on user role and permissions.
 */
export function getFilteredNavigation(
  role: RoleType,
  userPermissions: PermissionKey[]
): NavGroup[] {
  return NAVIGATION_CONFIG.map((group) => {
    const items = group.items.filter((item) => {
      // Role check if explicit allowedRoles specified
      if (item.allowedRoles && !isRoleAllowed(role, item.allowedRoles)) {
        return false;
      }
      // Permission check if requiredPermission specified
      if (
        item.requiredPermission &&
        !hasPermission(userPermissions, item.requiredPermission)
      ) {
        return false;
      }
      return true;
    });

    return {
      heading: group.heading,
      items,
    };
  }).filter((group) => group.items.length > 0);
}
