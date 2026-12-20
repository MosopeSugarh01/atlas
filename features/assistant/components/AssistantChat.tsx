"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  confirmAssistantAction,
  sendAssistantMessageAction,
} from "../actions/assistant.actions";
import type { AssistantMessage, PendingAssistantAction } from "../load";

export function AssistantChat({
  sessionId,
  messages,
  pending,
}: {
  sessionId: string | null;
  messages: AssistantMessage[];
  pending: PendingAssistantAction | null;
}) {
  const [draft, setDraft] = useState("");
  const [isPending, startTransition] = useTransition();

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conversation</CardTitle>
          <CardDescription>
            Ask about authorized policies, your leave balance, or role-specific help. Record-changing actions wait for your confirmation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Try “What is our leave policy?”, “How many leave days do I have left?”, or “Help me plan a Pomodoro.”
            </p>
          ) : (
            messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.role === "user"
                    ? "ml-8 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                    : "mr-8 rounded-lg border bg-muted/20 px-3 py-2 text-sm"
                }
              >
                <p className="whitespace-pre-wrap">{message.content}</p>
                {message.citations.length > 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Sources: {message.citations.map((citation) => citation.title).join(", ")}
                  </p>
                ) : null}
              </div>
            ))
          )}

          {pending ? (
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
              <p className="text-sm font-medium">Confirm this action before Atlas changes any records.</p>
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await confirmAssistantAction({ actionId: pending.id, decision: "confirmed" });
                      if (!result.success) toast.error(result.message);
                    })
                  }
                >
                  Confirm
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await confirmAssistantAction({ actionId: pending.id, decision: "cancelled" });
                      if (!result.success) toast.error(result.message);
                    })
                  }
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}

          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const message = draft.trim();
              if (!message) return;
              startTransition(async () => {
                const result = await sendAssistantMessageAction({ message, sessionId });
                if (!result.success) {
                  toast.error(result.message);
                  return;
                }
                setDraft("");
              });
            }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask Atlas"
              className="min-h-[72px] flex-1 rounded-md border bg-background px-3 py-2 text-sm"
              disabled={isPending}
            />
            <Button type="submit" disabled={isPending || !draft.trim()}>
              Send
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
