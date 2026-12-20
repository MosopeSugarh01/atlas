"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { ActionResult } from "@/types/auth.types";
import { Organization } from "@/types/database.types";
import { updateOrganizationSchema } from "../validations/organization.schema";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";

export async function updateOrganizationAction(
  rawData: unknown
): Promise<ActionResult<Organization>> {
  try {
    const session = await requirePermission(PERMISSIONS.ORGANIZATION_MANAGE);

    if (!session.organization?.id) {
      return {
        success: false,
        message: "No active organization found for this account.",
      };
    }

    const parseResult = updateOrganizationSchema.safeParse(rawData);
    if (!parseResult.success) {
      const fieldErrors: Record<string, string> = {};
      parseResult.error.errors.forEach((err) => {
        if (err.path[0]) {
          fieldErrors[err.path[0].toString()] = err.message;
        }
      });
      return {
        success: false,
        message: "Please correct the errors in the form.",
        fieldErrors,
      };
    }

    const { name, industry, country, timezone, logo_url } = parseResult.data;

    const supabase = createClient();
    const { data: updatedOrg, error: updateError } = await (supabase.from("organizations") as any)
      .update({
        name,
        industry: industry || null,
        country: country || null,
        timezone,
        logo_url: logo_url || null,
      })
      .eq("id", session.organization.id)
      .select("*")
      .single();

    if (updateError) {
      console.error("[updateOrganizationAction error]:", updateError);
      return {
        success: false,
        message: sanitizeErrorMessage(updateError),
      };
    }

    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Organization profile updated successfully.",
      data: updatedOrg as Organization,
    };
  } catch (error) {
    rethrowIfRedirect(error);
    console.error("[updateOrganizationAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}
