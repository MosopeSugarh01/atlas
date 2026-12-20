"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { ActionResult } from "@/types/auth.types";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";
import { deliverPendingNotificationEmails } from "@/features/notifications/email";
import {
  holidayIdSchema,
  leaveRequestIdSchema,
  leaveTypeIdSchema,
  reviewLeaveRequestSchema,
  saveLeaveHolidaySchema,
  saveLeaveTypeSchema,
  submitLeaveRequestSchema,
} from "../validations/leave.schema";

function fieldErrorsFrom(error: { errors: { path: (string | number)[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  error.errors.forEach((err) => {
    if (err.path[0] !== undefined) fieldErrors[err.path[0].toString()] = err.message;
  });
  return fieldErrors;
}

function refreshLeave() {
  revalidatePath("/dashboard/leave");
  revalidatePath("/dashboard");
}

function leaveErrorMessage(error: { message?: string } | null, fallback: string) {
  const message = error?.message ?? "";
  if (message.includes("exceeds the remaining balance")) {
    return "This request is longer than the remaining balance.";
  }
  if (message.includes("overlap")) {
    return "These dates overlap another pending or approved request.";
  }
  if (message.includes("working day")) {
    return "Choose dates that include at least one working day.";
  }
  if (message.includes("same year")) {
    return "Leave must start and end in the same year.";
  }
  if (message.includes("comment is required")) {
    return "Add a comment to reject this request.";
  }
  if (message.includes("already has that decision")) {
    return "This request already has that decision.";
  }
  return sanitizeErrorMessage(error) || fallback;
}

export async function ensureLeaveBalances(): Promise<void> {
  try {
    const session = await requirePermission(PERMISSIONS.LEAVE_VIEW);
    if (!session.organization?.id) return;
    const supabase = createClient();
    await (supabase.rpc as any)("ensure_leave_balances");
  } catch (error) {
    rethrowIfRedirect(error);
  }
}

export async function saveLeaveTypeAction(rawData: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission(PERMISSIONS.LEAVE_MANAGE);
    const parsed = saveLeaveTypeSchema.safeParse(rawData);
    if (!parsed.success) {
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors: fieldErrorsFrom(parsed.error),
      };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("save_leave_type", {
      p_leave_type_id: parsed.data.leave_type_id ?? null,
      p_name: parsed.data.name,
      p_annual_days: parsed.data.annual_days,
      p_carries_over: parsed.data.carries_over,
      p_max_carry_over: parsed.data.carries_over ? parsed.data.max_carry_over : 0,
      p_requires_approval: parsed.data.requires_approval,
    });

    if (error || !data) {
      return { success: false, message: leaveErrorMessage(error, "The leave type could not be saved.") };
    }

    refreshLeave();
    return { success: true, data: { id: data as string }, message: "Leave type saved." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The leave type could not be saved." };
  }
}

export async function archiveLeaveTypeAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.LEAVE_MANAGE);
    const parsed = leaveTypeIdSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That leave type was not found." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("archive_leave_type", {
      p_leave_type_id: parsed.data.leave_type_id,
    });
    if (error) {
      return { success: false, message: leaveErrorMessage(error, "The leave type could not be archived.") };
    }

    refreshLeave();
    return { success: true, message: "Leave type archived." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The leave type could not be archived." };
  }
}

export async function saveLeaveHolidayAction(rawData: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission(PERMISSIONS.LEAVE_MANAGE);
    const parsed = saveLeaveHolidaySchema.safeParse(rawData);
    if (!parsed.success) {
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors: fieldErrorsFrom(parsed.error),
      };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("save_leave_holiday", {
      p_holiday_id: parsed.data.holiday_id ?? null,
      p_holiday_date: parsed.data.holiday_date,
      p_name: parsed.data.name,
    });
    if (error || !data) {
      return { success: false, message: leaveErrorMessage(error, "The holiday could not be saved.") };
    }

    refreshLeave();
    return { success: true, data: { id: data as string }, message: "Holiday saved." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The holiday could not be saved." };
  }
}

export async function deleteLeaveHolidayAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.LEAVE_MANAGE);
    const parsed = holidayIdSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That holiday was not found." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("delete_leave_holiday", {
      p_holiday_id: parsed.data.holiday_id,
    });
    if (error) {
      return { success: false, message: leaveErrorMessage(error, "The holiday could not be removed.") };
    }

    refreshLeave();
    return { success: true, message: "Holiday removed." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The holiday could not be removed." };
  }
}

export async function submitLeaveRequestAction(rawData: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission(PERMISSIONS.LEAVE_CREATE);
    const parsed = submitLeaveRequestSchema.safeParse(rawData);
    if (!parsed.success) {
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors: fieldErrorsFrom(parsed.error),
      };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("submit_leave_request", {
      p_leave_type_id: parsed.data.leave_type_id,
      p_start_date: parsed.data.start_date,
      p_end_date: parsed.data.end_date,
      p_reason: parsed.data.reason || null,
    });
    if (error || !data) {
      return { success: false, message: leaveErrorMessage(error, "The leave request could not be submitted.") };
    }

    await deliverPendingNotificationEmails();
    refreshLeave();
    return { success: true, data: { id: data as string }, message: "Leave request submitted." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The leave request could not be submitted." };
  }
}

export async function cancelLeaveRequestAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.LEAVE_CREATE);
    const parsed = leaveRequestIdSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That leave request was not found." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("cancel_leave_request", {
      p_request_id: parsed.data.request_id,
    });
    if (error) {
      return { success: false, message: leaveErrorMessage(error, "The leave request could not be cancelled.") };
    }

    await deliverPendingNotificationEmails();
    refreshLeave();
    return { success: true, message: "Leave request cancelled." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The leave request could not be cancelled." };
  }
}

export async function reviewLeaveRequestAction(rawData: unknown): Promise<ActionResult> {
  try {
    const session = await requirePermission(PERMISSIONS.LEAVE_VIEW);
    const parsed = reviewLeaveRequestSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That leave request was not found." };
    }

    const canReview =
      session.permissions.includes(PERMISSIONS.LEAVE_APPROVE) ||
      session.permissions.includes(PERMISSIONS.LEAVE_MANAGE);
    if (!canReview) {
      return { success: false, message: "You cannot review leave requests." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("review_leave_request", {
      p_request_id: parsed.data.request_id,
      p_decision: parsed.data.decision,
      p_comment: parsed.data.comment || null,
    });
    if (error) {
      return { success: false, message: leaveErrorMessage(error, "The leave decision could not be saved.") };
    }

    await deliverPendingNotificationEmails();
    refreshLeave();
    return {
      success: true,
      message: parsed.data.decision === "approved" ? "Leave request approved." : "Leave request rejected.",
    };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The leave decision could not be saved." };
  }
}
