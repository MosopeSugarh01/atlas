"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { ActionResult } from "@/types/auth.types";
import { rethrowIfRedirect } from "@/lib/utils/error";
import { loadOwnLeaveSummary } from "@/features/leave/dashboard";
import { submitLeaveRequestAction } from "@/features/leave/actions/leave.actions";
import {
  publishAnnouncementAction,
  saveAnnouncementAction,
} from "@/features/announcements/actions/announcement.actions";
import type { LeaveType } from "@/types/database.types";
import { detectAssistantIntent, extractAnnouncementDraft, extractIsoDates } from "../intent";
import { indexCurrentKnowledgeDocuments } from "../index-document";
import { retrieveAuthorizedChunks } from "../retrieve";
import { composeAssistantReply } from "../respond";

function refreshAssistant() {
  revalidatePath("/dashboard/assistant");
  revalidatePath("/dashboard");
}

async function personalContext(organizationId: string, userId: string) {
  const leave = await loadOwnLeaveSummary(organizationId, userId);
  return `Your ${leave.typeName} balance is ${leave.remaining} day(s), with ${leave.pending} pending request(s).`;
}

export async function sendAssistantMessageAction(rawData: unknown): Promise<
  ActionResult<{ sessionId: string }>
> {
  try {
    const session = await requireAuth();
    if (!session.organization?.id) {
      return { success: false, message: "No active organization found." };
    }

    const message = String((rawData as { message?: string } | null)?.message ?? "").trim();
    const sessionIdInput = String((rawData as { sessionId?: string } | null)?.sessionId ?? "") || null;
    if (!message) {
      return { success: false, message: "Enter a message for Ask Atlas." };
    }

    const supabase = createClient();
    const { data: sessionId, error: sessionError } = await (supabase.rpc as any)("ensure_ai_chat_session", {
      p_session_id: sessionIdInput,
    });
    if (sessionError || !sessionId) {
      return { success: false, message: "The assistant session could not be started." };
    }

    await (supabase.rpc as any)("append_ai_chat_message", {
      p_session_id: sessionId,
      p_role: "user",
      p_content: message,
      p_citations: [],
    });

    const intent = detectAssistantIntent(message);
    const canAnnounce = hasPermission(session.permissions, PERMISSIONS.ANNOUNCEMENTS_CREATE);
    let reply = "";
    let citations: { document_id: string; title: string; href: string }[] = [];

    if (intent === "announcement" && !canAnnounce) {
      reply = "Only HR admins and organization admins can prepare announcements.";
    } else if (intent === "announcement" && canAnnounce) {
      const draft = extractAnnouncementDraft(message);
      const { data: actionId } = await (supabase.rpc as any)("create_ai_pending_action", {
        p_session_id: sessionId,
        p_action_type: "announcement_publish",
        p_payload: {
          title: draft.title,
          body: draft.body,
          audience_type: "organization",
          priority: /critical|urgent/i.test(message) ? "critical" : "normal",
        },
      });
      reply = actionId
        ? `I drafted this company-wide announcement.\n\nTitle: ${draft.title}\n\n${draft.body}\n\nConfirm to publish it, or cancel to leave it unpublished.`
        : "I could not prepare that announcement.";
    } else if (intent === "leave_request") {
      const dates = extractIsoDates(message);
      const { data: types } = await (supabase.from("leave_types") as any)
        .select("id, name")
        .eq("organization_id", session.organization.id)
        .eq("status", "active")
        .order("name", { ascending: true });
      const leaveType = ((types as Pick<LeaveType, "id" | "name">[] | null) ?? [])[0];
      if (!leaveType || dates.length < 1) {
        reply =
          "I can prepare a leave request after you include the dates as YYYY-MM-DD. For example: request leave from 2026-12-28 to 2026-12-29.";
      } else {
        const start = dates[0];
        const end = dates[1] ?? dates[0];
        await (supabase.rpc as any)("create_ai_pending_action", {
          p_session_id: sessionId,
          p_action_type: "leave_request",
          p_payload: {
            leave_type_id: leaveType.id,
            leave_type_name: leaveType.name,
            start_date: start,
            end_date: end,
            reason: message.slice(0, 500),
          },
        });
        reply = `I prepared a ${leaveType.name} request from ${start} to ${end}. Confirm to submit it, or cancel to leave it unsubmitted.`;
      }
    } else {
      if (
        (intent === "policy" || intent === "chat" || intent === "coaching") &&
        hasPermission(session.permissions, PERMISSIONS.DOCUMENTS_CREATE)
      ) {
        await indexCurrentKnowledgeDocuments(session.organization.id);
      }
      const chunks =
        intent === "leave_balance" || intent === "pomodoro" || intent === "eisenhower"
          ? []
          : await retrieveAuthorizedChunks(message);
      const composed = await composeAssistantReply({
        role: session.role,
        intent,
        message,
        history: [],
        chunks,
        personalContext: await personalContext(session.organization.id, session.id),
      });
      reply = composed.content;
      citations = composed.citations;
    }

    await (supabase.rpc as any)("append_ai_chat_message", {
      p_session_id: sessionId,
      p_role: "assistant",
      p_content: reply,
      p_citations: citations,
    });
    await (supabase.rpc as any)("log_ai_interaction", {
      p_session_id: sessionId,
      p_intent: intent,
      p_metadata: { citation_count: citations.length },
    });

    refreshAssistant();
    return { success: true, data: { sessionId: sessionId as string } };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "Ask Atlas could not answer that just now." };
  }
}

export async function confirmAssistantAction(rawData: unknown): Promise<ActionResult> {
  try {
    const session = await requireAuth();
    const actionId = String((rawData as { actionId?: string } | null)?.actionId ?? "");
    const decision = String((rawData as { decision?: string } | null)?.decision ?? "");
    if (!actionId || (decision !== "confirmed" && decision !== "cancelled")) {
      return { success: false, message: "Choose confirm or cancel." };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("resolve_ai_pending_action", {
      p_action_id: actionId,
      p_decision: decision,
    });
    if (error || !data) {
      return { success: false, message: "That confirmation is no longer available." };
    }

    const action = data as {
      session_id: string;
      action_type: "leave_request" | "announcement_publish";
      payload: Record<string, string>;
      status: string;
    };

    let reply = "Cancelled. Nothing was changed.";
    if (decision === "confirmed" && action.action_type === "leave_request") {
      const result = await submitLeaveRequestAction({
        leave_type_id: action.payload.leave_type_id,
        start_date: action.payload.start_date,
        end_date: action.payload.end_date,
        reason: action.payload.reason ?? "",
      });
      reply = result.success ? "Leave request submitted." : result.message || "The leave request could not be submitted.";
    }

    if (decision === "confirmed" && action.action_type === "announcement_publish") {
      if (!hasPermission(session.permissions, PERMISSIONS.ANNOUNCEMENTS_CREATE)) {
        reply = "Only HR admins and organization admins can publish announcements.";
      } else {
        const saved = await saveAnnouncementAction({
          title: action.payload.title,
          body: action.payload.body,
          audience_type: action.payload.audience_type || "organization",
          priority: action.payload.priority || "normal",
        });
        if (!saved.success || !saved.data?.id) {
          reply = saved.message || "The announcement could not be saved.";
        } else {
          const published = await publishAnnouncementAction({ announcement_id: saved.data.id });
          reply = published.success ? "Announcement published." : published.message || "The announcement could not be published.";
        }
      }
    }

    await (supabase.rpc as any)("append_ai_chat_message", {
      p_session_id: action.session_id,
      p_role: "assistant",
      p_content: reply,
      p_citations: [],
    });
    await (supabase.rpc as any)("log_ai_interaction", {
      p_session_id: action.session_id,
      p_intent: `${action.action_type}.${decision}`,
      p_metadata: { action_id: actionId },
    });

    refreshAssistant();
    return { success: true, message: reply };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The confirmation could not be completed." };
  }
}

export async function reindexKnowledgeAction(): Promise<ActionResult<{ indexed: number }>> {
  try {
    const session = await requireAuth();
    if (!session.organization?.id || !hasPermission(session.permissions, PERMISSIONS.DOCUMENTS_CREATE)) {
      return { success: false, message: "You do not have permission to index documents." };
    }
    const indexed = await indexCurrentKnowledgeDocuments(session.organization.id);
    refreshAssistant();
    return { success: true, data: { indexed }, message: "Current documents are indexed for Ask Atlas." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "Documents could not be indexed." };
  }
}
