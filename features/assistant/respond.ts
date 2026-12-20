import type { RoleType } from "@/types/database.types";
import { citationsFromChunks, type RetrievedChunk } from "./retrieve";
import { completeChat, type ChatTurn } from "./provider";
import type { AssistantIntent } from "./intent";

export type AssistantCitation = { document_id: string; title: string; href: string };

export function groundedPolicyAnswer(chunks: RetrievedChunk[]) {
  if (chunks.length === 0) {
    return "I could not find an authorized company document that answers that. I will not invent a policy.";
  }
  const excerpts = chunks
    .slice(0, 3)
    .map((chunk) => `${chunk.title}: ${chunk.content_text.slice(0, 420)}`)
    .join("\n\n");
  return `Here is what the authorized company documents say:\n\n${excerpts}`;
}

export function pomodoroHelp() {
  return [
    "A work Pomodoro is 25 minutes of focused work, then a 5 minute break.",
    "After four rounds, take a longer break of 15 to 30 minutes.",
    "Pick one task, silence extra notifications, and stop when the timer ends.",
  ].join(" ");
}

export function eisenhowerHelp() {
  return [
    "Sort each task into one Eisenhower box:",
    "1. Urgent and important: do it now.",
    "2. Important but not urgent: schedule it.",
    "3. Urgent but not important: delegate or shorten it.",
    "4. Neither: drop it or leave it for later.",
  ].join(" ");
}

export function coachingHelp(role: RoleType) {
  if (role === "employee") {
    return "I can help you prepare for a conversation with your manager. Paste the situation or notes, and I will help you organize the facts, the request, and a calm opening.";
  }
  return "I can help you prepare for a hard conversation. Paste the work facts or 1:1 notes, and I will draft feedback, suggest a calm opening, role-play the other side, or turn the notes into action items. I will only use what you share or what Atlas already shows you.";
}

export async function composeAssistantReply(input: {
  role: RoleType;
  intent: AssistantIntent;
  message: string;
  history: ChatTurn[];
  chunks: RetrievedChunk[];
  personalContext: string;
}) {
  const citations = citationsFromChunks(input.chunks);
  const fallback =
    input.intent === "pomodoro"
      ? pomodoroHelp()
      : input.intent === "eisenhower"
        ? eisenhowerHelp()
        : input.intent === "coaching"
          ? coachingHelp(input.role)
          : input.intent === "leave_balance"
            ? input.personalContext
            : groundedPolicyAnswer(input.chunks);

  const model = await completeChat([
    {
      role: "system",
      content: [
        "You are Ask Atlas, a permission-aware HR assistant.",
        "Use only the authorized context provided. If the answer is not in that context, say the information is unavailable.",
        "Do not invent company policy. Cite source document titles when you use them.",
        "Keep company policy separate from personal employee records.",
        "You cannot change records yourself. Record-changing actions require a confirmation step outside this reply.",
        "You may coach managers and employees in conversation, including feedback drafts, role-play, conflict advice, 1:1 action items, Pomodoro, and the Eisenhower matrix.",
        "Do not suggest games.",
        `The user's role is ${input.role}.`,
        input.personalContext ? `Personal context:\n${input.personalContext}` : "",
        input.chunks.length
          ? `Authorized documents:\n${input.chunks.map((chunk) => `${chunk.title}: ${chunk.content_text}`).join("\n\n")}`
          : "No authorized documents matched this question.",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
    ...input.history,
    { role: "user", content: input.message },
  ]);

  return {
    content: model || fallback,
    citations: input.intent === "leave_balance" || input.intent === "pomodoro" || input.intent === "eisenhower" ? [] : citations,
  };
}
