import { requireAuth } from "@/lib/auth/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotificationList } from "@/features/notifications/components/NotificationList";
import { NotificationPreferencesForm } from "@/features/notifications/components/NotificationPreferencesForm";
import { loadNotificationPreferences, loadNotifications } from "@/features/notifications/load";
import { deliverPendingNotificationEmails } from "@/features/notifications/email";

export default async function NotificationsPage() {
  const session = await requireAuth();
  await deliverPendingNotificationEmails();

  const [notifications, preferences] = await Promise.all([
    loadNotifications(session.id),
    loadNotificationPreferences(session.id),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Notifications</h1>
        <p className="text-sm text-muted-foreground">
          Workflow alerts, announcement notices, and your notification history.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Preferences</CardTitle>
          <CardDescription>Choose whether Atlas shows in-app alerts and sends email.</CardDescription>
        </CardHeader>
        <CardContent>
          <NotificationPreferencesForm inApp={preferences.in_app} email={preferences.email} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Notification log</CardTitle>
          <CardDescription>Approvals, status changes, pending tasks, and published announcements.</CardDescription>
        </CardHeader>
        <CardContent>
          <NotificationList notifications={notifications} />
        </CardContent>
      </Card>
    </div>
  );
}
