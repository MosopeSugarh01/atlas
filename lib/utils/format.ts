export function formatInitials(firstName?: string | null, lastName?: string | null): string {
  const f = firstName?.trim().charAt(0) || "";
  const l = lastName?.trim().charAt(0) || "";
  return (f + l).toUpperCase() || "AT";
}

export function formatFullName(firstName?: string | null, lastName?: string | null): string {
  if (!firstName && !lastName) return "Atlas User";
  return [firstName, lastName].filter(Boolean).join(" ");
}

export function formatRoleLabel(role: string): string {
  switch (role) {
    case "organization_admin":
      return "Organization Admin";
    case "hr_admin":
      return "HR Admin";
    case "manager":
      return "Manager";
    case "employee":
      return "Employee";
    default:
      return role.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
