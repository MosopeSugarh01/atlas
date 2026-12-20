import { RoleType } from "./database.types";

export const PERMISSIONS = {
  // Employees
  EMPLOYEES_VIEW: "employees.view",
  EMPLOYEES_CREATE: "employees.create",
  EMPLOYEES_UPDATE: "employees.update",
  EMPLOYEES_DELETE: "employees.delete",

  // Leave
  LEAVE_VIEW: "leave.view",
  LEAVE_CREATE: "leave.create",
  LEAVE_APPROVE: "leave.approve",
  LEAVE_MANAGE: "leave.manage",

  // Onboarding
  ONBOARDING_VIEW: "onboarding.view",
  ONBOARDING_CREATE: "onboarding.create",
  ONBOARDING_MANAGE: "onboarding.manage",

  // HR Requests
  REQUESTS_VIEW: "requests.view",
  REQUESTS_CREATE: "requests.create",
  REQUESTS_MANAGE: "requests.manage",

  // Documents
  DOCUMENTS_VIEW: "documents.view",
  DOCUMENTS_CREATE: "documents.create",
  DOCUMENTS_MANAGE: "documents.manage",

  // Announcements
  ANNOUNCEMENTS_VIEW: "announcements.view",
  ANNOUNCEMENTS_CREATE: "announcements.create",

  // Analytics
  ANALYTICS_VIEW: "analytics.view",

  // Admin & Org
  ORGANIZATION_MANAGE: "organization.manage",
  USERS_MANAGE: "users.manage",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_DEFAULT_PERMISSIONS: Record<RoleType, PermissionKey[]> = {
  organization_admin: Object.values(PERMISSIONS),
  hr_admin: [
    PERMISSIONS.EMPLOYEES_VIEW,
    PERMISSIONS.EMPLOYEES_CREATE,
    PERMISSIONS.EMPLOYEES_UPDATE,
    PERMISSIONS.EMPLOYEES_DELETE,
    PERMISSIONS.LEAVE_VIEW,
    PERMISSIONS.LEAVE_CREATE,
    PERMISSIONS.LEAVE_APPROVE,
    PERMISSIONS.LEAVE_MANAGE,
    PERMISSIONS.ONBOARDING_VIEW,
    PERMISSIONS.ONBOARDING_CREATE,
    PERMISSIONS.ONBOARDING_MANAGE,
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_CREATE,
    PERMISSIONS.REQUESTS_MANAGE,
    PERMISSIONS.DOCUMENTS_VIEW,
    PERMISSIONS.DOCUMENTS_CREATE,
    PERMISSIONS.DOCUMENTS_MANAGE,
    PERMISSIONS.ANNOUNCEMENTS_VIEW,
    PERMISSIONS.ANNOUNCEMENTS_CREATE,
    PERMISSIONS.ANALYTICS_VIEW,
    PERMISSIONS.USERS_MANAGE,
  ],
  // NOTE (Phase 2): managers intentionally do NOT hold EMPLOYEES_VIEW.
  // Direct-report visibility is a database scope rule (employees SELECT RLS:
  // manager_id = auth_employee_id()), not an organization-wide permission.
  manager: [
    PERMISSIONS.LEAVE_VIEW,
    PERMISSIONS.LEAVE_CREATE,
    PERMISSIONS.LEAVE_APPROVE,
    PERMISSIONS.ONBOARDING_VIEW,
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_CREATE,
    PERMISSIONS.DOCUMENTS_VIEW,
    PERMISSIONS.ANNOUNCEMENTS_VIEW,
    PERMISSIONS.ANALYTICS_VIEW,
  ],
  employee: [
    PERMISSIONS.LEAVE_VIEW,
    PERMISSIONS.LEAVE_CREATE,
    PERMISSIONS.ONBOARDING_VIEW,
    PERMISSIONS.REQUESTS_VIEW,
    PERMISSIONS.REQUESTS_CREATE,
    PERMISSIONS.DOCUMENTS_VIEW,
    PERMISSIONS.ANNOUNCEMENTS_VIEW,
  ],
};
