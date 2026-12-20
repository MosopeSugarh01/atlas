import { createClient } from "@/lib/supabase/server";
import { deliverPendingNotificationEmails } from "@/features/notifications/email";

export async function syncDueAnnouncements(): Promise<void> {
  const supabase = createClient();
  const { error } = await (supabase.rpc as any)("publish_due_announcements");
  if (error) {
    console.error("[announcements due]", error.message);
  }
  await deliverPendingNotificationEmails();
}
