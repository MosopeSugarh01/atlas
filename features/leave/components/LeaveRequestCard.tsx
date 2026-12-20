"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cancelLeaveRequestAction, reviewLeaveRequestAction } from "../actions/leave.actions";
import type { LeaveRequest, LeaveRequestEvent, LeaveType } from "@/types/database.types";

function statusVariant(status: LeaveRequest["status"]) {
  if (status === "approved") return "success" as const;
  if (status === "rejected" || status === "cancelled") return "destructive" as const;
  return "warning" as const;
}

export function LeaveRequestCard({
  request,
  leaveType,
  employeeName,
  events,
  canCancel,
  canReview,
}: {
  request: LeaveRequest;
  leaveType?: LeaveType | null;
  employeeName?: string;
  events: LeaveRequestEvent[];
  canCancel: boolean;
  canReview: boolean;
}) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    const result = await cancelLeaveRequestAction({ request_id: request.id });
    setBusy(false);
    if (!result.success) toast.error(result.message ?? "The leave request could not be cancelled.");
    else {
      toast.success(result.message ?? "Leave request cancelled.");
      router.refresh();
    }
  }

  async function review(decision: "approved" | "rejected") {
    setBusy(true);
    const result = await reviewLeaveRequestAction({
      request_id: request.id,
      decision,
      comment,
    });
    setBusy(false);
    if (!result.success) toast.error(result.message ?? "The leave decision could not be saved.");
    else {
      toast.success(result.message ?? "Leave decision saved.");
      router.refresh();
    }
  }

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">
            {employeeName ? `${employeeName} · ` : ""}
            {leaveType?.name ?? "Leave"}
          </p>
          <p className="text-xs text-muted-foreground">
            {request.start_date} to {request.end_date} · {request.duration_days} working day
            {request.duration_days === 1 ? "" : "s"}
          </p>
        </div>
        <Badge variant={statusVariant(request.status)}>{request.status}</Badge>
      </div>
      {request.reason && <p className="text-sm">{request.reason}</p>}
      {request.reviewer_comment && (
        <p className="text-xs text-muted-foreground">Review: {request.reviewer_comment}</p>
      )}
      {events.length > 0 && (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {events.map((event) => (
            <li key={event.id}>
              {event.action} · {new Date(event.created_at).toLocaleString()}
              {event.comment ? ` · ${event.comment}` : ""}
            </li>
          ))}
        </ul>
      )}
      {canCancel && request.status === "pending" && (
        <Button size="sm" variant="outline" disabled={busy} onClick={cancel}>
          Cancel request
        </Button>
      )}
      {canReview && request.status !== "cancelled" && (
        <div className="space-y-2">
          <Textarea
            placeholder="Comment"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => review("approved")}>
              Approve
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => review("rejected")}>
              Reject
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
