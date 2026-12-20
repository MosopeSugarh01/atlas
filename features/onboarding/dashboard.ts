import { createClient } from "@/lib/supabase/server";
import type { OnboardingAssignment, OnboardingAssignmentItem } from "@/types/database.types";
import { outstandingOnboardingItems } from "./progress";

export async function loadOwnOnboardingSummary(organizationId: string, userId: string) {
  const supabase = createClient();
  const { data: employee } = await (supabase.from("employees") as any)
    .select("id")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!employee) {
    return { assignment: null as OnboardingAssignment | null, outstanding: 0, nextItem: null as OnboardingAssignmentItem | null };
  }

  const { data: assignment } = await (supabase.from("onboarding_assignments") as any)
    .select("*")
    .eq("organization_id", organizationId)
    .eq("employee_id", employee.id)
    .eq("status", "in_progress")
    .maybeSingle();

  if (!assignment) {
    return { assignment: null, outstanding: 0, nextItem: null };
  }

  const { data: items } = await (supabase.from("onboarding_assignment_items") as any)
    .select("*")
    .eq("assignment_id", assignment.id)
    .order("sort_order", { ascending: true });

  const checklist = (items as OnboardingAssignmentItem[] | null) ?? [];
  const nextItem =
    checklist.find(
      (item) =>
        !(
          (item.item_type === "task" && item.status === "completed") ||
          (item.item_type === "document" && item.status === "approved")
        )
    ) ?? null;

  return {
    assignment: assignment as OnboardingAssignment,
    outstanding: outstandingOnboardingItems(checklist),
    nextItem,
  };
}

export async function countOpenOnboarding(organizationId: string) {
  const supabase = createClient();
  const { count } = await (supabase.from("onboarding_assignments") as any)
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("status", "in_progress");
  return count ?? 0;
}
