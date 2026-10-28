import { z } from "zod";

/**
 * Invitation requests identify an existing employee row, never an arbitrary
 * email or organization supplied by a browser.
 */
export const employeeInvitationSchema = z.object({
  employeeId: z.string().uuid(),
});

export type EmployeeInvitationInput = z.infer<typeof employeeInvitationSchema>;

export type InvitationEligibility =
  | { allowed: true }
  | { allowed: false; reason: "already-linked" | "inactive-employee" | "missing-email" };

export function invitationEligibility(employee: {
  user_id: string | null;
  email: string | null;
  employment_status: string;
}): InvitationEligibility {
  if (employee.user_id) return { allowed: false, reason: "already-linked" };
  if (employee.employment_status === "suspended" || employee.employment_status === "offboarded") {
    return { allowed: false, reason: "inactive-employee" };
  }
  if (!employee.email?.trim()) return { allowed: false, reason: "missing-email" };
  return { allowed: true };
}
