import { describe, expect, it } from "vitest";
import {
  canMarkOnboardingComplete,
  onboardingProgressPercent,
  outstandingOnboardingItems,
  requiredOnboardingItemsOpen,
} from "@/features/onboarding/progress";
import {
  onboardingDocumentPath,
  safeOnboardingFileName,
  validateOnboardingDocument,
} from "@/features/onboarding/documents";
import { onboardingReminderDue, onboardingReminderMessage } from "@/features/onboarding/reminders";
import { saveOnboardingTemplateSchema } from "@/features/onboarding/validations/onboarding.schema";

const items = [
  { item_type: "task" as const, status: "completed" as const, required: true },
  { item_type: "document" as const, status: "submitted" as const, required: true },
  { item_type: "task" as const, status: "pending" as const, required: false },
];

describe("onboarding progress", () => {
  it("counts completed tasks and approved documents", () => {
    expect(onboardingProgressPercent(items)).toBe(33);
    expect(outstandingOnboardingItems(items)).toBe(2);
    expect(requiredOnboardingItemsOpen(items)).toBe(1);
  });

  it("lets HR complete onboarding only when required items are done", () => {
    expect(
      canMarkOnboardingComplete({
        assignmentStatus: "in_progress",
        employmentStatus: "onboarding",
        items,
      })
    ).toBe(false);

    expect(
      canMarkOnboardingComplete({
        assignmentStatus: "in_progress",
        employmentStatus: "onboarding",
        items: [
          { item_type: "task", status: "completed", required: true },
          { item_type: "document", status: "approved", required: true },
          { item_type: "task", status: "pending", required: false },
        ],
      })
    ).toBe(true);
  });
});

describe("onboarding documents", () => {
  it("accepts a PDF within the size limit", () => {
    expect(
      validateOnboardingDocument({ name: "id.pdf", size: 1200, type: "application/pdf" })
    ).toEqual({ ok: true, contentType: "application/pdf" });
  });

  it("rejects oversized or unexpected files", () => {
    expect(validateOnboardingDocument({ name: "id.pdf", size: 11 * 1024 * 1024, type: "application/pdf" }).ok).toBe(false);
    expect(validateOnboardingDocument({ name: "notes.exe", size: 100, type: "application/octet-stream" }).ok).toBe(false);
  });

  it("builds a tenant-scoped storage path", () => {
    expect(safeOnboardingFileName("../ID Card.pdf")).toBe("..-ID-Card.pdf");
    expect(
      onboardingDocumentPath({
        organizationId: "org",
        employeeId: "emp",
        itemId: "item",
        fileName: "ID Card.pdf",
        nonce: "abc",
      })
    ).toBe("org/emp/item/abc-ID-Card.pdf");
  });
});

describe("onboarding reminders", () => {
  it("is due when items remain and the last reminder is older than three days", () => {
    const now = new Date("2026-12-20T00:00:00Z");
    expect(
      onboardingReminderDue({
        assignmentStatus: "in_progress",
        outstandingCount: 2,
        lastRemindedAt: null,
        now,
      })
    ).toBe(true);
    expect(
      onboardingReminderDue({
        assignmentStatus: "in_progress",
        outstandingCount: 2,
        lastRemindedAt: "2026-12-18T00:00:00Z",
        now,
      })
    ).toBe(false);
    expect(onboardingReminderMessage(2)).toBe("You have 2 outstanding onboarding items.");
  });
});

describe("onboarding template validation", () => {
  it("requires a name and at least one item", () => {
    expect(saveOnboardingTemplateSchema.safeParse({ name: "", items: [] }).success).toBe(false);
    expect(
      saveOnboardingTemplateSchema.safeParse({
        name: "New hire",
        items: [{ title: "Read handbook", item_type: "task", required: true }],
      }).success
    ).toBe(true);
  });
});
