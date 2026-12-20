import { requireAuth } from "@/lib/auth/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { auditActionLabel, loadAuditLogs } from "@/features/audit/load";

export default async function AuditLogPage() {
  const session = await requireAuth();
  const { organization } = session;

  if (!hasPermission(session.permissions, PERMISSIONS.ORGANIZATION_MANAGE)) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
        <p className="text-sm text-muted-foreground">You do not have access to audit logs.</p>
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
        <p className="text-sm text-muted-foreground">No active organization workspace found.</p>
      </div>
    );
  }

  const logs = await loadAuditLogs(organization.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Audit Logs</h1>
        <p className="text-sm text-muted-foreground">
          Administrative updates, profile edits, leave approvals, and role changes.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent events</CardTitle>
          <CardDescription>Append-only history for {organization.name}.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No audit events recorded yet.</p>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold capitalize">{auditActionLabel(log.action)}</p>
                  <span className="text-xs text-muted-foreground">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {log.actorName} · {log.resource_target}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
