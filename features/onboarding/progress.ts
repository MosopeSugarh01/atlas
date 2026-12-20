export type OnboardingItemType = "task" | "document";

export type OnboardingItemStatus =
  | "pending"
  | "completed"
  | "submitted"
  | "approved"
  | "revision_requested";

export type OnboardingProgressItem = {
  item_type: OnboardingItemType;
  status: OnboardingItemStatus;
  required: boolean;
};

export function onboardingItemDone(item: OnboardingProgressItem): boolean {
  if (item.item_type === "task") return item.status === "completed";
  return item.status === "approved";
}

export function onboardingProgressPercent(items: readonly OnboardingProgressItem[]): number {
  if (items.length === 0) return 0;
  const done = items.filter(onboardingItemDone).length;
  return Math.round((done / items.length) * 100);
}

export function requiredOnboardingItemsOpen(items: readonly OnboardingProgressItem[]): number {
  return items.filter((item) => item.required && !onboardingItemDone(item)).length;
}

export function outstandingOnboardingItems(items: readonly OnboardingProgressItem[]): number {
  return items.filter((item) => !onboardingItemDone(item)).length;
}

export function canMarkOnboardingComplete(input: {
  assignmentStatus: string;
  employmentStatus: string;
  items: readonly OnboardingProgressItem[];
}): boolean {
  return (
    input.assignmentStatus === "in_progress" &&
    input.employmentStatus === "onboarding" &&
    requiredOnboardingItemsOpen(input.items) === 0
  );
}
