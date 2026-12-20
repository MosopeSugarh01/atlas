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
  ONBOARDING_DOCUMENT_BUCKET,
  onboardingDocumentPath,
  validateOnboardingDocument,
} from "../documents";
import {
  completeOnboardingSchema,
  initiateOnboardingSchema,
  onboardingItemIdSchema,
  reminderIdSchema,
  reviewOnboardingItemSchema,
  saveOnboardingTemplateSchema,
} from "../validations/onboarding.schema";

function fieldErrorsFrom(error: { errors: { path: (string | number)[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  error.errors.forEach((err) => {
    if (err.path[0] !== undefined) fieldErrors[err.path[0].toString()] = err.message;
  });
  return fieldErrors;
}

function refreshOnboarding() {
  revalidatePath("/dashboard/onboarding");
  revalidatePath("/dashboard");
}

export async function saveOnboardingTemplateAction(
  rawData: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission(PERMISSIONS.ONBOARDING_CREATE);
    if (!session.organization?.id) {
      return { success: false, message: "No active organization found." };
    }

    const parsed = saveOnboardingTemplateSchema.safeParse(rawData);
    if (!parsed.success) {
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors: fieldErrorsFrom(parsed.error),
      };
    }

    const supabase = createClient();
    const orgId = session.organization.id;
    const description = parsed.data.description ? parsed.data.description : null;
    let templateId = parsed.data.template_id ?? null;

    if (templateId) {
      const { data: existing, error } = await (supabase.from("onboarding_templates") as any)
        .select("id")
        .eq("id", templateId)
        .eq("organization_id", orgId)
        .maybeSingle();
      if (error || !existing) {
        return { success: false, message: "That template was not found." };
      }
      const { error: updateError } = await (supabase.from("onboarding_templates") as any)
        .update({ name: parsed.data.name, description })
        .eq("id", templateId)
        .eq("organization_id", orgId);
      if (updateError) {
        return { success: false, message: "The template could not be saved." };
      }
      const { error: deleteError } = await (supabase.from("onboarding_template_items") as any)
        .delete()
        .eq("template_id", templateId)
        .eq("organization_id", orgId);
      if (deleteError) {
        return { success: false, message: "The template items could not be updated." };
      }
    } else {
      const { data: created, error } = await (supabase.from("onboarding_templates") as any)
        .insert({
          organization_id: orgId,
          name: parsed.data.name,
          description,
          created_by: session.id,
        })
        .select("id")
        .single();
      if (error || !created) {
        return { success: false, message: "The template could not be created." };
      }
      templateId = created.id as string;
    }

    const { error: itemError } = await (supabase.from("onboarding_template_items") as any).insert(
      parsed.data.items.map((item, index) => ({
        organization_id: orgId,
        template_id: templateId,
        title: item.title,
        description: item.description ? item.description : null,
        item_type: item.item_type,
        required: item.required,
        sort_order: index,
      }))
    );
    if (itemError) {
      return { success: false, message: "The template items could not be saved." };
    }

    refreshOnboarding();
    return { success: true, message: "Onboarding template saved.", data: { id: templateId } };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function archiveOnboardingTemplateAction(
  templateId: string
): Promise<ActionResult> {
  try {
    const session = await requirePermission(PERMISSIONS.ONBOARDING_CREATE);
    if (!session.organization?.id) {
      return { success: false, message: "No active organization found." };
    }
    const supabase = createClient();
    const { data, error } = await (supabase.from("onboarding_templates") as any)
      .update({ status: "archived" })
      .eq("id", templateId)
      .eq("organization_id", session.organization.id)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      return { success: false, message: "The template could not be archived." };
    }
    refreshOnboarding();
    return { success: true, message: "Onboarding template archived." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function initiateOnboardingAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.ONBOARDING_MANAGE);
    const parsed = initiateOnboardingSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "Choose an employee and a template." };
    }
    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("initiate_employee_onboarding", {
      p_employee_id: parsed.data.employee_id,
      p_template_id: parsed.data.template_id,
    });
    if (error) {
      return { success: false, message: onboardingRpcMessage(error.message) };
    }
    await deliverPendingNotificationEmails();
    refreshOnboarding();
    return { success: true, message: "Onboarding started." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function completeOnboardingTaskAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requireAuth();
    const parsed = onboardingItemIdSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That task could not be updated." };
    }
    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("complete_onboarding_task", {
      p_item_id: parsed.data.item_id,
    });
    if (error) {
      return { success: false, message: onboardingRpcMessage(error.message) };
    }
    refreshOnboarding();
    return { success: true, message: "Task marked complete." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function uploadOnboardingDocumentAction(
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    if (!session.organization?.id) {
      return { success: false, message: "No active organization found." };
    }

    const itemId = String(formData.get("item_id") ?? "");
    const parsed = onboardingItemIdSchema.safeParse({ item_id: itemId });
    const file = formData.get("file");
    if (!parsed.success || !(file instanceof File)) {
      return { success: false, message: "Choose a document to upload." };
    }

    const validation = validateOnboardingDocument({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!validation.ok) {
      return { success: false, message: validation.message };
    }

    const supabase = createClient();
    const { data: item, error: itemError } = await (supabase.from("onboarding_assignment_items") as any)
      .select("id, employee_id, organization_id, item_type, status")
      .eq("id", parsed.data.item_id)
      .eq("organization_id", session.organization.id)
      .maybeSingle();
    if (itemError || !item || item.item_type !== "document") {
      return { success: false, message: "That document request was not found." };
    }

    const path = onboardingDocumentPath({
      organizationId: session.organization.id,
      employeeId: item.employee_id as string,
      itemId: item.id as string,
      fileName: file.name,
      nonce: crypto.randomUUID(),
    });

    const { error: uploadError } = await supabase.storage
      .from(ONBOARDING_DOCUMENT_BUCKET)
      .upload(path, file, { contentType: validation.contentType, upsert: false });
    if (uploadError) {
      return { success: false, message: "The document could not be uploaded." };
    }

    const { error: submitError } = await (supabase.rpc as any)("submit_onboarding_document", {
      p_item_id: item.id as string,
      p_storage_path: path,
      p_file_name: file.name,
      p_file_size: file.size,
      p_content_type: validation.contentType,
    });
    if (submitError) {
      await supabase.storage.from(ONBOARDING_DOCUMENT_BUCKET).remove([path]);
      return { success: false, message: onboardingRpcMessage(submitError.message) };
    }

    refreshOnboarding();
    return { success: true, message: "Document submitted for review." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function onboardingDocumentUrlAction(
  itemId: string
): Promise<ActionResult<{ url: string }>> {
  try {
    const session = await requireAuth();
    if (!session.organization?.id) {
      return { success: false, message: "No active organization found." };
    }
    const supabase = createClient();
    const { data: item, error } = await (supabase.from("onboarding_assignment_items") as any)
      .select("storage_path")
      .eq("id", itemId)
      .eq("organization_id", session.organization.id)
      .maybeSingle();
    if (error || !item?.storage_path) {
      return { success: false, message: "That document is not available." };
    }
    const { data, error: signError } = await supabase.storage
      .from(ONBOARDING_DOCUMENT_BUCKET)
      .createSignedUrl(item.storage_path as string, 60);
    if (signError || !data?.signedUrl) {
      return { success: false, message: "That document could not be opened." };
    }
    return { success: true, message: "Document ready.", data: { url: data.signedUrl } };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function reviewOnboardingItemAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.ONBOARDING_MANAGE);
    const parsed = reviewOnboardingItemSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That review could not be saved." };
    }
    if (parsed.data.decision === "revision_requested" && !parsed.data.note) {
      return { success: false, message: "Add a note explaining the revision." };
    }
    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("review_onboarding_item", {
      p_item_id: parsed.data.item_id,
      p_decision: parsed.data.decision,
      p_note: parsed.data.note || null,
    });
    if (error) {
      return { success: false, message: onboardingRpcMessage(error.message) };
    }
    refreshOnboarding();
    return {
      success: true,
      message: parsed.data.decision === "approved" ? "Item approved." : "Revision requested.",
    };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function completeOnboardingAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.ONBOARDING_MANAGE);
    const parsed = completeOnboardingSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That onboarding record could not be completed." };
    }
    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("complete_employee_onboarding", {
      p_assignment_id: parsed.data.assignment_id,
    });
    if (error) {
      return { success: false, message: onboardingRpcMessage(error.message) };
    }
    refreshOnboarding();
    return { success: true, message: "Onboarding marked complete." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function acknowledgeOnboardingReminderAction(
  rawData: unknown
): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    const parsed = reminderIdSchema.safeParse(rawData);
    if (!parsed.success || !session.organization?.id) {
      return { success: false, message: "That reminder could not be dismissed." };
    }
    const supabase = createClient();
    const { data, error } = await (supabase.from("onboarding_reminders") as any)
      .update({ acknowledged_at: new Date().toISOString() })
      .eq("id", parsed.data.reminder_id)
      .eq("organization_id", session.organization.id)
      .is("acknowledged_at", null)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      return { success: false, message: "That reminder could not be dismissed." };
    }
    refreshOnboarding();
    return { success: true, message: "Reminder dismissed." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: sanitizeErrorMessage(error) };
  }
}

export async function recordDueOnboardingReminders(): Promise<void> {
  const session = await requireAuth();
  if (
    !hasPermission(session.permissions, PERMISSIONS.ONBOARDING_VIEW) &&
    !hasPermission(session.permissions, PERMISSIONS.ONBOARDING_MANAGE)
  ) {
    return;
  }
  const supabase = createClient();
  const { error } = await (supabase.rpc as any)("record_due_onboarding_reminders");
  if (error) {
    console.error("[onboarding reminders]", error.message);
  }
  await deliverPendingNotificationEmails();
}

function onboardingRpcMessage(message: string): string {
  if (message.includes("already has onboarding")) {
    return "This employee already has onboarding in progress.";
  }
  if (message.includes("template has no items")) {
    return "That template has no checklist items.";
  }
  if (message.includes("required onboarding items")) {
    return "Required onboarding items are still open.";
  }
  if (message.includes("employee is not in onboarding")) {
    return "This employee is not in onboarding.";
  }
  if (message.includes("revision note")) {
    return "Add a note explaining the revision.";
  }
  if (message.includes("not eligible")) {
    return "This employee is not eligible for onboarding.";
  }
  return "The onboarding update could not be saved.";
}
