import { requireAuth } from "@/lib/auth/server";
import { hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";
import { Badge } from "@/components/ui/badge";
import { Sparkles } from "lucide-react";
import { AssistantChat } from "@/features/assistant/components/AssistantChat";
import { ReindexKnowledgeButton } from "@/features/assistant/components/ReindexKnowledgeButton";
import { loadAssistantSession } from "@/features/assistant/load";
import { aiProviderConfigured } from "@/features/assistant/provider";

export default async function AssistantPage() {
  const session = await requireAuth();
  const conversation = session.organization
    ? await loadAssistantSession(session.organization.id, session.id)
    : { sessionId: null, messages: [], pending: null };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center space-x-2">
            <span>Ask Atlas AI Assistant</span>
            <Sparkles className="h-5 w-5 text-primary" />
          </h1>
          <p className="text-sm text-muted-foreground">
            Permission-aware answers from authorized company documents, your own HR records, and role-specific chat help.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasPermission(session.permissions, PERMISSIONS.DOCUMENTS_CREATE) ? <ReindexKnowledgeButton /> : null}
          <Badge variant="info">{aiProviderConfigured() ? "Model connected" : "Grounded fallback"}</Badge>
        </div>
      </div>

      <AssistantChat
        sessionId={conversation.sessionId}
        messages={conversation.messages}
        pending={conversation.pending}
      />
    </div>
  );
}
