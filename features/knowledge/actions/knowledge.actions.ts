"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAuth, requirePermission } from "@/lib/auth/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { ActionResult } from "@/types/auth.types";
import { hasPermission } from "@/lib/permissions/rbac";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";
import {
  KNOWLEDGE_DOCUMENT_BUCKET,
  knowledgeDocumentPath,
  validateKnowledgeDocumentFile,
} from "../files";
import {
  knowledgeDocumentIdSchema,
  knowledgeDocumentMetaSchema,
} from "../validations/knowledge.schema";
import { indexKnowledgeDocument } from "@/features/assistant/index-document";

function fieldErrorsFrom(error: { errors: { path: (string | number)[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  error.errors.forEach((err) => {
    if (err.path[0] !== undefined) fieldErrors[err.path[0].toString()] = err.message;
  });
  return fieldErrors;
}

function refreshKnowledge() {
  revalidatePath("/dashboard/documents");
  revalidatePath("/dashboard");
}

function knowledgeErrorMessage(error: { message?: string } | null, fallback: string) {
  const message = error?.message ?? "";
  if (message.includes("department is required")) return "Choose a department for this document.";
  if (message.includes("valid role")) return "Choose at least one role.";
  if (message.includes("title and category")) return "Title and category are required.";
  return sanitizeErrorMessage(error) || fallback;
}

function metaFromForm(formData: FormData) {
  return {
    title: String(formData.get("title") ?? ""),
    category: String(formData.get("category") ?? ""),
    access_level: String(formData.get("access_level") ?? ""),
    department_id: String(formData.get("department_id") ?? ""),
    allowed_roles: formData.getAll("allowed_roles").map(String),
  };
}

async function storeVersion(input: {
  organizationId: string;
  documentId: string;
  version: number;
  file: File;
}): Promise<ActionResult> {
  const validation = validateKnowledgeDocumentFile({
    name: input.file.name,
    size: input.file.size,
    type: input.file.type,
  });
  if (!validation.ok) {
    return { success: false, message: validation.message };
  }

  const path = knowledgeDocumentPath({
    organizationId: input.organizationId,
    documentId: input.documentId,
    version: input.version,
    fileName: input.file.name,
    nonce: crypto.randomUUID(),
  });

  const supabase = createClient();
  const { error: uploadError } = await supabase.storage
    .from(KNOWLEDGE_DOCUMENT_BUCKET)
    .upload(path, input.file, { contentType: validation.contentType, upsert: false });
  if (uploadError) {
    return { success: false, message: "The document file could not be uploaded." };
  }

  const { error: versionError } = await (supabase.rpc as any)("add_knowledge_document_version", {
    p_document_id: input.documentId,
    p_storage_path: path,
    p_file_name: input.file.name,
    p_file_size: input.file.size,
    p_content_type: validation.contentType,
  });
  if (versionError) {
    await supabase.storage.from(KNOWLEDGE_DOCUMENT_BUCKET).remove([path]);
    return { success: false, message: knowledgeErrorMessage(versionError, "The document version could not be saved.") };
  }

  return { success: true };
}

export async function uploadKnowledgeDocumentAction(formData: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission(PERMISSIONS.DOCUMENTS_CREATE);
    if (!session.organization?.id) {
      return { success: false, message: "No active organization found." };
    }

    const parsed = knowledgeDocumentMetaSchema.safeParse(metaFromForm(formData));
    if (!parsed.success) {
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors: fieldErrorsFrom(parsed.error),
      };
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { success: false, message: "Choose a file to upload." };
    }
    const validation = validateKnowledgeDocumentFile({ name: file.name, size: file.size, type: file.type });
    if (!validation.ok) {
      return { success: false, message: validation.message };
    }

    const supabase = createClient();
    const { data, error } = await (supabase.rpc as any)("create_knowledge_document", {
      p_title: parsed.data.title,
      p_category: parsed.data.category,
      p_access_level: parsed.data.access_level,
      p_department_id: parsed.data.department_id || null,
      p_allowed_roles: parsed.data.allowed_roles ?? [],
    });
    if (error || !data) {
      return { success: false, message: knowledgeErrorMessage(error, "The document could not be created.") };
    }

    const stored = await storeVersion({
      organizationId: session.organization.id,
      documentId: data as string,
      version: 1,
      file,
    });
    if (!stored.success) {
      await (supabase.rpc as any)("archive_knowledge_document", { p_document_id: data });
      return { success: false, message: stored.message ?? "The document file could not be uploaded." };
    }

    await indexKnowledgeDocument(data as string);
    refreshKnowledge();
    return { success: true, data: { id: data as string }, message: "Document uploaded." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The document could not be uploaded." };
  }
}

export async function uploadKnowledgeDocumentVersionAction(formData: FormData): Promise<ActionResult> {
  try {
    const session = await requirePermission(PERMISSIONS.DOCUMENTS_CREATE);
    if (!session.organization?.id) {
      return { success: false, message: "No active organization found." };
    }

    const parsed = knowledgeDocumentIdSchema.safeParse({
      document_id: String(formData.get("document_id") ?? ""),
    });
    const file = formData.get("file");
    if (!parsed.success || !(file instanceof File)) {
      return { success: false, message: "Choose a file to upload." };
    }

    const supabase = createClient();
    const { data: document, error } = await (supabase.from("knowledge_documents") as any)
      .select("id, current_version, status")
      .eq("id", parsed.data.document_id)
      .eq("organization_id", session.organization.id)
      .maybeSingle();
    if (error || !document || document.status !== "active") {
      return { success: false, message: "That document was not found." };
    }

    const stored = await storeVersion({
      organizationId: session.organization.id,
      documentId: document.id as string,
      version: Number(document.current_version) + 1,
      file,
    });
    if (!stored.success) return stored;

    await indexKnowledgeDocument(document.id as string);
    refreshKnowledge();
    return { success: true, message: "New version uploaded." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The new version could not be uploaded." };
  }
}

export async function archiveKnowledgeDocumentAction(rawData: unknown): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.DOCUMENTS_MANAGE);
    const parsed = knowledgeDocumentIdSchema.safeParse(rawData);
    if (!parsed.success) {
      return { success: false, message: "That document was not found." };
    }

    const supabase = createClient();
    const { error } = await (supabase.rpc as any)("archive_knowledge_document", {
      p_document_id: parsed.data.document_id,
    });
    if (error) {
      return { success: false, message: knowledgeErrorMessage(error, "The document could not be archived.") };
    }

    await indexKnowledgeDocument(parsed.data.document_id);
    refreshKnowledge();
    return { success: true, message: "Document archived." };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The document could not be archived." };
  }
}

export async function knowledgeDocumentUrlAction(rawData: unknown): Promise<ActionResult<{ url: string }>> {
  try {
    const session = await requireAuth();
    if (!hasPermission(session.permissions, PERMISSIONS.DOCUMENTS_VIEW) || !session.organization?.id) {
      return { success: false, message: "You cannot open this document." };
    }

    const versionId =
      typeof rawData === "string" ? rawData : (rawData as { version_id?: string })?.version_id;
    if (!versionId) {
      return { success: false, message: "That document version was not found." };
    }

    const supabase = createClient();
    const { data: version } = await (supabase.from("knowledge_document_versions") as any)
      .select("storage_path, document_id")
      .eq("id", versionId)
      .eq("organization_id", session.organization.id)
      .maybeSingle();
    if (!version?.storage_path) {
      return { success: false, message: "That document version was not found." };
    }

    const canManage = hasPermission(session.permissions, PERMISSIONS.DOCUMENTS_MANAGE);
    const { data: document } = await (supabase.from("knowledge_documents") as any)
      .select("id, status, current_version_id")
      .eq("id", version.document_id)
      .maybeSingle();
    if (!document) {
      return { success: false, message: "That document was not found." };
    }
    if (!canManage && (document.status !== "active" || document.current_version_id !== versionId)) {
      return { success: false, message: "You can open only the current version of this document." };
    }

    const { data, error } = await supabase.storage
      .from(KNOWLEDGE_DOCUMENT_BUCKET)
      .createSignedUrl(version.storage_path as string, 60);
    if (error || !data?.signedUrl) {
      return { success: false, message: "The document could not be opened." };
    }

    return { success: true, data: { url: data.signedUrl } };
  } catch (error) {
    rethrowIfRedirect(error);
    return { success: false, message: "The document could not be opened." };
  }
}
