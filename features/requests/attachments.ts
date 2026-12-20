export const HR_REQUEST_ATTACHMENT_BUCKET = "hr-request-attachments";
export const HR_REQUEST_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const HR_REQUEST_ATTACHMENT_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

const EXTENSIONS: Record<string, (typeof HR_REQUEST_ATTACHMENT_MIME_TYPES)[number]> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function hrRequestAttachmentContentType(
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

export function validateHrRequestAttachment(file: {
  name: string;
  size: number;
  type?: string | null;
}): { ok: true; contentType: string } | { ok: false; message: string } {
  if (!file.name || file.size <= 0) {
    return { ok: false, message: "Choose a file to attach." };
  }
  if (file.size > HR_REQUEST_ATTACHMENT_MAX_BYTES) {
    return { ok: false, message: "Attachments must be 10 MB or smaller." };
  }
  const contentType = hrRequestAttachmentContentType(file.name, file.type);
  if (!contentType) {
    return { ok: false, message: "Attach a PDF, Word document, or image." };
  }
  return { ok: true, contentType };
}

export function safeHrRequestFileName(fileName: string): string {
  const trimmed = fileName.trim().replace(/[/\\]/g, "-");
  const cleaned = trimmed.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-");
  return cleaned.slice(0, 120) || "attachment";
}

export function hrRequestAttachmentPath(input: {
  organizationId: string;
  employeeId: string;
  requestId: string;
  fileName: string;
  nonce: string;
}): string {
  return `${input.organizationId}/${input.employeeId}/${input.requestId}/${input.nonce}-${safeHrRequestFileName(input.fileName)}`;
}
