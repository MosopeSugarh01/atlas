import type { AnnouncementAudience, AnnouncementPriority, AnnouncementStatus, RoleType } from "@/types/database.types";

export const ANNOUNCEMENT_AUDIENCES: AnnouncementAudience[] = ["organization", "department", "role"];

export const ANNOUNCEMENT_ROLE_OPTIONS: { value: RoleType; label: string }[] = [
  { value: "employee", label: "Employees" },
  { value: "manager", label: "Managers" },
  { value: "hr_admin", label: "HR admins" },
  { value: "organization_admin", label: "Organization admins" },
];

export function announcementAudienceLabel(
  audienceType: AnnouncementAudience,
  departmentName?: string | null,
  allowedRoles?: string[] | null
): string {
  if (audienceType === "department") {
    return departmentName ? `Department · ${departmentName}` : "Department";
  }
  if (audienceType === "role") {
    const labels = (allowedRoles ?? [])
      .map((role) => ANNOUNCEMENT_ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role)
      .join(", ");
    return labels ? `Roles · ${labels}` : "Selected roles";
  }
  return "Company-wide";
}

export function announcementStatusLabel(status: AnnouncementStatus): string {
  if (status === "draft") return "Draft";
  if (status === "scheduled") return "Scheduled";
  if (status === "published") return "Published";
  return "Archived";
}

export function announcementPriorityLabel(priority: AnnouncementPriority): string {
  return priority === "critical" ? "Critical" : "Normal";
}

export function formatAnnouncementWhen(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
