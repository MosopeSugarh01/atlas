"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAuth, requirePermission } from "@/lib/auth/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { ActionResult } from "@/types/auth.types";
import { hasPermission } from "@/lib/permissions/rbac";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";
import { deliverPendingNotificationEmails } from "@/features/notifications/email";
import {
  HR_REQUEST_ATTACHMENT_BUCKET,
  hrRequestAttachmentPath,
  validateHrRequestAttachment,
} from "../attachments";
import {
  assignHrRequestSchema,
  categoryIdSchema,
  hrRequestIdSchema,
  saveHrRequestCategorySchema,
  submitHrRequestSchema,
  updateHrRequestStatusSchema,
} from "../validations/request.schema";

function fieldErrorsFrom(error: { errors: { path: (string | number)[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  error.errors.forEach((err) => {
    if (err.path[0] !== undefined) fieldErrors[err.path[0].toString()] = err.message;
  });
  return fieldErrors;
}

function refreshRequests() {
  revalidatePath("/dashboard/requests");
  revalidatePath("/dashboard");
}

function requestErrorMessage(error: { message?: string } | null, fallback: string) {
  const message = error?.message ?? "";
  if (message.includes("resolution notes")) {
    return "Add resolution notes to close this request.";
  }
  if (message.includes("status change is not allowed")) {
    return "That status change is not allowed from the current status.";
  }
  if (message.includes("HR team members")) {
    return "Assign this ticket to an HR team member.";
  }
  return sanitizeErrorMessage(error) || fallback;
}

export async function ensureHrRequestCategories(): Promise<void> {
  try {
    await requirePermission(PERMISSIONS.REQUESTS_VIEW);
    const supabase = createClient();
    await (supabase.rpc as any)("ensure_hr_request_categories");
  } catch (error) {
    rethrowIfRedirect(error);
  }
}

export async function submitHrRequestAction(rawData: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission(PERMISSIONS.REQUESTS_CREATE);
    const parsed = submitHrRequestSchema.safeParse(rawData);
    if (!parsed.success) {
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors: fieldErrorsFrom(parsed.error),
      };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("submit_hr_request", {
      p_category_id: parsed.data.category_id,
      p_subject: parsed.data.subject,
      p_description: parsed.data.description,
    });
    if (error || !data) {
      return { success: false, message: requestErrorMessage(error, "The HR request could not be submitted.") };
    }

    await deliverPendingNotificationEmails();
    refreshRequests();
    return { success: true, data: { id: data as string }, message: "HR request submitted." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The HR request could not be submitted." };
  }
}

export async function uploadHrRequestAttachmentAction(formData: FormData): Promise<ActionResult> {
  try {
    const session = await requirePermission(PERMISSIONS.REQUESTS_CREATE);
    if (!session.organization?.id) {
      return { success: false, message: "No active organization found." };
    }

    const parsed = hrRequestIdSchema.safeParse({ request_id: String(formData.get("request_id") ?? "") });
    const file = formData.get("file");
    if (!parsed.success || !(file instanceof File)) {
      return { success: false, message: "Choose a file to attach." };
    }

    const validation = validateHrRequestAttachment({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!validation.ok) {
      return { success: false, message: validation.message };
    }

    const supabase = createClient();
    const { data: request, error: requestError } = await (supabase.from("hr_requests") as any)
      .select("id, requester_id, organization_id, status")
      .eq("id", parsed.data.request_id)
      .eq("organization_id", session.organization.id)
      .maybeSingle();
    if (requestError || !request) {
      return { success: false, message: "That HR request was not found." };
    }

    const path = hrRequestAttachmentPath({
      organizationId: session.organization.id,
      employeeId: request.requester_id as string,
      requestId: request.id as string,
      fileName: file.name,
      nonce: crypto.randomUUID(),
    });

    const { error: uploadError } = await supabase.storage
      .from(HR_REQUEST_ATTACHMENT_BUCKET)
      .upload(path, file, { contentType: validation.contentType, upsert: false });
    if (uploadError) {
      return { success: false, message: "The attachment could not be uploaded." };
    }

    const { error: attachError } = await (supabase.rpc as any)("add_hr_request_attachment", {
      p_request_id: request.id,
      p_storage_path: path,
      p_file_name: file.name,
      p_file_size: file.size,
      p_content_type: validation.contentType,
    });
    if (attachError) {
      return { success: false, message: requestErrorMessage(attachError, "The attachment could not be saved.") };
    }

    refreshRequests();
    return { success: true, message: "Attachment uploaded." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The attachment could not be uploaded." };
  }
}

export async function hrRequestAttachmentUrlAction(rawData: unknown): Promise<ActionResult<{ url: string }>> {
  try {
    const session = await requireAuth();
    if (!hasPermission(session.permissions, PERMISSIONS.REQUESTS_VIEW) || !session.organization?.id) {
      return { success: false, message: "You cannot open this attachment." };
    }

    const attachmentId = typeof rawData === "string" ? rawData : (rawData as { attachment_id?: string })?.attachment_id;
    if (!attachmentId) {
      return { success: false, message: "That attachment was not found." };
    }

    const supabase = createClient();
    const { data: attachment } = await (supabase.from("hr_request_attachments") as any)
      .select("storage_path")
      .eq("id", attachmentId)
      .eq("organization_id", session.organization.id)
      .maybeSingle();
    if (!attachment?.storage_path) {
      return { success: false, message: "That attachment was not found." };
    }

    const { data, error } = await supabase.storage
      .from(HR_REQUEST_ATTACHMENT_BUCKET)
      .createSignedUrl(attachment.storage_path as string, 60);
    if (error || !data?.signedUrl) {
      return { success: false, message: "The attachment could not be opened." };
    }

    return { success: true, data: { url: data.signedUrl } };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The attachment could not be opened." };
  }
}

export async function saveHrRequestCategoryAction(rawData: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission(PERMISSIONS.REQUESTS_MANAGE);
    const parsed = saveHrRequestCategorySchema.safeParse(rawData);
    if (!parsed.success) {
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors: fieldErrorsFrom(parsed.error),
      };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("save_hr_request_category", {
      p_category_id: parsed.data.category_id ?? null,
      p_name: parsed.data.name,
    });
    if (error || !data) {
      return { success: false, message: requestErrorMessage(error, "The category could not be saved.") };
    }

    refreshRequests();
    return { success: true, data: { id: data as string }, message: "Category saved." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The category could not be saved." };
  }
}

export async function archiveHrRequestCategoryAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.REQUESTS_MANAGE);
    const parsed = categoryIdSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That category was not found." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("archive_hr_request_category", {
      p_category_id: parsed.data.category_id,
    });
    if (error) {
      return { success: false, message: requestErrorMessage(error, "The category could not be archived.") };
    }

    refreshRequests();
    return { success: true, message: "Category archived." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The category could not be archived." };
  }
}

export async function assignHrRequestAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.REQUESTS_MANAGE);
    const parsed = assignHrRequestSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "Choose an HR team member." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("assign_hr_request", {
      p_request_id: parsed.data.request_id,
      p_assignee_id: parsed.data.assignee_id,
    });
    if (error) {
      return { success: false, message: requestErrorMessage(error, "The request could not be assigned.") };
    }

    await deliverPendingNotificationEmails();
    refreshRequests();
    return { success: true, message: "Request assigned." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The request could not be assigned." };
  }
}

export async function updateHrRequestStatusAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.REQUESTS_MANAGE);
    const parsed = updateHrRequestStatusSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That status update was not valid." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("update_hr_request_status", {
      p_request_id: parsed.data.request_id,
      p_status: parsed.data.status,
      p_resolution_notes: parsed.data.resolution_notes || null,
    });
    if (error) {
      return { success: false, message: requestErrorMessage(error, "The request status could not be updated.") };
    }

    await deliverPendingNotificationEmails();
    refreshRequests();
    return { success: true, message: "Request status updated." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The request status could not be updated." };
  }
}
