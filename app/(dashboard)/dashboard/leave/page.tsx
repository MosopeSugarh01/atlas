import { requireAuth } from "@/lib/auth/server";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, CheckCircle2 } from "lucide-react";

export default async function LeavePage() {
  const session = await requireAuth();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Leave Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Time-off policy configuration, leave balance tracking, and manager approvals.
          </p>
        </div>
        <Badge variant="outline">Phase 4 Module</Badge>
      </div>

      <Card className="border-dashed">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto rounded-full bg-primary/10 p-3 text-primary w-fit mb-2">
            <CalendarDays className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg">Leave Engine Foundation Active</CardTitle>
          <CardDescription className="max-w-md mx-auto">
            Granular leave permissions (<code className="text-xs bg-muted px-1 py-0.5 rounded font-mono">leave.view</code>, <code className="text-xs bg-muted px-1 py-0.5 rounded font-mono">leave.approve</code>, <code className="text-xs bg-muted px-1 py-0.5 rounded font-mono">leave.manage</code>) are configured in the RBAC engine.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center pt-2">
          <div className="inline-flex items-center space-x-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>Leave policy rules & accrual engine will be implemented in Phase 4</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
