"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Notification } from "@/types/database.types";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "../actions/notification.actions";

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function NotificationList({ notifications }: { notifications: Notification[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function markRead(id: string) {
    const result = await markNotificationReadAction({ notification_id: id });
    if (!result.success) {
      toast.error(result.message ?? "The notification could not be updated.");
      return;
    }
    router.refresh();
  }

  async function markAll() {
    setBusy(true);
    const result = await markAllNotificationsReadAction();
    setBusy(false);
    if (!result.success) {
      toast.error(result.message ?? "Notifications could not be updated.");
      return;
    }
    toast.success(result.message ?? "All notifications marked as read.");
    router.refresh();
  }

  if (notifications.length === 0) {
    return <p className="text-sm text-muted-foreground">No notifications yet.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={markAll} disabled={busy}>
          Mark all as read
        </Button>
      </div>
      {notifications.map((notification) => (
        <div
          key={notification.id}
          className={`rounded-lg border p-4 ${notification.read_at ? "bg-background" : "bg-muted/30"}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {!notification.read_at && <Badge variant="info">Unread</Badge>}
            {notification.priority === "critical" && <Badge variant="destructive">Critical</Badge>}
            <span className="ml-auto text-xs text-muted-foreground">{formatWhen(notification.created_at)}</span>
          </div>
          <h3 className="mt-2 text-sm font-semibold text-foreground">{notification.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{notification.body}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {notification.href && (
              <Button asChild size="sm" variant="outline">
                <Link href={notification.href}>Open</Link>
              </Button>
            )}
            {!notification.read_at && (
              <Button type="button" size="sm" onClick={() => markRead(notification.id)}>
                Mark as read
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
