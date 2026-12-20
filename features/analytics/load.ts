import { createClient } from "@/lib/supabase/server";
import { parseAnalyticsSnapshot, type AnalyticsSnapshot } from "./metrics";

export async function loadAnalyticsSnapshot(): Promise<AnalyticsSnapshot | null> {
  const supabase = createClient();
  const { data, error } = await (supabase.rpc as any)("load_analytics_snapshot");
  if (error) {
    console.error("[analytics snapshot]", error.message);
    return null;
  }
  return parseAnalyticsSnapshot(data);
}
