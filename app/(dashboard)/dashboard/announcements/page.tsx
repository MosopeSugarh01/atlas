import { requireAuth } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Announcement, Department } from "@/types/database.types";
import { AnnouncementCard } from "@/features/announcements/components/AnnouncementCard";
import { AnnouncementComposer } from "@/features/announcements/components/AnnouncementComposer";
import { syncDueAnnouncements } from "@/features/announcements/sync";

export default async function AnnouncementsPage() {
  const session = await requireAuth();
  const { organization } = session;

  if (!hasPermission(session.permissions, PERMISSIONS.ANNOUNCEMENTS_VIEW)) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Announcements</h1>
        <p className="text-sm text-muted-foreground">You do not have access to announcements.</p>
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Announcements</h1>
        <p className="text-sm text-muted-foreground">No active organization workspace found.</p>
      </div>
    );
  }

  await syncDueAnnouncements();

  const supabase = createClient();
  const canManage = hasPermission(session.permissions, PERMISSIONS.ANNOUNCEMENTS_CREATE);

  const { data: announcementRows } = await supabase
    .from("announcements")
    .select("*")
    .eq("organization_id", organization.id)
    .order("created_at", { ascending: false });
  const announcements = (announcementRows as Announcement[] | null) ?? [];

  const { data: departmentRows } = await supabase
    .from("departments")
    .select("*")
    .eq("organization_id", organization.id)
    .eq("status", "active")
    .order("name", { ascending: true });
  const departments = (departmentRows as Department[] | null) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Announcements</h1>
        <p className="text-sm text-muted-foreground">
          Company broadcasts, news, and targeted departmental announcements.
        </p>
      </div>

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Draft an announcement</CardTitle>
            <CardDescription>
              Target the whole company, a department, or selected roles. Critical broadcasts also send an alert.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AnnouncementComposer departments={departments} />
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {announcements.length === 0 ? (
          <p className="text-sm text-muted-foreground">No announcements are available yet.</p>
        ) : (
          announcements.map((announcement) => (
            <AnnouncementCard
              key={announcement.id}
              announcement={announcement}
              departmentName={departments.find((department) => department.id === announcement.department_id)?.name}
              canManage={canManage}
            />
          ))
        )}
      </div>
    </div>
  );
}
