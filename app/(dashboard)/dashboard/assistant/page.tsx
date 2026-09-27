import { requireAuth } from "@/lib/auth/server";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bot, Sparkles, Shield, CheckCircle2 } from "lucide-react";

export default async function AssistantPage() {
  const session = await requireAuth();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center space-x-2">
            <span>Ask Atlas AI Assistant</span>
            <Sparkles className="h-5 w-5 text-primary" />
          </h1>
          <p className="text-sm text-muted-foreground">
            Permission-aware AI assistant grounded in authorized company policies and workflows.
          </p>
        </div>
        <Badge variant="info">Phase 7 Module</Badge>
      </div>

      <Card className="border-dashed">
        <CardHeader className="text-center pb-2">
          <div className="mx-auto rounded-full bg-primary/10 p-3 text-primary w-fit mb-2">
            <Bot className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg">AI Assistant Guardrail Foundation Active</CardTitle>
          <CardDescription className="max-w-md mx-auto">
            Security requirements (SEC-006, SEC-007, SEC-008) are defined: RAG retrieval will inherit the requesting user&apos;s token and permissions with zero raw database execution.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center pt-2 space-y-2">
          <div className="inline-flex items-center space-x-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>Permission filter injection & pgvector embedding pipeline will be activated in Phase 7</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
