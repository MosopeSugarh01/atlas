import { describe, expect, it } from "vitest";
import {
  hrRequestAttachmentPath,
  safeHrRequestFileName,
  validateHrRequestAttachment,
} from "@/features/requests/attachments";
import { isHrRequestOpen, nextHrRequestStatuses } from "@/features/requests/status";
import { submitHrRequestSchema, updateHrRequestStatusSchema } from "@/features/requests/validations/request.schema";

describe("HR request status flow", () => {
  it("allows only the next queue status or a rejection", () => {
    expect(nextHrRequestStatuses("pending")).toEqual(["in_review", "rejected"]);
    expect(nextHrRequestStatuses("in_review")).toEqual(["processing", "rejected"]);
    expect(nextHrRequestStatuses("processing")).toEqual(["completed", "rejected"]);
    expect(nextHrRequestStatuses("completed")).toEqual([]);
  });

  it("treats completed and rejected tickets as closed", () => {
    expect(isHrRequestOpen("pending")).toBe(true);
    expect(isHrRequestOpen("completed")).toBe(false);
    expect(isHrRequestOpen("rejected")).toBe(false);
  });
});

describe("HR request attachments", () => {
  it("accepts a PDF under the size limit", () => {
    expect(
      validateHrRequestAttachment({
        name: "letter.pdf",
        size: 1200,
        type: "application/pdf",
      })
    ).toEqual({ ok: true, contentType: "application/pdf" });
  });

  it("rejects an unsupported file type", () => {
    expect(
      validateHrRequestAttachment({
        name: "notes.txt",
        size: 1200,
        type: "text/plain",
      }).ok
    ).toBe(false);
  });

  it("builds a tenant-scoped attachment path", () => {
    expect(safeHrRequestFileName("Offer Letter.pdf")).toBe("Offer-Letter.pdf");
    expect(
      hrRequestAttachmentPath({
        organizationId: "org-1",
        employeeId: "emp-1",
        requestId: "req-1",
        fileName: "Offer Letter.pdf",
        nonce: "abc",
      })
    ).toBe("org-1/emp-1/req-1/abc-Offer-Letter.pdf");
  });
});

describe("HR request validation", () => {
  it("requires a category, subject, and description", () => {
    expect(
      submitHrRequestSchema.safeParse({
        category_id: "not-a-uuid",
        subject: "",
        description: "Need a letter",
      }).success
    ).toBe(false);
  });

  it("accepts a completed status update", () => {
    expect(
      updateHrRequestStatusSchema.safeParse({
        request_id: "11111111-1111-4111-8111-111111111111",
        status: "completed",
        resolution_notes: "Letter issued",
      }).success
    ).toBe(true);
  });
});
