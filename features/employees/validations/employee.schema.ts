import { z } from "zod";

export const createEmployeeSchema = z.object({
  employee_number: z
    .string({ required_error: "Employee number is required." })
    .trim()
    .min(1, "Employee number is required.")
    .max(50, "Employee number must not exceed 50 characters."),
  first_name: z
    .string({ required_error: "First name is required." })
    .trim()
    .min(1, "First name is required.")
    .max(50, "First name must not exceed 50 characters."),
  last_name: z
    .string({ required_error: "Last name is required." })
    .trim()
    .min(1, "Last name is required.")
    .max(50, "Last name must not exceed 50 characters."),
  email: z
    .string({ required_error: "Email is required." })
    .trim()
    .toLowerCase()
    .email("Please provide a valid email address."),
  phone: z.string().trim().max(30, "Phone number must not exceed 30 characters.").optional().nullable().or(z.literal("")),
  job_title: z.string().trim().max(100, "Job title must not exceed 100 characters.").optional().nullable().or(z.literal("")),
  department_id: z
    .string()
    .uuid("Invalid department selected.")
    .optional()
    .nullable()
    .or(z.literal("")),
  manager_id: z
    .string()
    .uuid("Invalid manager selected.")
    .optional()
    .nullable()
    .or(z.literal("")),
  employment_type: z
    .enum(["full_time", "part_time", "contract", "intern"])
    .default("full_time"),
  employment_status: z
    .enum(["invited", "onboarding", "active", "suspended", "offboarded"])
    .default("active"),
  start_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be in YYYY-MM-DD format.")
    .optional()
    .nullable()
    .or(z.literal("")),
});

export const updateEmployeeSchema = createEmployeeSchema.extend({
  id: z.string().uuid("Invalid employee ID."),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
