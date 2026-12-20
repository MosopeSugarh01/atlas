import { createClient } from "@/lib/supabase/server";
import { KNOWLEDGE_DOCUMENT_BUCKET } from "@/features/knowledge/files";
import type { KnowledgeDocument, KnowledgeDocumentVersion } from "@/types/database.types";
import { chunkKnowledgeText } from "./chunk";
import { extractKnowledgeText } from "./extract";
import { embedTexts } from "./provider";

export async function indexKnowledgeDocument(documentId: string) {
  const supabase = createClient();
  const { data: document } = await (supabase.from("knowledge_documents") as any)
    .select("*")
    .eq("id", documentId)
    .maybeSingle();
  const doc = document as KnowledgeDocument | null;
  if (!doc?.current_version_id) return { indexed: 0 };

  if (doc.status !== "active") {
    await (supabase.rpc as any)("replace_knowledge_chunks", { p_document_id: documentId, p_chunks: [] });
    return { indexed: 0 };
  }

  const { data: version } = await (supabase.from("knowledge_document_versions") as any)
    .select("*")
    .eq("id", doc.current_version_id)
    .maybeSingle();
  const current = version as KnowledgeDocumentVersion | null;
  if (!current) return { indexed: 0 };

  const { data: file, error } = await supabase.storage.from(KNOWLEDGE_DOCUMENT_BUCKET).download(current.storage_path);
  if (error || !file) {
    console.error("[assistant index download]", error?.message);
    return { indexed: 0 };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const text = await extractKnowledgeText({
    buffer,
    contentType: current.content_type,
    fileName: current.file_name,
  });
  const chunks = chunkKnowledgeText(text);
  const embeddings = chunks.length ? await embedTexts(chunks) : null;
  const payload = chunks.map((content_text, chunk_index) => ({
    chunk_index,
    content_text,
    embedding: embeddings?.[chunk_index] ?? null,
  }));

  const { data, error: indexError } = await (supabase.rpc as any)("replace_knowledge_chunks", {
    p_document_id: documentId,
    p_chunks: payload,
  });
  if (indexError) {
    console.error("[assistant index]", indexError.message);
    return { indexed: 0 };
  }
  return { indexed: Number(data ?? 0) };
}

export async function indexCurrentKnowledgeDocuments(organizationId: string) {
  const supabase = createClient();
  const { data } = await (supabase.from("knowledge_documents") as any)
    .select("id")
    .eq("organization_id", organizationId)
    .eq("status", "active");
  const documents = (data as { id: string }[] | null) ?? [];
  let indexed = 0;
  for (const document of documents) {
    const result = await indexKnowledgeDocument(document.id);
    indexed += result.indexed;
  }
  return indexed;
}
