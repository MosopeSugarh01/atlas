/**
 * Which invitation control the employee directory offers for one employee.
 * This only decides what to show. inviteEmployeeAction re-checks everything
 * on the server, including the Auth account state the directory cannot see.
 */
export type InvitationControl = "invite" | "resend" | "none";

type InvitationControlEmployee = {
  id: string;
  user_id: string | null;
  email: string | null;
  employment_status: string;
};

/**
 * invitedProfileIds holds the profiles in this organization whose status is
 * still invited. A linked employee whose profile is not in it gets no control:
 * either the account is active, or its status could not be read.
 */
export function invitationControl(
  employee: Omit<InvitationControlEmployee, "id">,
  invitedProfileIds: ReadonlySet<string>
): InvitationControl {
  if (employee.employment_status === "suspended" || employee.employment_status === "offboarded") {
    return "none";
  }
  if (!employee.email?.trim()) return "none";
  if (!employee.user_id) return "invite";
  return invitedProfileIds.has(employee.user_id) ? "resend" : "none";
}

export function invitationControlsByEmployee(
  employees: readonly InvitationControlEmployee[],
  invitedProfileIds: ReadonlySet<string>
): Record<string, InvitationControl> {
  const controls: Record<string, InvitationControl> = {};
  for (const employee of employees) {
    controls[employee.id] = invitationControl(employee, invitedProfileIds);
  }
  return controls;
}
