import { createClient } from "@/lib/supabase/server";
import type { Announcement } from "@/types/database.types";
import { syncDueAnnouncements } from "./sync";

export async function loadDashboardAnnouncements(limit = 5): Promise<Announcement[]> {
  await syncDueAnnouncements();
  const supabase = createClient();
  const { data } = await supabase
    .from("announcements")
    .select("*")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(limit);
  return (data as Announcement[] | null) ?? [];
}
