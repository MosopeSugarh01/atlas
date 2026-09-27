import { requireAuth } from "@/lib/auth/server";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LifeBuoy, CheckCircle2 } from "lucide-react";

export default async function RequestsPage() {
  const session = await requireAuth();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">HR Requests</h1>
          <p className="text-sm text-muted-foreground">
            Employee service inquiries, letter generation, and ticketing queue.
          </p>
        </div>
        <Badge variant="outline">Phase 5 Module</Badge>
      </div>

      <Card className="border-dashed">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto rounded-full bg-primary/10 p-3 text-primary w-fit mb-2">
            <LifeBuoy className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg">HR Service Desk Foundation Active</CardTitle>
          <CardDescription className="max-w-md mx-auto">
            Permissions (<code className="text-xs bg-muted px-1 py-0.5 rounded font-mono">requests.view</code>, <code className="text-xs bg-muted px-1 py-0.5 rounded font-mono">requests.create</code>, <code className="text-xs bg-muted px-1 py-0.5 rounded font-mono">requests.manage</code>) are initialized across all 4 user roles.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center pt-2">
          <div className="inline-flex items-center space-x-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>Ticket assignment & status workflow will be implemented in Phase 5</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
