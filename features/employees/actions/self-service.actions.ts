"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth/server";
import { ActionResult } from "@/types/auth.types";
import { Employee } from "@/types/database.types";
import { selfServiceProfileSchema } from "../validations/self-service.schema";
import { applyOwnEmployeeScope, toSelfServiceUpdate } from "../self-service";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";

export async function updateMyEmployeeProfileAction(
  rawData: unknown
): Promise<ActionResult<Employee>> {
  try {
    const session = await requireAuth();

    if (!session.organization?.id) {
      return {
        success: false,
        message: "No active organization found.",
      };
    }

    const parseResult = selfServiceProfileSchema.safeParse(rawData);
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

    const supabase = createClient();
    const update = toSelfServiceUpdate(parseResult.data);

    // Same table cast used by the Phase 1 employee actions. The hand-written
    // Database generic collapses some mutation builders to `never`.
    const { data: updatedEmployee, error: updateError } = await applyOwnEmployeeScope(
      (supabase.from("employees") as any).update(update),
      session.id,
      session.organization.id
    )
      .select("*")
      .maybeSingle();

    if (updateError) {
      console.error("[updateMyEmployeeProfileAction error]:", updateError);
      return {
        success: false,
        message: sanitizeErrorMessage(updateError),
      };
    }

    if (!updatedEmployee) {
      return {
        success: false,
        message: "No employee profile is linked to your account.",
      };
    }

    revalidatePath("/dashboard/profile");

    return {
      success: true,
      message: "Your personal details were updated.",
      data: updatedEmployee as Employee,
    };
  } catch (error) {
    rethrowIfRedirect(error);
    console.error("[updateMyEmployeeProfileAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}
