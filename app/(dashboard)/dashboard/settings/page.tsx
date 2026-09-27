import { requireAuth } from "@/lib/auth/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { hasPermission } from "@/lib/permissions/rbac";
import { OrganizationProfileForm } from "@/features/organizations/components/OrganizationProfileForm";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Shield, CheckCircle2 } from "lucide-react";

export default async function SettingsPage() {
  const session = await requireAuth();
  const { organization } = session;
  const canEdit = hasPermission(session.permissions, PERMISSIONS.ORGANIZATION_MANAGE);

  if (!organization) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Organization Settings
          </h1>
          <p className="text-sm text-muted-foreground">
            No active organization workspace associated with your account.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Organization Settings
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure company identity, regional timezone parameters, and workspace details.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          {canEdit ? (
            <Badge variant="default">Admin Access</Badge>
          ) : (
            <Badge variant="outline">Read Only</Badge>
          )}
        </div>
      </div>

      {/* Organization Profile Form */}
      <OrganizationProfileForm organization={organization} canEdit={canEdit} />

      {/* Security & Access Invariants Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center space-x-2">
            <Shield className="h-4 w-4 text-primary" />
            <span>Security & Data Isolation Baseline</span>
          </CardTitle>
          <CardDescription>
            Multi-tenant security parameters enforced for this workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
            <div className="flex items-center text-xs font-semibold text-emerald-600 gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              <span>Row-Level Security</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              PostgreSQL policies guarantee tenant isolation per organization ID.
            </p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
            <div className="flex items-center text-xs font-semibold text-emerald-600 gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              <span>Server-Side RBAC</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Granular permission keys enforced on server components and mutations.
            </p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
            <div className="flex items-center text-xs font-semibold text-emerald-600 gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              <span>Secure Session Tokens</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              HttpOnly SSR cookies with automatic middleware token rotation.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
