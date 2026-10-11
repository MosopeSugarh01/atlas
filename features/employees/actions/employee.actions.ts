"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/server";
import { PERMISSIONS } from "@/types/permissions.types";
import { ActionResult } from "@/types/auth.types";
import { Employee } from "@/types/database.types";
import {
  createEmployeeSchema,
  updateEmployeeSchema,
} from "../validations/employee.schema";
import { rethrowIfRedirect, sanitizeErrorMessage } from "@/lib/utils/error";

export async function createEmployeeAction(
  rawData: unknown
): Promise<ActionResult<Employee>> {
  try {
    const session = await requirePermission(PERMISSIONS.EMPLOYEES_CREATE);

    if (!session.organization?.id) {
      return {
        success: false,
        message: "No active organization found.",
      };
    }

    const parseResult = createEmployeeSchema.safeParse(rawData);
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

    const {
      employee_number,
      first_name,
      last_name,
      email,
      phone,
      job_title,
      department_id,
      manager_id,
      employment_type,
      employment_status,
      start_date,
    } = parseResult.data;

    const supabase = createClient();
    const orgId = session.organization.id;

    // Verify department belongs to this organization
    const deptId = department_id ? department_id : null;
    if (deptId) {
      const { data: dept, error: deptError } = await supabase
        .from("departments")
        .select("id")
        .eq("id", deptId)
        .eq("organization_id", orgId)
        .maybeSingle();

      if (deptError || !dept) {
        return {
          success: false,
          message: "The selected department does not belong to your organization.",
          fieldErrors: { department_id: "Invalid department selected." },
        };
      }
    }

    // Verify manager belongs to this organization
    const mgrId = manager_id ? manager_id : null;
    if (mgrId) {
      const { data: mgr, error: mgrError } = await supabase
        .from("employees")
        .select("id")
        .eq("id", mgrId)
        .eq("organization_id", orgId)
        .maybeSingle();

      if (mgrError || !mgr) {
        return {
          success: false,
          message: "The selected manager does not belong to your organization.",
          fieldErrors: { manager_id: "Invalid manager selected." },
        };
      }
    }

    const { data: newEmployee, error: insertError } = await (supabase.from("employees") as any)
      .insert({
        organization_id: orgId,
        employee_number,
        first_name,
        last_name,
        email,
        phone: phone || null,
        job_title: job_title || null,
        department_id: deptId,
        manager_id: mgrId,
        employment_type,
        employment_status,
        start_date: start_date || null,
      })
      .select("*")
      .single();

    if (insertError) {
      if (
        insertError.code === "23505" ||
        insertError.message.includes("uq_employee_number_per_org")
      ) {
        return {
          success: false,
          message: `An employee with number "${employee_number}" already exists in your organization.`,
          fieldErrors: { employee_number: "Employee number must be unique in your organization." },
        };
      }
      if (
        insertError.code === "23505" ||
        insertError.message.includes("uq_employee_email_per_org")
      ) {
        return {
          success: false,
          message: `An employee with email "${email}" already exists in your organization.`,
          fieldErrors: { email: "Email address must be unique in your organization." },
        };
      }

      console.error("[createEmployeeAction error]:", insertError);
      return {
        success: false,
        message: sanitizeErrorMessage(insertError),
      };
    }

    revalidatePath("/dashboard/employees");
    revalidatePath("/dashboard/departments");

    return {
      success: true,
      message: `Employee "${first_name} ${last_name}" added successfully.`,
      data: newEmployee as Employee,
    };
  } catch (error) {
    rethrowIfRedirect(error);
    console.error("[createEmployeeAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}

export async function updateEmployeeAction(
  rawData: unknown
): Promise<ActionResult<Employee>> {
  try {
    const session = await requirePermission(PERMISSIONS.EMPLOYEES_UPDATE);

    if (!session.organization?.id) {
      return {
        success: false,
        message: "No active organization found.",
      };
    }

    const parseResult = updateEmployeeSchema.safeParse(rawData);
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

    const {
      id,
      employee_number,
      first_name,
      last_name,
      email,
      phone,
      job_title,
      department_id,
      manager_id,
      employment_type,
      employment_status,
      start_date,
    } = parseResult.data;

    if (manager_id && manager_id === id) {
      return {
        success: false,
        message: "An employee cannot be assigned as their own manager.",
        fieldErrors: { manager_id: "An employee cannot report to themselves." },
      };
    }

    const supabase = createClient();
    const orgId = session.organization.id;

    // Verify department belongs to this organization
    const deptId = department_id ? department_id : null;
    if (deptId) {
      const { data: dept, error: deptError } = await supabase
        .from("departments")
        .select("id")
        .eq("id", deptId)
        .eq("organization_id", orgId)
        .maybeSingle();

      if (deptError || !dept) {
        return {
          success: false,
          message: "The selected department does not belong to your organization.",
          fieldErrors: { department_id: "Invalid department selected." },
        };
      }
    }

    // Verify manager belongs to this organization
    const mgrId = manager_id ? manager_id : null;
    if (mgrId) {
      const { data: mgr, error: mgrError } = await supabase
        .from("employees")
        .select("id")
        .eq("id", mgrId)
        .eq("organization_id", orgId)
        .maybeSingle();

      if (mgrError || !mgr) {
        return {
          success: false,
          message: "The selected manager does not belong to your organization.",
          fieldErrors: { manager_id: "Invalid manager selected." },
        };
      }
    }

    const { data: updatedEmployee, error: updateError } = await (supabase.from("employees") as any)
      .update({
        employee_number,
        first_name,
        last_name,
        email,
        phone: phone || null,
        job_title: job_title || null,
        department_id: deptId,
        manager_id: mgrId,
        employment_type,
        employment_status,
        start_date: start_date || null,
      })
      .eq("id", id)
      .eq("organization_id", orgId)
      .select("*")
      .single();

    if (updateError) {
      if (
        updateError.code === "23505" ||
        updateError.message.includes("uq_employee_number_per_org")
      ) {
        return {
          success: false,
          message: `An employee with number "${employee_number}" already exists in your organization.`,
          fieldErrors: { employee_number: "Employee number must be unique in your organization." },
        };
      }
      if (
        updateError.code === "23505" ||
        updateError.message.includes("uq_employee_email_per_org")
      ) {
        return {
          success: false,
          message: `An employee with email "${email}" already exists in your organization.`,
          fieldErrors: { email: "Email address must be unique in your organization." },
        };
      }

      console.error("[updateEmployeeAction error]:", updateError);
      return {
        success: false,
        message: sanitizeErrorMessage(updateError),
      };
    }

    revalidatePath("/dashboard/employees");
    revalidatePath("/dashboard/departments");

    return {
      success: true,
      message: `Employee "${first_name} ${last_name}" updated successfully.`,
      data: updatedEmployee as Employee,
    };
  } catch (error) {
    rethrowIfRedirect(error);
    console.error("[updateEmployeeAction fatal]:", error);
    return {
      success: false,
      message: sanitizeErrorMessage(error),
    };
  }
}
