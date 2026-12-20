"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { reindexKnowledgeAction } from "../actions/assistant.actions";

export function ReindexKnowledgeButton() {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await reindexKnowledgeAction();
          if (result.success) toast.success(result.message);
          else toast.error(result.message);
        })
      }
    >
      Index documents
    </Button>
  );
}
