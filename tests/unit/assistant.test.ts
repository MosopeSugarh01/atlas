import { describe, expect, it } from "vitest";
import { chunkKnowledgeText } from "@/features/assistant/chunk";
import {
  detectAssistantIntent,
  extractAnnouncementDraft,
  extractIsoDates,
} from "@/features/assistant/intent";
import { citationsFromChunks, type RetrievedChunk } from "@/features/assistant/retrieve";
import { eisenhowerHelp, groundedPolicyAnswer, pomodoroHelp } from "@/features/assistant/respond";
import { resolveRolePermissions, hasPermission } from "@/lib/permissions/rbac";
import { PERMISSIONS } from "@/types/permissions.types";

const chunks: RetrievedChunk[] = [
  {
    chunk_id: "1",
    document_id: "doc-1",
    title: "Annual Leave Policy",
    content_text: "Employees receive 20 days of annual leave.",
    score: 0.9,
  },
  {
    chunk_id: "2",
    document_id: "doc-1",
    title: "Annual Leave Policy",
    content_text: "Leave requests go to the direct manager.",
    score: 0.8,
  },
];

describe("assistant knowledge helpers", () => {
  it("chunks long policy text", () => {
    const chunksForText = chunkKnowledgeText("a".repeat(900), 800, 120);
    expect(chunksForText.length).toBeGreaterThan(1);
  });

  it("detects leave, announcement, and engagement intents", () => {
    expect(detectAssistantIntent("How many leave days do I have left?")).toBe("leave_balance");
    expect(detectAssistantIntent("Please request leave from 2026-12-28 to 2026-12-29")).toBe("leave_request");
    expect(detectAssistantIntent("Publish an announcement about Friday hours")).toBe("announcement");
    expect(detectAssistantIntent("Help me plan a Pomodoro")).toBe("pomodoro");
    expect(detectAssistantIntent("Sort this with an Eisenhower matrix")).toBe("eisenhower");
  });

  it("extracts dates and announcement drafts", () => {
    expect(extractIsoDates("from 2026-12-28 to 2026-12-29")).toEqual(["2026-12-28", "2026-12-29"]);
    expect(extractAnnouncementDraft("Publish an announcement: Office closed\nFriday is a holiday.").title).toBe(
      "Office closed"
    );
  });

  it("cites each source document once and refuses to invent policy", () => {
    expect(citationsFromChunks(chunks)).toEqual([
      { document_id: "doc-1", title: "Annual Leave Policy", href: "/dashboard/documents" },
    ]);
    expect(groundedPolicyAnswer([])).toContain("will not invent a policy");
    expect(groundedPolicyAnswer(chunks)).toContain("Annual Leave Policy");
  });

  it("keeps Pomodoro and Eisenhower help in chat", () => {
    expect(pomodoroHelp()).toContain("25 minutes");
    expect(eisenhowerHelp()).toContain("Urgent and important");
  });
});

describe("assistant action permissions", () => {
  it("lets only HR and organization admins prepare announcements", () => {
    expect(hasPermission(resolveRolePermissions("hr_admin"), PERMISSIONS.ANNOUNCEMENTS_CREATE)).toBe(true);
    expect(hasPermission(resolveRolePermissions("organization_admin"), PERMISSIONS.ANNOUNCEMENTS_CREATE)).toBe(true);
    expect(hasPermission(resolveRolePermissions("manager"), PERMISSIONS.ANNOUNCEMENTS_CREATE)).toBe(false);
    expect(hasPermission(resolveRolePermissions("employee"), PERMISSIONS.ANNOUNCEMENTS_CREATE)).toBe(false);
  });
});
