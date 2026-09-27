import { requireAuth } from "@/lib/auth/server";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FileText, CheckCircle2 } from "lucide-react";

export default async function DocumentsPage() {
  const session = await requireAuth();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Documents & Knowledge
          </h1>
          <p className="text-sm text-muted-foreground">
            Centralized policy repository, employee handbooks, and knowledge documents.
          </p>
        </div>
        <Badge variant="outline">Phase 6 Module</Badge>
      </div>

      <Card className="border-dashed">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto rounded-full bg-primary/10 p-3 text-primary w-fit mb-2">
            <FileText className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg">Document Store Architecture Ready</CardTitle>
          <CardDescription className="max-w-md mx-auto">
            Supabase Storage configuration and access permission keys (<code className="text-xs bg-muted px-1 py-0.5 rounded font-mono">documents.view</code>, <code className="text-xs bg-muted px-1 py-0.5 rounded font-mono">documents.manage</code>) are in place.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center pt-2">
          <div className="inline-flex items-center space-x-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>Document versioning & policy upload pipelines will be implemented in Phase 6</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
