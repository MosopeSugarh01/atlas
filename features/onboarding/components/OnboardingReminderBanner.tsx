"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { acknowledgeOnboardingReminderAction } from "../actions/onboarding.actions";
import { onboardingReminderMessage } from "../reminders";

export function OnboardingReminderBanner({
  reminderId,
  outstandingCount,
}: {
  reminderId: string;
  outstandingCount: number;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;

  async function dismiss() {
    const result = await acknowledgeOnboardingReminderAction({ reminder_id: reminderId });
    if (!result.success) {
      toast.error(result.message ?? "The reminder could not be dismissed.");
      return;
    }
    setHidden(true);
  }

  return (
    <Alert variant="warning">
      <AlertTitle>Onboarding reminder</AlertTitle>
      <AlertDescription className="flex items-center justify-between gap-3">
        <span>{onboardingReminderMessage(outstandingCount)}</span>
        <Button size="sm" variant="outline" onClick={dismiss}>
          Dismiss
        </Button>
      </AlertDescription>
    </Alert>
  );
}
