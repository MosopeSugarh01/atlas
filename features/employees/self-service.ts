import { SelfServiceProfileInput } from "./validations/self-service.schema";

/** Columns written by the self-service action. Nothing else is included. */
export const SELF_SERVICE_UPDATE_FIELDS = [
  "phone",
  "address",
  "emergency_contact_name",
  "emergency_contact_phone",
] as const;

export type SelfServiceUpdate = {
  phone: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
};

export type SelfServiceView = "linked" | "unlinked";

type EqQuery<T> = {
  eq: (column: string, value: string) => T;
};

/**
 * Restrict an employees query to the signed-in user's own row in their
 * organization. Callers never pass an employee id.
 */
export function applyOwnEmployeeScope<T extends EqQuery<T>>(
  query: T,
  userId: string,
  organizationId: string
): T {
  return query.eq("user_id", userId).eq("organization_id", organizationId);
}

export function selfServiceView(employee: unknown): SelfServiceView {
  return employee ? "linked" : "unlinked";
}

function blankToNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function toSelfServiceUpdate(input: SelfServiceProfileInput): SelfServiceUpdate {
  return {
    phone: blankToNull(input.phone),
    address: blankToNull(input.address),
    emergency_contact_name: blankToNull(input.emergency_contact_name),
    emergency_contact_phone: blankToNull(input.emergency_contact_phone),
  };
}
