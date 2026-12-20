"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { saveNotificationPreferencesAction } from "../actions/notification.actions";

export function NotificationPreferencesForm({
  inApp,
  email,
}: {
  inApp: boolean;
  email: boolean;
}) {
  const router = useRouter();
  const [inAppEnabled, setInAppEnabled] = useState(inApp);
  const [emailEnabled, setEmailEnabled] = useState(email);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const result = await saveNotificationPreferencesAction({
      in_app: inAppEnabled,
      email: emailEnabled,
    });
    setSaving(false);
    if (!result.success) {
      toast.error(result.message ?? "Preferences could not be saved.");
      return;
    }
    toast.success(result.message ?? "Notification preferences saved.");
    router.refresh();
  }

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={inAppEnabled}
          onCheckedChange={(checked) => setInAppEnabled(checked === true)}
        />
        Show in-app alerts
      </label>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={emailEnabled}
          onCheckedChange={(checked) => setEmailEnabled(checked === true)}
        />
        Send email notifications
      </label>
      <Button type="submit" disabled={saving}>
        Save preferences
      </Button>
    </form>
  );
}
