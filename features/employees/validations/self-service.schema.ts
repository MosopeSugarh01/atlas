import { z } from "zod";

/**
 * Self-service profile updates. Strict on purpose: any field outside the
 * approved personal whitelist is rejected rather than stripped.
 */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must not exceed ${max} characters.`)
    .optional()
    .nullable()
    .or(z.literal(""));

export const selfServiceProfileSchema = z
  .object({
    phone: optionalText(30, "Phone number"),
    address: optionalText(500, "Address"),
    emergency_contact_name: optionalText(100, "Emergency contact name"),
    emergency_contact_phone: optionalText(30, "Emergency contact phone"),
  })
  .strict();

export type SelfServiceProfileInput = z.infer<typeof selfServiceProfileSchema>;
