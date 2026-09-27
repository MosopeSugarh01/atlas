import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CurrentUserSession } from "@/types/auth.types";
import { resolveRolePermissions, hasPermission } from "@/lib/permissions/rbac";
import { PermissionKey } from "@/types/permissions.types";
import { RoleType, Profile, Organization } from "@/types/database.types";

/**
 * Retrieves current authenticated user session including their Profile and Organization records.
 */
export async function getCurrentUser(): Promise<CurrentUserSession | null> {
  try {
    const supabase = createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return null;
    }

    // Fetch user's profile
    const { data: profileData, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    const profile = profileData as Profile | null;

    if (profileError || !profile) {
      // User exists in auth but has not yet finished profile creation
      return {
        id: user.id,
        email: user.email || "",
        profile: null,
        organization: null,
        role: "employee",
        permissions: resolveRolePermissions("employee"),
      };
    }

    // Fetch user's organization if assigned
    let organization: Organization | null = null;
    if (profile.organization_id) {
      const { data: orgData } = await supabase
        .from("organizations")
        .select("*")
        .eq("id", profile.organization_id)
        .maybeSingle();
      organization = (orgData as Organization | null) || null;
    }

    const role: RoleType = (profile.role as RoleType) || "employee";
    const permissions = resolveRolePermissions(role);

    return {
      id: user.id,
      email: user.email || profile.email,
      profile,
      organization,
      role,
      permissions,
    };
  } catch (error) {
    console.error("[getCurrentUser error]:", error);
    return null;
  }
}

/**
 * Server-side guard: Ensures the request is authenticated.
 * Redirects to /login if unauthenticated.
 */
export async function requireAuth(): Promise<CurrentUserSession> {
  const session = await getCurrentUser();
  if (!session || !session.profile) {
    redirect("/login");
  }
  return session;
}

/**
 * Server-side guard: Ensures the user has the required permission.
 * Redirects or throws an AppError if forbidden.
 */
export async function requirePermission(permission: PermissionKey): Promise<CurrentUserSession> {
  const session = await requireAuth();

  if (!hasPermission(session.permissions, permission)) {
    redirect("/dashboard?error=unauthorized");
  }

  return session;
}
