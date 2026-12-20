export const ONBOARDING_REMINDER_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;

export function onboardingReminderDue(input: {
  assignmentStatus: string;
  outstandingCount: number;
  lastRemindedAt: string | null;
  now?: Date;
}): boolean {
  if (input.assignmentStatus !== "in_progress" || input.outstandingCount <= 0) {
    return false;
  }
  if (!input.lastRemindedAt) return true;
  const last = Date.parse(input.lastRemindedAt);
  if (Number.isNaN(last)) return true;
  const now = input.now ?? new Date();
  return now.getTime() - last >= ONBOARDING_REMINDER_INTERVAL_MS;
}

export function onboardingReminderMessage(outstandingCount: number): string {
  if (outstandingCount === 1) {
    return "You have 1 outstanding onboarding item.";
  }
  return `You have ${outstandingCount} outstanding onboarding items.`;
}
