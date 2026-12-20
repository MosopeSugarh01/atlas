import { createClient } from "@/lib/supabase/server";
import type { HrRequest } from "@/types/database.types";
import { isHrRequestOpen } from "./status";

export async function countOpenHrRequests(organizationId: string, requesterId?: string | null) {
  const supabase = createClient();
  let query = (supabase.from("hr_requests") as any)
    .select("id, status")
    .eq("organization_id", organizationId);

  if (requesterId) {
    query = query.eq("requester_id", requesterId);
  }

  const { data } = await query;
  return ((data as Pick<HrRequest, "id" | "status">[] | null) ?? []).filter((row) => isHrRequestOpen(row.status))
    .length;
}

export async function loadOpenHrRequests(organizationId: string, limit = 5) {
  const supabase = createClient();
  const { data } = await (supabase.from("hr_requests") as any)
    .select("*")
    .eq("organization_id", organizationId)
    .in("status", ["pending", "in_review", "processing"])
    .order("created_at", { ascending: true })
    .limit(limit);
  return (data as HrRequest[] | null) ?? [];
}
