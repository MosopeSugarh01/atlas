import { z } from "zod";

export const saveLeaveTypeSchema = z.object({
  leave_type_id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Leave type name is required.").max(80),
  annual_days: z.coerce.number().int().min(0, "Annual days must be zero or more.").max(366),
  carries_over: z.boolean(),
  max_carry_over: z.coerce.number().int().min(0).max(366),
  requires_approval: z.boolean(),
});

export const leaveTypeIdSchema = z.object({
  leave_type_id: z.string().uuid(),
});

export const saveLeaveHolidaySchema = z.object({
  holiday_id: z.string().uuid().optional(),
  holiday_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a holiday date."),
  name: z.string().trim().min(1, "Holiday name is required.").max(80),
});

export const holidayIdSchema = z.object({
  holiday_id: z.string().uuid(),
});

export const submitLeaveRequestSchema = z.object({
  leave_type_id: z.string().uuid("Choose a leave type."),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date."),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an end date."),
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

export const leaveRequestIdSchema = z.object({
  request_id: z.string().uuid(),
});

export const reviewLeaveRequestSchema = z.object({
  request_id: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
  comment: z.string().trim().max(500).optional().or(z.literal("")),
});
