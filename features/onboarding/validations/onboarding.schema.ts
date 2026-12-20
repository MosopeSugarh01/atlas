import { z } from "zod";

export const onboardingTemplateSchema = z.object({
  name: z.string().trim().min(1, "Template name is required.").max(120),
  description: z.string().trim().max(500).optional().or(z.literal("")),
});

export const onboardingTemplateItemSchema = z.object({
  title: z.string().trim().min(1, "Item title is required.").max(160),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  item_type: z.enum(["task", "document"]),
  required: z.boolean(),
});

export const saveOnboardingTemplateSchema = onboardingTemplateSchema.extend({
  template_id: z.string().uuid().optional(),
  items: z.array(onboardingTemplateItemSchema).min(1, "Add at least one checklist item."),
});

export const initiateOnboardingSchema = z.object({
  employee_id: z.string().uuid(),
  template_id: z.string().uuid(),
});

export const onboardingItemIdSchema = z.object({
  item_id: z.string().uuid(),
});

export const reviewOnboardingItemSchema = z.object({
  item_id: z.string().uuid(),
  decision: z.enum(["approved", "revision_requested"]),
  note: z.string().trim().max(500).optional().or(z.literal("")),
});

export const completeOnboardingSchema = z.object({
  assignment_id: z.string().uuid(),
});

export const reminderIdSchema = z.object({
  reminder_id: z.string().uuid(),
});
