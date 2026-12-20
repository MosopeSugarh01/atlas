"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { OnboardingAssignment, OnboardingAssignmentItem } from "@/types/database.types";
import {
  completeOnboardingAction,
  onboardingDocumentUrlAction,
  reviewOnboardingItemAction,
} from "../actions/onboarding.actions";
import { canMarkOnboardingComplete } from "../progress";

export function OnboardingReviewPanel({
  assignment,
  employeeName,
  employmentStatus,
  items,
  canManage,
}: {
  assignment: OnboardingAssignment;
  employeeName: string;
  employmentStatus: string;
  items: OnboardingAssignmentItem[];
  canManage: boolean;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const ready = canMarkOnboardingComplete({
    assignmentStatus: assignment.status,
    employmentStatus,
    items,
  });

  async function review(itemId: string, decision: "approved" | "revision_requested") {
    setBusy(itemId);
    const result = await reviewOnboardingItemAction({
      item_id: itemId,
      decision,
      note: notes[itemId] ?? "",
    });
    setBusy(null);
    if (!result.success) toast.error(result.message ?? "The review could not be saved.");
    else toast.success(result.message ?? "Review saved.");
  }

  async function complete() {
    setBusy(assignment.id);
    const result = await completeOnboardingAction({ assignment_id: assignment.id });
    setBusy(null);
    if (!result.success) toast.error(result.message ?? "Onboarding could not be completed.");
    else toast.success(result.message ?? "Onboarding marked complete.");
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
    <div className="space-y-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">{employeeName}</h3>
          <p className="text-sm text-muted-foreground">{assignment.template_name}</p>
        </div>
        <Badge variant="outline">{assignment.progress_percent}%</Badge>
      </div>
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.id} className="space-y-2 rounded-md bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{item.title}</p>
              <Badge variant="outline">{item.status.replace("_", " ")}</Badge>
            </div>
            {item.file_name && (
              <Button size="sm" variant="outline" onClick={() => openDocument(item.id)}>
                Open {item.file_name}
              </Button>
            )}
            {canManage && assignment.status === "in_progress" && (
              (item.item_type === "document" && item.status === "submitted") ||
              (item.item_type === "task" && item.status === "completed")
            ) && (
              <div className="space-y-2">
                <Textarea
                  aria-label={`Review note for ${item.title}`}
                  placeholder="Review note"
                  value={notes[item.id] ?? ""}
                  onChange={(event) =>
                    setNotes((current) => ({ ...current, [item.id]: event.target.value }))
                  }
                />
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy === item.id} onClick={() => review(item.id, "approved")}>
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === item.id}
                    onClick={() => review(item.id, "revision_requested")}
                  >
                    Request revision
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {canManage && assignment.status === "in_progress" && (
        <Button disabled={!ready || busy === assignment.id} onClick={complete}>
          Mark onboarding complete
        </Button>
      )}
    </div>
  );
}
