import { requireAuth } from "@/lib/auth/server";
import { formatFullName, formatRoleLabel } from "@/lib/utils/format";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatInitials } from "@/lib/utils/format";
import { Shield, Building2, Mail, Calendar, Key } from "lucide-react";

export default async function ProfilePage() {
  const session = await requireAuth();
  const { profile, role, organization } = session;
  const fullName = formatFullName(profile?.first_name, profile?.last_name);
  const initials = formatInitials(profile?.first_name, profile?.last_name);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">My Profile</h1>
        <p className="text-sm text-muted-foreground">
          View your personal profile and organization authorization details.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* User Card */}
        <Card className="md:col-span-1">
          <CardContent className="pt-6 flex flex-col items-center text-center">
            <Avatar className="h-20 w-20 border-2 border-primary/20">
              <AvatarImage src={profile?.avatar_url || ""} alt={fullName} />
              <AvatarFallback className="bg-primary/10 text-primary text-xl font-bold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <h3 className="mt-4 text-base font-bold text-foreground">{fullName}</h3>
            <p className="text-xs text-muted-foreground">{session.email}</p>
            <div className="mt-3">
              <Badge variant="secondary" className="text-xs">
                {formatRoleLabel(role)}
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Profile & Security Details */}
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Account & Organization Details</CardTitle>
            <CardDescription>Authentication and tenant identification</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg border p-3 bg-muted/20">
                <div className="flex items-center space-x-2 text-xs text-muted-foreground mb-1">
                  <Mail className="h-3.5 w-3.5" />
                  <span>Work Email</span>
                </div>
                <p className="text-sm font-semibold text-foreground truncate">{session.email}</p>
              </div>

              <div className="rounded-lg border p-3 bg-muted/20">
                <div className="flex items-center space-x-2 text-xs text-muted-foreground mb-1">
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Organization</span>
                </div>
                <p className="text-sm font-semibold text-foreground truncate">
                  {organization?.name || "Atlas Organization"}
                </p>
              </div>

              <div className="rounded-lg border p-3 bg-muted/20">
                <div className="flex items-center space-x-2 text-xs text-muted-foreground mb-1">
                  <Shield className="h-3.5 w-3.5" />
                  <span>System Role</span>
                </div>
                <p className="text-sm font-semibold text-foreground">
                  {formatRoleLabel(role)}
                </p>
              </div>

              <div className="rounded-lg border p-3 bg-muted/20">
                <div className="flex items-center space-x-2 text-xs text-muted-foreground mb-1">
                  <Key className="h-3.5 w-3.5" />
                  <span>Tenant ID</span>
                </div>
                <p className="text-xs font-mono text-muted-foreground truncate">
                  {organization?.id || "N/A"}
                </p>
              </div>
            </div>

            <div className="rounded-lg border p-4 bg-muted/10 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Granted Server Permissions ({session.permissions.length})
              </h4>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {session.permissions.map((perm) => (
                  <Badge key={perm} variant="outline" className="text-[11px] font-mono">
                    {perm}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
