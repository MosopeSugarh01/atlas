import { describe, expect, it } from "vitest";
import {
  announcementAudienceLabel,
  announcementPriorityLabel,
  announcementStatusLabel,
} from "@/features/announcements/access";
import { announcementDraftSchema } from "@/features/announcements/validations/announcement.schema";
import { sendResendEmail } from "@/features/notifications/email";

describe("announcement labels", () => {
  it("labels company, department, and role audiences", () => {
    expect(announcementAudienceLabel("organization")).toBe("Company-wide");
    expect(announcementAudienceLabel("department", "Engineering")).toBe("Department · Engineering");
    expect(announcementAudienceLabel("role", null, ["manager", "employee"])).toBe("Roles · Managers, Employees");
  });

  it("labels status and priority", () => {
    expect(announcementStatusLabel("scheduled")).toBe("Scheduled");
    expect(announcementPriorityLabel("critical")).toBe("Critical");
  });
});

describe("announcement drafts", () => {
  it("requires a department for department targeting", () => {
    expect(
      announcementDraftSchema.safeParse({
        title: "Office closed",
        body: "The office is closed on Friday.",
        audience_type: "department",
        priority: "normal",
      }).success
    ).toBe(false);
  });

  it("accepts a company-wide critical draft", () => {
    expect(
      announcementDraftSchema.safeParse({
        title: "Security notice",
        body: "Reset your password today.",
        audience_type: "organization",
        priority: "critical",
      }).success
    ).toBe(true);
  });
});

describe("transactional email", () => {
  it("skips sending when Resend is not configured", async () => {
    const previous = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    await expect(
      sendResendEmail({
        to: "john.doe@example.com",
        subject: "Leave request approved",
        text: "Your leave request was approved.",
      })
    ).resolves.toBe("skipped");
    if (previous === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = previous;
    }
  });
});
