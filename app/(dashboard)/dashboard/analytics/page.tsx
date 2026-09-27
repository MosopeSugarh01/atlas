import { requireAuth } from "@/lib/auth/server";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BarChart3, CheckCircle2 } from "lucide-react";

export default async function AnalyticsPage() {
  const session = await requireAuth();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Analytics & Reports
          </h1>
          <p className="text-sm text-muted-foreground">
            Operational HR analytics, headcount demographics, and absence trends.
          </p>
        </div>
        <Badge variant="outline">HR / Admin Scope</Badge>
      </div>

      <Card className="border-dashed">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto rounded-full bg-primary/10 p-3 text-primary w-fit mb-2">
            <BarChart3 className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg">Analytics Foundation Active</CardTitle>
          <CardDescription className="max-w-md mx-auto">
            Protected server-side authorization ensures only HR Admins and Org Admins have access to organization-wide metrics.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center pt-2">
          <div className="inline-flex items-center space-x-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>Operational reporting & chart visualizations will be activated in Phase 9</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
