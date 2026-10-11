"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  signUpSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth.schema";
import { slugify } from "@/lib/utils/format";
import { sanitizeErrorMessage } from "@/lib/utils/error";
import {
  EMPLOYMENT_ACCESS_CHECK_FAILED_MESSAGE,
  EMPLOYMENT_ACCESS_DENIED_MESSAGE,
  readEmploymentAccess,
} from "@/lib/auth/employment-access";

export interface ActionResult<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  fieldErrors?: Record<string, string>;
}

export async function signUpWithOrganization(
  rawData: unknown
): Promise<ActionResult> {
  const parseResult = signUpSchema.safeParse(rawData);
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

  const { email, password, firstName, lastName, organizationName, country, industry } =
    parseResult.data;

  try {
    const supabase = createClient();
    const adminSupabase = createAdminClient();

    // 1. Sign up user via Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName,
          last_name: lastName,
          organization_name: organizationName,
        },
      },
    });

    if (authError) {
      return {
        success: false,
        message: sanitizeErrorMessage(authError),
      };
    }

    if (!authData.user) {
      return {
        success: false,
        message: "Failed to create user account. Please try again.",
      };
    }

    const userId = authData.user.id;
    const baseSlug = slugify(organizationName) || "org";
    const uniqueSlug = `${baseSlug}-${Math.random().toString(36).substring(2, 6)}`;

    // 2. Create Organization record (using admin client to ensure atomicity during signup bootstrap)
    const { data: orgData, error: orgError } = await adminSupabase
      .from("organizations")
      .insert({
        name: organizationName,
        slug: uniqueSlug,
        country: country || "Nigeria",
        industry: industry || "Technology",
        status: "active",
      })
      .select("id")
      .single();

    if (orgError || !orgData) {
      return {
        success: false,
        message: sanitizeErrorMessage(orgError || new Error("Failed to create organization")),
      };
    }

    const orgId = orgData.id;

    // 3. Create Profile record linked to user & organization with organization_admin role
    const { error: profileError } = await adminSupabase.from("profiles").upsert({
      id: userId,
      organization_id: orgId,
      email,
      first_name: firstName,
      last_name: lastName,
      role: "organization_admin",
      status: "active",
    });

    if (profileError) {
      return {
        success: false,
        message: sanitizeErrorMessage(profileError),
      };
    }

    // 4. Create default Employee record for the admin
    await adminSupabase.from("employees").insert({
      organization_id: orgId,
      user_id: userId,
      employee_number: "EMP-001",
      first_name: firstName,
      last_name: lastName,
      email,
      job_title: "Administrator",
      employment_type: "full_time",
      employment_status: "active",
      start_date: new Date().toISOString().split("T")[0],
    });

    // 5. Link profile_roles junction table
    const { data: roleData } = await adminSupabase
      .from("roles")
      .select("id")
      .eq("name", "organization_admin")
      .maybeSingle();

    if (roleData) {
      await adminSupabase.from("profile_roles").upsert({
        profile_id: userId,
        role_id: roleData.id,
      });
    }

    return {
      success: true,
      message: "Organization and account created successfully!",
    };
  } catch (err) {
    return {
      success: false,
      message: sanitizeErrorMessage(err),
    };
  }
}

export async function loginWithEmail(rawData: unknown): Promise<ActionResult> {
  const parseResult = loginSchema.safeParse(rawData);
  if (!parseResult.success) {
    const fieldErrors: Record<string, string> = {};
    parseResult.error.errors.forEach((err) => {
      if (err.path[0]) {
        fieldErrors[err.path[0].toString()] = err.message;
      }
    });
    return {
      success: false,
      message: "Please enter valid email and password.",
      fieldErrors,
    };
  }

  const { email, password } = parseResult.data;

  try {
    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      return {
        success: false,
        message: sanitizeErrorMessage(error),
      };
    }

    const access = await readEmploymentAccess(supabase);
    if (access.blocked || access.checkFailed) {
      await supabase.auth.signOut({ scope: "global" });
      return {
        success: false,
        message: access.blocked
          ? EMPLOYMENT_ACCESS_DENIED_MESSAGE
          : EMPLOYMENT_ACCESS_CHECK_FAILED_MESSAGE,
      };
    }

    return {
      success: true,
      message: "Signed in successfully.",
    };
  } catch (err) {
    return {
      success: false,
      message: sanitizeErrorMessage(err),
    };
  }
}

export async function requestPasswordReset(rawData: unknown): Promise<ActionResult> {
  const parseResult = forgotPasswordSchema.safeParse(rawData);
  if (!parseResult.success) {
    return {
      success: false,
      message: "Please enter a valid email address.",
    };
  }

  const { email } = parseResult.data;

  try {
    const supabase = createClient();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${appUrl}/reset-password`,
    });

    if (error) {
      return {
        success: false,
        message: sanitizeErrorMessage(error),
      };
    }

    return {
      success: true,
      message: "If an account exists with this email, a password reset link has been sent.",
    };
  } catch (err) {
    return {
      success: false,
      message: sanitizeErrorMessage(err),
    };
  }
}

export async function updatePassword(rawData: unknown): Promise<ActionResult> {
  const parseResult = resetPasswordSchema.safeParse(rawData);
  if (!parseResult.success) {
    return {
      success: false,
      message: "Password does not meet requirements.",
    };
  }

  const { password } = parseResult.data;

  try {
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      return {
        success: false,
        message: sanitizeErrorMessage(error),
      };
    }

    return {
      success: true,
      message: "Your password has been updated successfully.",
    };
  } catch (err) {
    return {
      success: false,
      message: sanitizeErrorMessage(err),
    };
  }
}

export async function signOutAction(): Promise<void> {
  const supabase = createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
