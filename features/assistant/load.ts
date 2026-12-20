import { createClient } from "@/lib/supabase/server";

export type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: { document_id: string; title: string; href: string }[];
  created_at: string;
};

export type PendingAssistantAction = {
  id: string;
  action_type: "leave_request" | "announcement_publish";
  payload: Record<string, unknown>;
};

export async function loadAssistantSession(organizationId: string, profileId: string) {
  const supabase = createClient();
  const { data: session } = await (supabase.from("ai_chat_sessions") as any)
    .select("id")
    .eq("organization_id", organizationId)
    .eq("profile_id", profileId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!session?.id) {
    return { sessionId: null, messages: [] as AssistantMessage[], pending: null as PendingAssistantAction | null };
  }

  const [{ data: messages }, { data: pending }] = await Promise.all([
    (supabase.from("ai_chat_messages") as any)
      .select("id, role, content, citations, created_at")
      .eq("session_id", session.id)
      .order("created_at", { ascending: true }),
    (supabase.from("ai_pending_actions") as any)
      .select("id, action_type, payload")
      .eq("session_id", session.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    sessionId: session.id as string,
    messages: ((messages as AssistantMessage[] | null) ?? []).map((message) => ({
      ...message,
      citations: Array.isArray(message.citations) ? message.citations : [],
    })),
    pending: (pending as PendingAssistantAction | null) ?? null,
  };
}
