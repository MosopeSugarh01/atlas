export type AssistantIntent =
  | "leave_balance"
  | "leave_request"
  | "announcement"
  | "pomodoro"
  | "eisenhower"
  | "coaching"
  | "policy"
  | "chat";

const DATE = /\b(20\d{2}-\d{2}-\d{2})\b/g;

export function detectAssistantIntent(message: string): AssistantIntent {
  const text = message.toLowerCase();
  if (/\b(leave balance|remaining leave|how many leave|days left)\b/.test(text)) return "leave_balance";
  if (/\b(request leave|apply for leave|take leave|book leave|time off)\b/.test(text)) return "leave_request";
  if (/\b(announce|announcement|broadcast)\b/.test(text)) return "announcement";
  if (/\bpomodoro\b/.test(text)) return "pomodoro";
  if (/\b(eisenhower|urgent|important matrix)\b/.test(text)) return "eisenhower";
  if (/\b(feedback|1:1|one.on.one|conflict|difficult conversation|role-?play)\b/.test(text)) return "coaching";
  if (/\b(policy|handbook|document|what.?s our|according to)\b/.test(text)) return "policy";
  return "chat";
}

export function extractIsoDates(message: string): string[] {
  return Array.from(message.matchAll(DATE)).map((match) => match[1]);
}

export function extractAnnouncementDraft(message: string) {
  const cleaned = message.replace(/^(please\s+)?(create|draft|publish|make|send)\s+(an?\s+)?announcement[:\s-]*/i, "").trim();
  const [firstLine, ...rest] = cleaned.split("\n").map((line) => line.trim()).filter(Boolean);
  const title = (firstLine || "Company update").slice(0, 160);
  const body = (rest.join("\n") || cleaned || message).slice(0, 4000);
  return { title, body };
}
