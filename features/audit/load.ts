import { createClient } from "@/lib/supabase/server";
import type { AuditLog, Profile } from "@/types/database.types";
import { formatFullName } from "@/lib/utils/format";

export async function loadAuditLogs(organizationId: string, limit = 100) {
  const supabase = createClient();
  const { data } = await supabase
    .from("audit_logs")
    .select("*")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  const logs = (data as AuditLog[] | null) ?? [];
  const actorIds = Array.from(new Set(logs.map((log) => log.actor_id).filter(Boolean))) as string[];

  const { data: profiles } = actorIds.length
    ? await supabase.from("profiles").select("id, first_name, last_name, email").in("id", actorIds)
    : { data: [] };
  const actors = new Map(
    ((profiles as Pick<Profile, "id" | "first_name" | "last_name" | "email">[] | null) ?? []).map((profile) => [
      profile.id,
      formatFullName(profile.first_name, profile.last_name) || profile.email,
    ])
  );

  return logs.map((log) => ({
    ...log,
    actorName: log.actor_id ? actors.get(log.actor_id) ?? "Unknown actor" : "System",
  }));
}

export function auditActionLabel(action: string) {
  return action.replace(/\./g, " · ").replace(/_/g, " ");
}
