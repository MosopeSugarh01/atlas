import { createClient } from "@/lib/supabase/server";
import type { LeaveBalance, LeaveRequest, LeaveType } from "@/types/database.types";
import { remainingLeaveDays } from "./duration";

export async function loadOwnLeaveSummary(organizationId: string, userId: string) {
  const supabase = createClient();
  const { data: employee } = await (supabase.from("employees") as any)
    .select("id")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!employee) {
    return { remaining: 0, pending: 0, typeName: "Leave" };
  }

  const year = new Date().getFullYear();
  const { data: types } = await (supabase.from("leave_types") as any)
    .select("*")
    .eq("organization_id", organizationId)
    .eq("status", "active")
    .order("name", { ascending: true });
  const leaveTypes = (types as LeaveType[] | null) ?? [];
  const primary = leaveTypes[0] ?? null;

  const { data: balances } = await (supabase.from("leave_balances") as any)
    .select("*")
    .eq("organization_id", organizationId)
    .eq("employee_id", employee.id)
    .eq("year", year);
  const rows = (balances as LeaveBalance[] | null) ?? [];
  const balance = primary ? rows.find((row) => row.leave_type_id === primary.id) : rows[0];

  const { count } = await (supabase.from("leave_requests") as any)
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("employee_id", employee.id)
    .eq("status", "pending");

  return {
    remaining: balance ? remainingLeaveDays(balance) : 0,
    pending: count ?? 0,
    typeName: primary?.name ?? "Leave",
  };
}

export async function loadPendingLeaveApprovals(organizationId: string, managerEmployeeId?: string | null) {
  const supabase = createClient();
  let query = (supabase.from("leave_requests") as any)
    .select("*")
    .eq("organization_id", organizationId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(5);

  if (managerEmployeeId) {
    query = query.eq("approver_id", managerEmployeeId);
  }

  const { data } = await query;
  return (data as LeaveRequest[] | null) ?? [];
}

export async function countEmployeesOnLeave(organizationId: string) {
  const supabase = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await (supabase.from("leave_requests") as any)
    .select("employee_id")
    .eq("organization_id", organizationId)
    .eq("status", "approved")
    .lte("start_date", today)
    .gte("end_date", today);

  return new Set(((data as { employee_id: string }[] | null) ?? []).map((row) => row.employee_id)).size;
}
