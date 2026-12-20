"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  HrRequest,
  HrRequestAttachment,
  HrRequestCategory,
  HrRequestEvent,
  HrRequestStatus,
} from "@/types/database.types";
import {
  assignHrRequestAction,
  hrRequestAttachmentUrlAction,
  updateHrRequestStatusAction,
  uploadHrRequestAttachmentAction,
} from "../actions/request.actions";
import { hrRequestStatusLabel, isHrRequestOpen, nextHrRequestStatuses } from "../status";

function statusVariant(status: HrRequestStatus) {
  if (status === "completed") return "success" as const;
  if (status === "rejected") return "destructive" as const;
  if (status === "processing" || status === "in_review") return "info" as const;
  return "warning" as const;
}

export function HrRequestCard({
  request,
  category,
  requesterName,
  assigneeName,
  attachments,
  events,
  assignees,
  canManage,
  canAttach,
}: {
  request: HrRequest;
  category?: HrRequestCategory | null;
  requesterName?: string;
  assigneeName?: string | null;
  attachments: HrRequestAttachment[];
  events: HrRequestEvent[];
  assignees: { id: string; name: string }[];
  canManage: boolean;
  canAttach: boolean;
}) {
  const router = useRouter();
  const [assigneeId, setAssigneeId] = useState(request.assigned_hr_id ?? assignees[0]?.id ?? "");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const nextStatuses = nextHrRequestStatuses(request.status);

  async function assign() {
    setBusy(true);
    const result = await assignHrRequestAction({ request_id: request.id, assignee_id: assigneeId });
    setBusy(false);
    if (!result.success) toast.error(result.message ?? "The request could not be assigned.");
    else {
      toast.success(result.message ?? "Request assigned.");
      router.refresh();
    }
  }

  async function updateStatus(status: HrRequestStatus) {
    setBusy(true);
    const result = await updateHrRequestStatusAction({
      request_id: request.id,
      status,
      resolution_notes: notes,
    });
    setBusy(false);
    if (!result.success) toast.error(result.message ?? "The request status could not be updated.");
    else {
      toast.success(result.message ?? "Request status updated.");
      router.refresh();
    }
  }

  async function openAttachment(attachmentId: string) {
    const result = await hrRequestAttachmentUrlAction({ attachment_id: attachmentId });
    if (!result.success || !result.data?.url) {
      toast.error(result.message ?? "The attachment could not be opened.");
      return;
    }
    window.open(result.data.url, "_blank", "noopener,noreferrer");
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    const formData = new FormData();
    formData.set("request_id", request.id);
    formData.set("file", file);
    const result = await uploadHrRequestAttachmentAction(formData);
    setBusy(false);
    if (!result.success) toast.error(result.message ?? "The attachment could not be uploaded.");
    else {
      toast.success(result.message ?? "Attachment uploaded.");
      router.refresh();
    }
  }

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{request.subject}</p>
          <p className="text-xs text-muted-foreground">
            {category?.name ?? "Request"}
            {requesterName ? ` · ${requesterName}` : ""}
            {assigneeName ? ` · Assigned to ${assigneeName}` : " · Unassigned"}
          </p>
        </div>
        <Badge variant={statusVariant(request.status)}>{hrRequestStatusLabel(request.status)}</Badge>
      </div>
      <p className="text-sm">{request.description}</p>
      {request.resolution_notes && (
        <p className="text-xs text-muted-foreground">Resolution: {request.resolution_notes}</p>
      )}
      {attachments.length > 0 && (
        <ul className="space-y-1">
          {attachments.map((attachment) => (
            <li key={attachment.id}>
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => openAttachment(attachment.id)}>
                {attachment.file_name}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {events.length > 0 && (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {events.map((event) => (
            <li key={event.id}>
              {event.action.replace("_", " ")}
              {event.to_status ? ` · ${hrRequestStatusLabel(event.to_status as HrRequestStatus)}` : ""}
              {event.comment ? ` · ${event.comment}` : ""}
            </li>
          ))}
        </ul>
      )}
      {canAttach && isHrRequestOpen(request.status) && (
        <Input
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
          disabled={busy}
          onChange={(event) => upload(event.target.files?.[0])}
        />
      )}
      {canManage && isHrRequestOpen(request.status) && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Select value={assigneeId} onValueChange={setAssigneeId}>
              <SelectTrigger className="w-56">
                <SelectValue placeholder="Assign to HR" />
              </SelectTrigger>
              <SelectContent>
                {assignees.map((assignee) => (
                  <SelectItem key={assignee.id} value={assignee.id}>
                    {assignee.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" disabled={busy || !assigneeId} onClick={assign}>
              Assign
            </Button>
          </div>
          <Textarea
            placeholder="Resolution notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {nextStatuses.map((status) => (
              <Button
                key={status}
                size="sm"
                variant={status === "rejected" ? "outline" : "default"}
                disabled={busy}
                onClick={() => updateStatus(status)}
              >
                Mark {hrRequestStatusLabel(status).toLowerCase()}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
