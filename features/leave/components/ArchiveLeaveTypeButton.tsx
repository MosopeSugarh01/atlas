"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { archiveLeaveTypeAction } from "../actions/leave.actions";

export function ArchiveLeaveTypeButton({ leaveTypeId }: { leaveTypeId: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function archive() {
    setSaving(true);
    const result = await archiveLeaveTypeAction({ leave_type_id: leaveTypeId });
    setSaving(false);
    if (!result.success) toast.error(result.message ?? "The leave type could not be archived.");
    else {
      toast.success(result.message ?? "Leave type archived.");
      router.refresh();
    }
  }

  return (
    <Button size="sm" variant="outline" disabled={saving} onClick={archive}>
      Archive
    </Button>
  );
}
