import { z } from "zod";

const accessLevel = z.enum(["organization", "department", "role", "hr"]);
const roleName = z.enum(["organization_admin", "hr_admin", "manager", "employee"]);

export const knowledgeDocumentMetaSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required.").max(160),
    category: z.string().trim().min(1, "Category is required.").max(80),
    access_level: accessLevel,
    department_id: z.string().uuid().optional().or(z.literal("")),
    allowed_roles: z.array(roleName).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.access_level === "department" && !value.department_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["department_id"],
        message: "Choose a department.",
      });
    }
    if (value.access_level === "role" && !(value.allowed_roles && value.allowed_roles.length > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allowed_roles"],
        message: "Choose at least one role.",
      });
    }
  });

export const knowledgeDocumentIdSchema = z.object({
  document_id: z.string().uuid(),
});

