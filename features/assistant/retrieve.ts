import { createClient } from "@/lib/supabase/server";
import { embedTexts } from "./provider";

export type RetrievedChunk = {
  chunk_id: string;
  document_id: string;
  title: string;
  content_text: string;
  score: number;
};

export async function retrieveAuthorizedChunks(query: string): Promise<RetrievedChunk[]> {
  const supabase = createClient();
  const embeddings = await embedTexts([query]);
  const embedding = embeddings?.[0] ?? null;
  const { data, error } = await (supabase.rpc as any)("match_knowledge_chunks", {
    p_query: query.slice(0, 200),
    p_embedding: embedding,
    p_match_count: 6,
  });
  if (error) {
    console.error("[assistant retrieve]", error.message);
    return [];
  }
  return ((data as RetrievedChunk[] | null) ?? []).filter((chunk) => chunk.content_text);
}

export function citationsFromChunks(chunks: RetrievedChunk[]) {
  const seen = new Set<string>();
  return chunks
    .filter((chunk) => {
      if (seen.has(chunk.document_id)) return false;
      seen.add(chunk.document_id);
      return true;
    })
    .map((chunk) => ({
      document_id: chunk.document_id,
      title: chunk.title,
      href: "/dashboard/documents",
    }));
}
