import { Organization, Profile, RoleType } from "./database.types";
import { PermissionKey } from "./permissions.types";

export interface CurrentUserSession {
  id: string;
  email: string;
  profile: Profile | null;
  organization: Organization | null;
  role: RoleType;
  permissions: PermissionKey[];
}

export interface AuthErrorResponse {
  message: string;
  field?: string;
}

export interface SignUpInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  organizationName: string;
  country?: string;
  industry?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  password: string;
  confirmPassword: string;
}

export interface ActionResult<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  fieldErrors?: Record<string, string>;
}
