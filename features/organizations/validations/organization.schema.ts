import { z } from "zod";

export const updateOrganizationSchema = z.object({
  name: z
    .string({ required_error: "Organization name is required." })
    .trim()
    .min(2, "Organization name must be at least 2 characters.")
    .max(100, "Organization name must not exceed 100 characters."),
  industry: z.string().trim().max(100, "Industry must not exceed 100 characters.").optional().nullable(),
  country: z.string().trim().max(100, "Country must not exceed 100 characters.").optional().nullable(),
  timezone: z
    .string({ required_error: "Timezone is required." })
    .trim()
    .min(1, "Timezone is required.")
    .default("Africa/Lagos"),
  logo_url: z
    .string()
    .trim()
    .url("Please enter a valid URL.")
    .optional()
    .nullable()
    .or(z.literal("")),
});

export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
