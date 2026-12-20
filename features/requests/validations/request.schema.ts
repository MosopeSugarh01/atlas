import { z } from "zod";

export const submitHrRequestSchema = z.object({
  category_id: z.string().uuid("Choose a category."),
  subject: z.string().trim().min(1, "Subject is required.").max(120),
  description: z.string().trim().min(1, "Description is required.").max(2000),
});

export const hrRequestIdSchema = z.object({
  request_id: z.string().uuid(),
});

export const saveHrRequestCategorySchema = z.object({
  category_id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Category name is required.").max(80),
});

export const categoryIdSchema = z.object({
  category_id: z.string().uuid(),
});

export const assignHrRequestSchema = z.object({
  request_id: z.string().uuid(),
  assignee_id: z.string().uuid("Choose an HR team member."),
});

export const updateHrRequestStatusSchema = z.object({
  request_id: z.string().uuid(),
  status: z.enum(["in_review", "processing", "completed", "rejected"]),
  resolution_notes: z.string().trim().max(1000).optional().or(z.literal("")),
});
