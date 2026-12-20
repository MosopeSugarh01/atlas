"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Announcement } from "@/types/database.types";
import {
  announcementAudienceLabel,
  announcementPriorityLabel,
  announcementStatusLabel,
  formatAnnouncementWhen,
} from "../access";
import { archiveAnnouncementAction, publishAnnouncementAction } from "../actions/announcement.actions";

export function AnnouncementCard({
  announcement,
  departmentName,
  canManage,
}: {
  announcement: Announcement;
  departmentName?: string | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function publishNow() {
    setBusy(true);
    const result = await publishAnnouncementAction({ announcement_id: announcement.id });
    setBusy(false);
    if (!result.success) {
      toast.error(result.message ?? "The announcement could not be published.");
      return;
    }
    toast.success(result.message ?? "Announcement published.");
    router.refresh();
  }

  async function archive() {
    setBusy(true);
    const result = await archiveAnnouncementAction({ announcement_id: announcement.id });
    setBusy(false);
    if (!result.success) {
      toast.error(result.message ?? "The announcement could not be archived.");
      return;
    }
    toast.success(result.message ?? "Announcement archived.");
    router.refresh();
  }

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={announcement.priority === "critical" ? "destructive" : "info"}>
          {announcementPriorityLabel(announcement.priority)}
        </Badge>
        <Badge variant="outline">{announcementAudienceLabel(announcement.audience_type, departmentName, announcement.allowed_roles)}</Badge>
        {canManage && <Badge variant="secondary">{announcementStatusLabel(announcement.status)}</Badge>}
        <span className="ml-auto text-xs text-muted-foreground">
          {formatAnnouncementWhen(announcement.published_at || announcement.publish_at || announcement.created_at)}
        </span>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-foreground">{announcement.title}</h3>
        <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{announcement.body}</p>
      </div>
      {canManage && announcement.status !== "archived" && (
        <div className="flex flex-wrap gap-2">
          {announcement.status !== "published" && (
            <Button type="button" size="sm" onClick={publishNow} disabled={busy}>
              Publish now
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={archive} disabled={busy}>
            Archive
          </Button>
        </div>
      )}
    </div>
  );
}
