import type { HrRequestStatus } from "@/types/database.types";

const NEXT_STATUSES: Record<HrRequestStatus, HrRequestStatus[]> = {
  pending: ["in_review", "rejected"],
  in_review: ["processing", "rejected"],
  processing: ["completed", "rejected"],
  completed: [],
  rejected: [],
};

export function nextHrRequestStatuses(status: HrRequestStatus): HrRequestStatus[] {
  return NEXT_STATUSES[status] ?? [];
}

export function hrRequestStatusLabel(status: HrRequestStatus): string {
  switch (status) {
    case "in_review":
      return "In review";
    case "processing":
      return "Processing";
    case "completed":
      return "Completed";
    case "rejected":
      return "Rejected";
    default:
      return "Pending";
  }
}

export function isHrRequestOpen(status: HrRequestStatus): boolean {
  return status === "pending" || status === "in_review" || status === "processing";
}
