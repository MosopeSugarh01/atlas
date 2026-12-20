"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { archiveOnboardingTemplateAction } from "../actions/onboarding.actions";

export function ArchiveTemplateButton({ templateId }: { templateId: string }) {
  const [saving, setSaving] = useState(false);

  async function archive() {
    setSaving(true);
    const result = await archiveOnboardingTemplateAction(templateId);
    setSaving(false);
    if (!result.success) toast.error(result.message ?? "The template could not be archived.");
    else toast.success(result.message ?? "Template archived.");
  }

  return (
    <Button size="sm" variant="outline" disabled={saving} onClick={archive}>
      Archive
    </Button>
  );
}
