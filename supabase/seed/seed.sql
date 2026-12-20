-- Atlas Phase 0: Seed Data (Roles, Permissions, and Standard Role Permissions)
-- Version: 1.0

-- 1. Insert Core Permissions
INSERT INTO public.permissions (id, key, description) VALUES
    ('10000000-0000-0000-0000-000000000001', 'employees.view', 'View employee records and company directory'),
    ('10000000-0000-0000-0000-000000000002', 'employees.create', 'Create new employee profiles and invitations'),
    ('10000000-0000-0000-0000-000000000003', 'employees.update', 'Update employee profile and lifecycle details'),
    ('10000000-0000-0000-0000-000000000004', 'employees.delete', 'Offboard or delete employee records'),
    
    ('10000000-0000-0000-0000-000000000010', 'leave.view', 'View leave requests and balance allocations'),
    ('10000000-0000-0000-0000-000000000011', 'leave.create', 'Submit leave applications'),
    ('10000000-0000-0000-0000-000000000012', 'leave.approve', 'Approve or reject team leave requests'),
    ('10000000-0000-0000-0000-000000000013', 'leave.manage', 'Configure leave types, policies, and overrides'),
    
    ('10000000-0000-0000-0000-000000000020', 'onboarding.view', 'View onboarding tasks and progress'),
    ('10000000-0000-0000-0000-000000000021', 'onboarding.create', 'Create onboarding task templates'),
    ('10000000-0000-0000-0000-000000000022', 'onboarding.manage', 'Review onboarding submissions and approve documents'),
    
    ('10000000-0000-0000-0000-000000000030', 'requests.view', 'View HR service requests and ticket history'),
    ('10000000-0000-0000-0000-000000000031', 'requests.create', 'Submit HR service tickets and inquiries'),
    ('10000000-0000-0000-0000-000000000032', 'requests.manage', 'Manage, assign, and resolve HR service queue'),
    
    ('10000000-0000-0000-0000-000000000040', 'documents.view', 'View and download authorized company documents'),
    ('10000000-0000-0000-0000-000000000062', 'documents.create', 'Upload company policies and knowledge items'),
    ('10000000-0000-0000-0000-000000000042', 'documents.manage', 'Manage document versions and repository settings'),
    
    ('10000000-0000-0000-0000-000000000050', 'announcements.view', 'View published organization announcements'),
    ('10000000-0000-0000-0000-000000000063', 'announcements.create', 'Draft, schedule, and publish announcements'),
    
    ('10000000-0000-0000-0000-000000000064', 'analytics.view', 'View operational HR metrics and dashboards'),
    ('10000000-0000-0000-0000-000000000070', 'organization.manage', 'Manage organization settings, departments, and structures'),
    ('10000000-0000-0000-0000-000000000080', 'users.manage', 'Manage users, assign roles, and permissions')
ON CONFLICT (key) DO NOTHING;

-- 2. Insert Core System Roles
INSERT INTO public.roles (id, organization_id, name, description, is_system_role) VALUES
    ('20000000-0000-0000-0000-000000000001', NULL, 'organization_admin', 'Highest-level administrator with full organizational access', true),
    ('20000000-0000-0000-0000-000000000002', NULL, 'hr_admin', 'HR Operations administrator managing employee records, leave, and requests', true),
    ('20000000-0000-0000-0000-000000000003', NULL, 'manager', 'Team and department leader managing direct reports and approvals', true),
    ('20000000-0000-0000-0000-000000000004', NULL, 'employee', 'Standard employee platform access for self-service', true)
ON CONFLICT (id) DO NOTHING;

-- 3. Assign Permissions to Roles

-- Organization Admin: ALL permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '20000000-0000-0000-0000-000000000001', id FROM public.permissions
ON CONFLICT DO NOTHING;

-- HR Admin: All except organization.manage
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '20000000-0000-0000-0000-000000000002', id FROM public.permissions
WHERE key NOT IN ('organization.manage')
ON CONFLICT DO NOTHING;

-- Manager
-- NOTE (Phase 2): managers intentionally do NOT receive employees.view.
-- Direct-report visibility is a scope rule enforced by the employees SELECT RLS policy
-- (manager_id = auth_employee_id()), not an org-wide permission.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '20000000-0000-0000-0000-000000000003', id FROM public.permissions
WHERE key IN (
    'leave.view',
    'leave.create',
    'leave.approve',
    'onboarding.view',
    'requests.view',
    'requests.create',
    'documents.view',
    'announcements.view',
    'analytics.view'
)
ON CONFLICT DO NOTHING;

-- Employee
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '20000000-0000-0000-0000-000000000004', id FROM public.permissions
WHERE key IN (
    'leave.view',
    'leave.create',
    'onboarding.view',
    'requests.view',
    'requests.create',
    'documents.view',
    'announcements.view'
)
ON CONFLICT DO NOTHING;
