import { describe, expect, it } from "vitest";
import { knowledgeAccessLabel, knowledgeDocumentMatchesQuery } from "@/features/knowledge/access";
import {
  knowledgeDocumentPath,
  safeKnowledgeFileName,
  validateKnowledgeDocumentFile,
} from "@/features/knowledge/files";
import { knowledgeDocumentMetaSchema } from "@/features/knowledge/validations/knowledge.schema";

describe("knowledge document files", () => {
  it("accepts a PDF under the size limit", () => {
    expect(
      validateKnowledgeDocumentFile({
        name: "leave-policy.pdf",
        size: 2400,
        type: "application/pdf",
      })
    ).toEqual({ ok: true, contentType: "application/pdf" });
  });

  it("accepts markdown reported as plain text", () => {
    expect(
      validateKnowledgeDocumentFile({
        name: "handbook.md",
        size: 800,
        type: "text/plain",
      })
    ).toEqual({ ok: true, contentType: "text/markdown" });
  });

  it("rejects an unsupported file type", () => {
    expect(
      validateKnowledgeDocumentFile({
        name: "photo.png",
        size: 1200,
        type: "image/png",
      }).ok
    ).toBe(false);
  });

  it("builds a tenant-scoped version path", () => {
    expect(safeKnowledgeFileName("Leave Policy.pdf")).toBe("Leave-Policy.pdf");
    expect(
      knowledgeDocumentPath({
        organizationId: "org-1",
        documentId: "doc-1",
        version: 2,
        fileName: "Leave Policy.pdf",
        nonce: "abc",
      })
    ).toBe("org-1/doc-1/2/abc-Leave-Policy.pdf");
  });
});

describe("knowledge document access", () => {
  it("labels department and role access", () => {
    expect(knowledgeAccessLabel("department", "Engineering")).toBe("Department · Engineering");
    expect(knowledgeAccessLabel("role", null, ["manager", "hr_admin"])).toBe("Roles · Managers, HR admins");
    expect(knowledgeAccessLabel("hr")).toBe("HR only");
  });

  it("matches search text against title and category", () => {
    expect(knowledgeDocumentMatchesQuery("Annual Leave Policy", "Policy", "leave")).toBe(true);
    expect(knowledgeDocumentMatchesQuery("Annual Leave Policy", "Policy", "handbook")).toBe(false);
  });

  it("requires a department for department access", () => {
    expect(
      knowledgeDocumentMetaSchema.safeParse({
        title: "Engineering guide",
        category: "Handbook",
        access_level: "department",
      }).success
    ).toBe(false);
  });
});
