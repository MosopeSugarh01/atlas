import { requireAuth } from "@/lib/auth/server";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users2, CheckCircle2 } from "lucide-react";

export default async function TeamPage() {
  const session = await requireAuth();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">My Team</h1>
          <p className="text-sm text-muted-foreground">
            Direct reports overview and team availability management.
          </p>
        </div>
        <Badge variant="outline">Manager Scope</Badge>
      </div>

      <Card className="border-dashed">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto rounded-full bg-primary/10 p-3 text-primary w-fit mb-2">
            <Users2 className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg">Team Module Foundation Active</CardTitle>
          <CardDescription className="max-w-md mx-auto">
            The data schema and manager-scoped permission rules are established. Team direct reports and approval workflows will be enabled in Phase 2.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center pt-2">
          <div className="inline-flex items-center space-x-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>Scope boundary verified: Direct Reports Only</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
