"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { ActionResult } from "@/types/auth.types";
import { Department } from "@/types/database.types";
import {
  createDepartmentSchema,
  updateDepartmentSchema,
  archiveDepartmentSchema,
} from "../validations/department.schema";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";

export async function createDepartmentAction(
  rawData: unknown
): Promise<ActionResult<Department>> {
  try {
    const session = await requirePermission(PERMISSIONS.ORGANIZATION_MANAGE);

    if (!session.organization?.id) {
      return {
        success: false,
        message: "No active organization found.",
      };
    }

    const parseResult = createDepartmentSchema.safeParse(rawData);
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

    const { name, description, department_head_id } = parseResult.data;
    const supabase = createClient();
    const orgId = session.organization.id;

    // Validate that the department head (if selected) belongs to the authenticated organization
    const headId = department_head_id ? department_head_id : null;
    if (headId) {
      const { data: headEmp, error: headError } = await supabase
        .from("employees")
        .select("id")
        .eq("id", headId)
        .eq("organization_id", orgId)
        .maybeSingle();

      if (headError || !headEmp) {
        return {
          success: false,
          message: "The selected department head does not belong to your organization.",
          fieldErrors: { department_head_id: "Invalid department head selected." },
        };
      }
    }

    // Insert department scoped to session organization
    const { data: newDept, error: insertError } = await (supabase.from("departments") as any)
      .insert({
        organization_id: orgId,
        name,
        description: description || null,
        department_head_id: headId,
        status: "active",
      })
      .select("*")
      .single();

    if (insertError) {
      if (insertError.code === "23505" || insertError.message.includes("uq_department_name_per_org")) {
        return {
          success: false,
          message: `A department named "${name}" already exists in your organization.`,
          fieldErrors: { name: "Department name must be unique within your organization." },
        };
      }
      console.error("[createDepartmentAction error]:", insertError);
      return {
        success: false,
        message: sanitizeErrorMessage(insertError),
      };
    }

    revalidatePath("/dashboard/departments");

    return {
      success: true,
      message: `Department "${name}" created successfully.`,
      data: newDept as Department,
    };
  } catch (error) {
    rethrowIfRedirect(error);
    console.error("[createDepartmentAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}

export async function updateDepartmentAction(
  rawData: unknown
): Promise<ActionResult<Department>> {
  try {
    const session = await requirePermission(PERMISSIONS.ORGANIZATION_MANAGE);

    if (!session.organization?.id) {
      return {
        success: false,
        message: "No active organization found.",
      };
    }

    const parseResult = updateDepartmentSchema.safeParse(rawData);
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

    const { id, name, description, department_head_id, status } = parseResult.data;
    const supabase = createClient();
    const orgId = session.organization.id;

    // Validate that the department head (if selected) belongs to the authenticated organization
    const headId = department_head_id ? department_head_id : null;
    if (headId) {
      const { data: headEmp, error: headError } = await supabase
        .from("employees")
        .select("id")
        .eq("id", headId)
        .eq("organization_id", orgId)
        .maybeSingle();

      if (headError || !headEmp) {
        return {
          success: false,
          message: "The selected department head does not belong to your organization.",
          fieldErrors: { department_head_id: "Invalid department head selected." },
        };
      }
    }

    const { data: updatedDept, error: updateError } = await (supabase.from("departments") as any)
      .update({
        name,
        description: description || null,
        department_head_id: headId,
        status,
      })
      .eq("id", id)
      .eq("organization_id", orgId)
      .select("*")
      .single();

    if (updateError) {
      if (updateError.code === "23505" || updateError.message.includes("uq_department_name_per_org")) {
        return {
          success: false,
          message: `A department named "${name}" already exists in your organization.`,
          fieldErrors: { name: "Department name must be unique within your organization." },
        };
      }
      console.error("[updateDepartmentAction error]:", updateError);
      return {
        success: false,
        message: sanitizeErrorMessage(updateError),
      };
    }

    revalidatePath("/dashboard/departments");

    return {
      success: true,
      message: `Department "${name}" updated successfully.`,
      data: updatedDept as Department,
    };
  } catch (error) {
    rethrowIfRedirect(error);
    console.error("[updateDepartmentAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}

export async function archiveDepartmentAction(
  rawData: unknown
): Promise<ActionResult<Department>> {
  try {
    const session = await requirePermission(PERMISSIONS.ORGANIZATION_MANAGE);

    if (!session.organization?.id) {
      return {
        success: false,
        message: "No active organization found.",
      };
    }

    const parseResult = archiveDepartmentSchema.safeParse(rawData);
    if (!parseResult.success) {
      return {
        success: false,
        message: "Invalid department ID provided.",
      };
    }

    const { id } = parseResult.data;
    const supabase = createClient();
    const orgId = session.organization.id;

    const { data: archivedDept, error: archiveError } = await (supabase.from("departments") as any)
      .update({ status: "archived" })
      .eq("id", id)
      .eq("organization_id", orgId)
      .select("*")
      .single();

    if (archiveError) {
      console.error("[archiveDepartmentAction error]:", archiveError);
      return {
        success: false,
        message: sanitizeErrorMessage(archiveError),
      };
    }

    revalidatePath("/dashboard/departments");

    return {
      success: true,
      message: "Department archived successfully.",
      data: archivedDept as Department,
    };
  } catch (error) {
    rethrowIfRedirect(error);
    console.error("[archiveDepartmentAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}
