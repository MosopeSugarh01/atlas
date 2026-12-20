import type { KnowledgeAccessLevel, RoleType } from "@/types/database.types";

export const KNOWLEDGE_ACCESS_LEVELS: KnowledgeAccessLevel[] = [
  "organization",
  "department",
  "role",
  "hr",
];

export const KNOWLEDGE_ROLE_OPTIONS: { value: RoleType; label: string }[] = [
  { value: "employee", label: "Employees" },
  { value: "manager", label: "Managers" },
  { value: "hr_admin", label: "HR admins" },
  { value: "organization_admin", label: "Organization admins" },
];

export function knowledgeAccessLabel(
  accessLevel: KnowledgeAccessLevel,
  departmentName?: string | null,
  allowedRoles?: string[] | null
): string {
  if (accessLevel === "department") {
    return departmentName ? `Department · ${departmentName}` : "Department";
  }
  if (accessLevel === "role") {
    const labels = (allowedRoles ?? [])
      .map((role) => KNOWLEDGE_ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role)
      .join(", ");
    return labels ? `Roles · ${labels}` : "Selected roles";
  }
  if (accessLevel === "hr") return "HR only";
  return "Everyone";
}

export function knowledgeDocumentMatchesQuery(
  title: string,
  category: string,
  query: string
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return title.toLowerCase().includes(needle) || category.toLowerCase().includes(needle);
}
