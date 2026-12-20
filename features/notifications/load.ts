import { createClient } from "@/lib/supabase/server";
import type { Notification, NotificationPreference } from "@/types/database.types";

export async function loadUnreadNotificationCount(profileId: string): Promise<number> {
  const supabase = createClient();
  const { data: preference } = await supabase
    .from("notification_preferences")
    .select("in_app")
    .eq("profile_id", profileId)
    .maybeSingle();

  if ((preference as { in_app: boolean } | null)?.in_app === false) {
    return 0;
  }

  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("recipient_profile_id", profileId)
    .is("read_at", null);

  return count ?? 0;
}

export async function loadNotifications(profileId: string): Promise<Notification[]> {
  const supabase = createClient();
  const { data } = await supabase
    .from("notifications")
    .select("*")
    .eq("recipient_profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(100);
  return (data as Notification[] | null) ?? [];
}

export async function loadNotificationPreferences(
  profileId: string
): Promise<Pick<NotificationPreference, "in_app" | "email">> {
  const supabase = createClient();
  const { data } = await supabase
    .from("notification_preferences")
    .select("in_app, email")
    .eq("profile_id", profileId)
    .maybeSingle();
  const row = data as Pick<NotificationPreference, "in_app" | "email"> | null;
  return { in_app: row?.in_app ?? true, email: row?.email ?? true };
}
