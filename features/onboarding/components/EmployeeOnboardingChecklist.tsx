"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OnboardingAssignment, OnboardingAssignmentItem } from "@/types/database.types";
import {
  completeOnboardingTaskAction,
  onboardingDocumentUrlAction,
  uploadOnboardingDocumentAction,
} from "../actions/onboarding.actions";

function statusLabel(status: OnboardingAssignmentItem["status"]) {
  switch (status) {
    case "completed":
      return "Completed";
    case "submitted":
      return "Submitted";
    case "approved":
      return "Approved";
    case "revision_requested":
      return "Revision requested";
    default:
      return "Pending";
  }
}

export function EmployeeOnboardingChecklist({
  assignment,
  items,
}: {
  assignment: OnboardingAssignment;
  items: OnboardingAssignmentItem[];
}) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function completeTask(itemId: string) {
    setBusyId(itemId);
    const result = await completeOnboardingTaskAction({ item_id: itemId });
    setBusyId(null);
    if (!result.success) toast.error(result.message ?? "The task could not be completed.");
    else toast.success(result.message ?? "Task marked complete.");
  }

  async function upload(itemId: string, file: File | undefined) {
    if (!file) return;
    setBusyId(itemId);
    const formData = new FormData();
    formData.set("item_id", itemId);
    formData.set("file", file);
    const result = await uploadOnboardingDocumentAction(formData);
    setBusyId(null);
    if (!result.success) toast.error(result.message ?? "The document could not be uploaded.");
    else toast.success(result.message ?? "Document submitted.");
  }

  async function openDocument(itemId: string) {
    const result = await onboardingDocumentUrlAction(itemId);
    if (!result.success || !result.data?.url) {
      toast.error(result.message ?? "The document could not be opened.");
      return;
    }
    window.open(result.data.url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">{assignment.template_name}</h2>
          <p className="text-sm text-muted-foreground">
            {assignment.status === "completed" ? "Onboarding complete" : "Complete each item below"}
          </p>
        </div>
        <Badge variant="outline">{assignment.progress_percent}% complete</Badge>
      </div>
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.id} className="rounded-lg border p-4 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{item.title}</p>
                {item.description && (
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                )}
                {item.review_note && (
                  <p className="text-sm text-amber-700">Review note: {item.review_note}</p>
                )}
              </div>
              <Badge variant={item.status === "approved" || item.status === "completed" ? "success" : "outline"}>
                {statusLabel(item.status)}
              </Badge>
            </div>
            {assignment.status === "in_progress" && item.item_type === "task" && item.status === "pending" && (
              <Button size="sm" disabled={busyId === item.id} onClick={() => completeTask(item.id)}>
                Mark complete
              </Button>
            )}
            {item.item_type === "document" && (
              <div className="flex flex-wrap items-center gap-2">
                {item.file_name && (
                  <Button size="sm" variant="outline" onClick={() => openDocument(item.id)}>
                    {item.file_name}
                  </Button>
                )}
                {assignment.status === "in_progress" &&
                  (item.status === "pending" || item.status === "revision_requested" || item.status === "submitted") && (
                    <Input
                      aria-label={`Upload ${item.title}`}
                      type="file"
                      disabled={busyId === item.id}
                      onChange={(event) => upload(item.id, event.target.files?.[0])}
                    />
                  )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
