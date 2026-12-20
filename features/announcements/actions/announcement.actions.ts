"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { ActionResult } from "@/types/auth.types";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";
import { deliverPendingNotificationEmails } from "@/features/notifications/email";
import {
  announcementDraftSchema,
  announcementIdSchema,
  publishAnnouncementSchema,
} from "../validations/announcement.schema";

function fieldErrorsFrom(error: { errors: { path: (string | number)[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  error.errors.forEach((err) => {
    if (err.path[0] !== undefined) fieldErrors[err.path[0].toString()] = err.message;
  });
  return fieldErrors;
}

function refreshAnnouncements() {
  revalidatePath("/dashboard/announcements");
  revalidatePath("/dashboard/notifications");
  revalidatePath("/dashboard");
}

function announcementErrorMessage(error: { message?: string } | null, fallback: string) {
  const message = error?.message ?? "";
  if (message.includes("department is required")) return "Choose a department for this announcement.";
  if (message.includes("valid role")) return "Choose at least one role.";
  if (message.includes("title and body")) return "Title and message are required.";
  if (message.includes("not found")) return "That announcement was not found.";
  return sanitizeErrorMessage(error) || fallback;
}

function toIso(value: string | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export async function saveAnnouncementAction(rawData: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission(PERMISSIONS.ANNOUNCEMENTS_CREATE);
    const parsed = announcementDraftSchema.safeParse(rawData);
    if (!parsed.success) {
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors: fieldErrorsFrom(parsed.error),
      };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("save_announcement", {
      p_announcement_id: parsed.data.announcement_id || null,
      p_title: parsed.data.title,
      p_body: parsed.data.body,
      p_audience_type: parsed.data.audience_type,
      p_department_id: parsed.data.audience_type === "department" ? parsed.data.department_id : null,
      p_allowed_roles: parsed.data.audience_type === "role" ? parsed.data.allowed_roles ?? [] : [],
      p_priority: parsed.data.priority,
      p_expires_at: toIso(parsed.data.expires_at),
    });
    if (error || !data) {
      return { success: false, message: announcementErrorMessage(error, "The announcement could not be saved.") };
    }

    refreshAnnouncements();
    return { success: true, data: { id: data as string }, message: "Announcement saved as a draft." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The announcement could not be saved." };
  }
}

export async function publishAnnouncementAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.ANNOUNCEMENTS_CREATE);
    const parsed = publishAnnouncementSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That announcement was not found." };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("publish_announcement", {
      p_announcement_id: parsed.data.announcement_id,
      p_publish_at: toIso(parsed.data.publish_at),
    });
    if (error) {
      return { success: false, message: announcementErrorMessage(error, "The announcement could not be published.") };
    }

    await deliverPendingNotificationEmails();
    refreshAnnouncements();
    return {
      success: true,
      message: data === "scheduled" ? "Announcement scheduled." : "Announcement published.",
    };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The announcement could not be published." };
  }
}

export async function archiveAnnouncementAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.ANNOUNCEMENTS_CREATE);
    const parsed = announcementIdSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That announcement was not found." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("archive_announcement", {
      p_announcement_id: parsed.data.announcement_id,
    });
    if (error) {
      return { success: false, message: announcementErrorMessage(error, "The announcement could not be archived.") };
    }

    refreshAnnouncements();
    return { success: true, message: "Announcement archived." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The announcement could not be archived." };
  }
}
