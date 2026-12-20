export const ONBOARDING_DOCUMENT_BUCKET = "onboarding-documents";
export const ONBOARDING_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

export const ONBOARDING_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

const EXTENSIONS: Record<string, (typeof ONBOARDING_DOCUMENT_MIME_TYPES)[number]> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function onboardingDocumentContentType(
  fileName: string,
  reportedType: string | null | undefined
): string | null {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const fromExtension = EXTENSIONS[extension];
  if (!fromExtension) return null;
  if (reportedType && reportedType !== "application/octet-stream" && reportedType !== fromExtension) {
    return null;
  }
  return fromExtension;
}

export function validateOnboardingDocument(file: {
  name: string;
  size: number;
  type?: string | null;
}): { ok: true; contentType: string } | { ok: false; message: string } {
  if (!file.name || file.size <= 0) {
    return { ok: false, message: "Choose a document to upload." };
  }
  if (file.size > ONBOARDING_DOCUMENT_MAX_BYTES) {
    return { ok: false, message: "Documents must be 10 MB or smaller." };
  }
  const contentType = onboardingDocumentContentType(file.name, file.type);
  if (!contentType) {
    return { ok: false, message: "Upload a PDF, Word document, or image." };
  }
  return { ok: true, contentType };
}

export function safeOnboardingFileName(fileName: string): string {
  const trimmed = fileName.trim().replace(/[/\\]/g, "-");
  const cleaned = trimmed.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-");
  return cleaned.slice(0, 120) || "document";
}

export function onboardingDocumentPath(input: {
  organizationId: string;
  employeeId: string;
  itemId: string;
  fileName: string;
  nonce: string;
}): string {
  return `${input.organizationId}/${input.employeeId}/${input.itemId}/${input.nonce}-${safeOnboardingFileName(input.fileName)}`;
}
