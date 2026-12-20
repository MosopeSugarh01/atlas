export const KNOWLEDGE_DOCUMENT_BUCKET = "knowledge-documents";
export const KNOWLEDGE_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

export const KNOWLEDGE_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
] as const;

const EXTENSIONS: Record<string, (typeof KNOWLEDGE_DOCUMENT_MIME_TYPES)[number]> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
};

export function knowledgeDocumentContentType(
  fileName: string,
  reportedType: string | null | undefined
): string | null {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const fromExtension = EXTENSIONS[extension];
  if (!fromExtension) return null;
  if (!reportedType || reportedType === "application/octet-stream") return fromExtension;
  if (extension === "md" && (reportedType === "text/plain" || reportedType === "text/markdown")) {
    return "text/markdown";
  }
  if (reportedType !== fromExtension) return null;
  return fromExtension;
}

export function validateKnowledgeDocumentFile(file: {
  name: string;
  size: number;
  type?: string | null;
}): { ok: true; contentType: string } | { ok: false; message: string } {
  if (!file.name || file.size <= 0) {
    return { ok: false, message: "Choose a file to upload." };
  }
  if (file.size > KNOWLEDGE_DOCUMENT_MAX_BYTES) {
    return { ok: false, message: "Documents must be 10 MB or smaller." };
  }
  const contentType = knowledgeDocumentContentType(file.name, file.type);
  if (!contentType) {
    return { ok: false, message: "Upload a PDF, Word document, or text file." };
  }
  return { ok: true, contentType };
}

export function safeKnowledgeFileName(fileName: string): string {
  const trimmed = fileName.trim().replace(/[/\\]/g, "-");
  const cleaned = trimmed.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-");
  return cleaned.slice(0, 120) || "document";
}

export function knowledgeDocumentPath(input: {
  organizationId: string;
  documentId: string;
  version: number;
  fileName: string;
  nonce: string;
}): string {
  return `${input.organizationId}/${input.documentId}/${input.version}/${input.nonce}-${safeKnowledgeFileName(input.fileName)}`;
}
