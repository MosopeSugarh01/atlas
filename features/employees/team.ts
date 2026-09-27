import { RoleType } from "@/types/database.types";
import { isRoleAllowed } from "@/lib/permissions/rbac";

type EqQuery<T> = {
  eq: (column: string, value: string) => T;
};

export type TeamAccountState = "unlinked" | "linked";
export type TeamListState = "empty" | "reports";

/** My Team is manager-only. HR and organization admins use the employee directory. */
export function canAccessMyTeam(role: RoleType | null | undefined): boolean {
  return isRoleAllowed(role, ["manager"]);
}

export function teamAccountState(managerEmployee: unknown): TeamAccountState {
  return managerEmployee ? "linked" : "unlinked";
}

export function teamListState(reportCount: number): TeamListState {
  return reportCount > 0 ? "reports" : "empty";
}

/**
 * Direct reports of the manager employee record resolved on the server.
 * The manager id is that record's id, never a value supplied by the client.
 */
export function applyDirectReportScope<T extends EqQuery<T>>(
  query: T,
  managerEmployeeId: string,
  organizationId: string
): T {
  return query.eq("organization_id", organizationId).eq("manager_id", managerEmployeeId);
}

export function isDirectReport(
  employee: { organization_id: string; manager_id: string | null },
  managerEmployeeId: string,
  organizationId: string
): boolean {
  return (
    employee.organization_id === organizationId &&
    employee.manager_id === managerEmployeeId
  );
}

export interface DirectReportSource {
  first_name: string;
  last_name: string;
  employee_number: string | null;
  email: string;
  job_title: string | null;
  department_id: string | null;
  employment_type: string;
  employment_status: string;
  start_date: string | null;
}

export interface DirectReportDisplay {
  name: string;
  employeeNumber: string;
  email: string;
  jobTitle: string;
  department: string;
  employmentType: string;
  employmentStatus: string;
  startDate: string;
}

export const DIRECT_REPORT_DISPLAY_FIELDS = [
  "name",
  "employeeNumber",
  "email",
  "jobTitle",
  "department",
  "employmentType",
  "employmentStatus",
  "startDate",
] as const;

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: "Full time",
  part_time: "Part time",
  contract: "Contract",
  intern: "Intern",
};

const EMPLOYMENT_STATUS_LABELS: Record<string, string> = {
  invited: "Invited",
  onboarding: "Onboarding",
  active: "Active",
  suspended: "Suspended",
  offboarded: "Offboarded",
};

function display(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : "—";
}

export function toDirectReportDisplay(
  row: DirectReportSource,
  departmentName: string | null
): DirectReportDisplay {
  return {
    name: `${row.first_name} ${row.last_name}`.trim(),
    employeeNumber: display(row.employee_number),
    email: display(row.email),
    jobTitle: display(row.job_title),
    department: display(departmentName),
    employmentType: EMPLOYMENT_TYPE_LABELS[row.employment_type] || row.employment_type,
    employmentStatus: EMPLOYMENT_STATUS_LABELS[row.employment_status] || row.employment_status,
    startDate: display(row.start_date),
  };
}
