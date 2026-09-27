import { RoleType } from "@/types/database.types";
import { PermissionKey, ROLE_DEFAULT_PERMISSIONS } from "@/types/permissions.types";

/**
 * Resolves all permissions associated with a given role type.
 */
export function resolveRolePermissions(role: RoleType): PermissionKey[] {
  return ROLE_DEFAULT_PERMISSIONS[role] || [];
}

/**
 * Checks if a user possessing a list of permissions has a specific required permission.
 */
export function hasPermission(
  userPermissions: PermissionKey[] | undefined | null,
  requiredPermission: PermissionKey
): boolean {
  if (!userPermissions || !Array.isArray(userPermissions)) return false;
  return userPermissions.includes(requiredPermission);
}

/**
 * Checks if a user possessing a list of permissions has AT LEAST ONE of the specified permissions.
 */
export function hasAnyPermission(
  userPermissions: PermissionKey[] | undefined | null,
  requiredPermissions: PermissionKey[]
): boolean {
  if (!userPermissions || !Array.isArray(userPermissions) || requiredPermissions.length === 0) {
    return false;
  }
  return requiredPermissions.some((perm) => userPermissions.includes(perm));
}

/**
 * Checks if a user possessing a list of permissions has ALL of the specified permissions.
 */
export function hasAllPermissions(
  userPermissions: PermissionKey[] | undefined | null,
  requiredPermissions: PermissionKey[]
): boolean {
  if (!userPermissions || !Array.isArray(userPermissions)) return false;
  return requiredPermissions.every((perm) => userPermissions.includes(perm));
}

/**
 * Checks if a user's role is in the list of allowed roles.
 */
export function isRoleAllowed(userRole: RoleType | undefined | null, allowedRoles: RoleType[]): boolean {
  if (!userRole) return false;
  return allowedRoles.includes(userRole);
}
