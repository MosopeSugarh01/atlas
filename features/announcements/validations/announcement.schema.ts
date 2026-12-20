import { z } from "zod";

const audienceType = z.enum(["organization", "department", "role"]);
const roleName = z.enum(["organization_admin", "hr_admin", "manager", "employee"]);
const priority = z.enum(["normal", "critical"]);

export const announcementDraftSchema = z
  .object({
    announcement_id: z.string().uuid().optional().or(z.literal("")),
    title: z.string().trim().min(1, "Title is required.").max(160),
    body: z.string().trim().min(1, "Message is required.").max(4000),
    audience_type: audienceType,
    department_id: z.string().uuid().optional().or(z.literal("")),
    allowed_roles: z.array(roleName).optional(),
    priority: priority.default("normal"),
    expires_at: z.string().optional().or(z.literal("")),
  })
  .superRefine((value, ctx) => {
    if (value.audience_type === "department" && !value.department_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["department_id"],
        message: "Choose a department.",
      });
    }
    if (value.audience_type === "role" && !(value.allowed_roles && value.allowed_roles.length > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allowed_roles"],
        message: "Choose at least one role.",
      });
    }
  });

export const announcementIdSchema = z.object({
  announcement_id: z.string().uuid(),
});

export const publishAnnouncementSchema = z.object({
  announcement_id: z.string().uuid(),
  publish_at: z.string().optional().or(z.literal("")),
});
