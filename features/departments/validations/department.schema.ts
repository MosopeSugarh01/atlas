import { z } from "zod";

export const createDepartmentSchema = z.object({
  name: z
    .string({ required_error: "Department name is required." })
    .trim()
    .min(2, "Department name must be at least 2 characters.")
    .max(100, "Department name must not exceed 100 characters."),
  description: z.string().trim().max(500, "Description must not exceed 500 characters.").optional().nullable(),
  department_head_id: z
    .string()
    .uuid("Invalid employee ID for department head.")
    .optional()
    .nullable()
    .or(z.literal("")),
});

export const updateDepartmentSchema = createDepartmentSchema.extend({
  id: z.string().uuid("Invalid department ID."),
  status: z.enum(["active", "archived"]).default("active"),
});

export const archiveDepartmentSchema = z.object({
  id: z.string().uuid("Invalid department ID."),
});

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
export type ArchiveDepartmentInput = z.infer<typeof archiveDepartmentSchema>;
