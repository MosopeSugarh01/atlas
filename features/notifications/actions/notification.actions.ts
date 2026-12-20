"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth/server";
import { ActionResult } from "@/types/auth.types";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";
import { z } from "zod";

const notificationIdSchema = z.object({
  notification_id: z.string().uuid(),
});

const preferencesSchema = z.object({
  in_app: z.boolean(),
  email: z.boolean(),
});

function refreshNotifications() {
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard");
}

export async function markNotificationReadAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requireAuth();
    const parsed = notificationIdSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That notification was not found." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("mark_notification_read", {
      p_notification_id: parsed.data.notification_id,
    });
    if (error) {
      return { success: false, message: sanitizeErrorMessage(error) || "The notification could not be updated." };
    }

    refreshNotifications();
    return { success: true, message: "Notification marked as read." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The notification could not be updated." };
  }
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  try {
    await requireAuth();
    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("mark_all_notifications_read");
    if (error) {
      return { success: false, message: sanitizeErrorMessage(error) || "Notifications could not be updated." };
    }

    refreshNotifications();
    return { success: true, message: "All notifications marked as read." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "Notifications could not be updated." };
  }
}

export async function saveNotificationPreferencesAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requireAuth();
    const parsed = preferencesSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "Those notification preferences were not valid." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("save_notification_preferences", {
      p_in_app: parsed.data.in_app,
      p_email: parsed.data.email,
    });
    if (error) {
      return { success: false, message: sanitizeErrorMessage(error) || "Preferences could not be saved." };
    }

    refreshNotifications();
    return { success: true, message: "Notification preferences saved." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "Preferences could not be saved." };
  }
}
