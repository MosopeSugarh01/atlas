"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { KnowledgeDocument, KnowledgeDocumentVersion } from "@/types/database.types";
import { knowledgeAccessLabel } from "../access";
import {
  archiveKnowledgeDocumentAction,
  knowledgeDocumentUrlAction,
  uploadKnowledgeDocumentVersionAction,
} from "../actions/knowledge.actions";

export function KnowledgeDocumentCard({
  document,
  versions,
  departmentName,
  ownerName,
  canManage,
}: {
  document: KnowledgeDocument;
  versions: KnowledgeDocumentVersion[];
  departmentName?: string | null;
  ownerName?: string | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const versionInputRef = useRef<HTMLInputElement>(null);
  const current = versions.find((version) => version.id === document.current_version_id) ?? versions[0];

  async function openVersion(versionId: string) {
    const result = await knowledgeDocumentUrlAction({ version_id: versionId });
    if (!result.success || !result.data?.url) {
      toast.error(result.message ?? "The document could not be opened.");
      return;
    }
    window.open(result.data.url, "_blank", "noopener,noreferrer");
  }

  async function uploadVersion(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    const formData = new FormData();
    formData.set("document_id", document.id);
    formData.set("file", file);
    const result = await uploadKnowledgeDocumentVersionAction(formData);
    setBusy(false);
    if (!result.success) toast.error(result.message ?? "The new version could not be uploaded.");
    else {
      toast.success(result.message ?? "New version uploaded.");
      if (versionInputRef.current) versionInputRef.current.value = "";
      router.refresh();
    }
  }

  async function archive() {
    setBusy(true);
    const result = await archiveKnowledgeDocumentAction({ document_id: document.id });
    setBusy(false);
    if (!result.success) toast.error(result.message ?? "The document could not be archived.");
    else {
      toast.success(result.message ?? "Document archived.");
      router.refresh();
    }
  }

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{document.title}</p>
          <p className="text-xs text-muted-foreground">
            {document.category}
            {` · Version ${document.current_version || "—"}`}
            {ownerName ? ` · ${ownerName}` : ""}
            {` · ${knowledgeAccessLabel(document.access_level, departmentName, document.allowed_roles)}`}
          </p>
        </div>
        <Badge variant={document.status === "archived" ? "outline" : "success"}>
          {document.status === "archived" ? "Archived" : "Active"}
        </Badge>
      </div>
      {current && (
        <Button size="sm" variant="outline" onClick={() => openVersion(current.id)}>
          Open {current.file_name}
        </Button>
      )}
      {canManage && versions.length > 0 && (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {versions.map((version) => (
            <li key={version.id}>
              <button type="button" className="underline-offset-2 hover:underline" onClick={() => openVersion(version.id)}>
                Version {version.version_number} · {version.file_name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {canManage && document.status === "active" && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            ref={versionInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.txt,.md"
            disabled={busy}
            onChange={(event) => uploadVersion(event.target.files?.[0])}
          />
          <Button size="sm" variant="outline" disabled={busy} onClick={archive}>
            Archive
          </Button>
        </div>
      )}
    </div>
  );
}

export function KnowledgeSearch({ defaultQuery }: { defaultQuery: string }) {
  return (
    <form className="flex gap-2" action="/dashboard/documents">
      <Input name="q" placeholder="Search documents" defaultValue={defaultQuery} />
      <Button type="submit" variant="outline">
        Search
      </Button>
    </form>
  );
}
