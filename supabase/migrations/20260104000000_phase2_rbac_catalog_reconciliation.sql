-- Atlas Phase 2 (Stage 1 follow-up): RBAC catalog reconciliation
-- Version: 1.0
--
-- Brings a deployed public.permissions / public.roles / public.role_permissions
-- catalog back in line with the repository's canonical supabase/seed/seed.sql.
-- Every id, name, description and mapping below is copied from that file; this
-- migration invents nothing.
--
-- Observed drift this reconciles:
--   * global hr_admin / manager / employee system roles absent (only
--     organization_admin present), so auth_has_permission() resolves no
--     permission at all for a profile whose profiles.role is one of those three
--   * permissions catalog missing analytics.view, announcements.create and
--     documents.create
--   * organization_admin holding every permission that exists, which stops
--     being every canonical permission once the three above are created
--
-- ORDERING. This must run after 20260103000000_phase2_rbac_role_assignment.sql.
-- Provisioning the three missing roles is what makes the role-assignment
-- defects closed by that migration reachable, so the hardening has to be in
-- place first. Two of its changes are relied on here: roles.is_system_role now
-- defaults to FALSE (so the column is set explicitly below) and
-- chk_roles_reserved_names forbids these four names only for
-- organization-scoped rows, which does not apply to the global rows inserted
-- here.
--
-- Deliberately NOT in this migration:
--   * No profile_roles row. Nobody is granted a role; only the catalog that
--     roles resolve against is repaired.
--   * No change to any grant that already exists, organization_admin's
--     included. The only organization_admin write is the addition of the three
--     canonical permissions created in section 1, which a database seeded from
--     seed.sql would already hold.
--   * No UPDATE, DELETE or TRUNCATE of any kind. Rows that already exist are
--     left exactly as they are, including rows that differ from the seed.
--   * No RLS policy, no auth_has_permission(), no auth_can_assign_role(), no
--     application change.
--
-- RESIDUAL DRIFT this migration does NOT repair, by design:
--   * A deployment may hold permission keys that seed.sql does not define
--     (announcements.manage, at the time of writing). Such a key is left
--     exactly where it is: it is neither revoked from nor granted to any role,
--     and it appears in none of the grant lists below.
--
-- IDEMPOTENCY. Re-running is a no-op:
--   * permissions   -> ON CONFLICT DO NOTHING (untargeted, so both the primary
--                      key and the UNIQUE key on "key" are covered)
--   * roles         -> inserted only WHERE NOT EXISTS a global role of that
--                      name, and ON CONFLICT DO NOTHING on the id. The name
--                      guard matters because public.roles has no unique
--                      constraint on (organization_id, name), so an id-only
--                      guard would happily create a second global hr_admin.
--   * role_permissions -> ON CONFLICT DO NOTHING on its (role_id, permission_id)
--                      primary key, and the role is resolved by name rather
--                      than by literal id so the mapping still lands if the
--                      deployment already had the role under a different id.
--
-- Rollback notes: nothing here is destructive, so rollback is a matter of
-- deleting the rows this added. Removing the three roles cascades to their
-- role_permissions rows; removing the three permissions cascades to any grant
-- referencing them.

-- 1. Missing permission catalog rows ------------------------------------------
-- seed.sql section 1. Only the three absent keys are listed; the other 19
-- canonical keys are already present and are not restated.

INSERT INTO public.permissions (id, key, description) VALUES
    ('10000000-0000-0000-0000-000000000062', 'documents.create', 'Upload company policies and knowledge items'),
    ('10000000-0000-0000-0000-000000000063', 'announcements.create', 'Draft, schedule, and publish announcements'),
    ('10000000-0000-0000-0000-000000000064', 'analytics.view', 'View operational HR metrics and dashboards')
ON CONFLICT DO NOTHING;

-- 2. Missing global system roles ------------------------------------------------
-- seed.sql section 2. organization_admin is already present and its row is not
-- touched.

INSERT INTO public.roles (id, organization_id, name, description, is_system_role)
SELECT '20000000-0000-0000-0000-000000000002', NULL, 'hr_admin',
       'HR Operations administrator managing employee records, leave, and requests', TRUE
WHERE NOT EXISTS (
    SELECT 1 FROM public.roles WHERE organization_id IS NULL AND name = 'hr_admin'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.roles (id, organization_id, name, description, is_system_role)
SELECT '20000000-0000-0000-0000-000000000003', NULL, 'manager',
       'Team and department leader managing direct reports and approvals', TRUE
WHERE NOT EXISTS (
    SELECT 1 FROM public.roles WHERE organization_id IS NULL AND name = 'manager'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.roles (id, organization_id, name, description, is_system_role)
SELECT '20000000-0000-0000-0000-000000000004', NULL, 'employee',
       'Standard employee platform access for self-service', TRUE
WHERE NOT EXISTS (
    SELECT 1 FROM public.roles WHERE organization_id IS NULL AND name = 'employee'
)
ON CONFLICT (id) DO NOTHING;

-- 3. Canonical role_permissions mappings -----------------------------------------
-- seed.sql section 3. Every role is resolved by (organization_id IS NULL, name)
-- rather than by literal id, so a deployment already carrying one of these
-- roles under a non-canonical id is reconciled rather than duplicated.
-- Section 4 proves each of the four names resolves to exactly one global
-- system role.

-- Organization Admin: seed.sql grants it every permission, so the three keys
-- created in section 1 belong to it as well. Only those three are listed: its
-- other grants already exist and are not restated, not revoked, and not
-- rewritten. A key that seed.sql does not define is not swept in.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = ANY (ARRAY[
    'documents.create',
    'announcements.create',
    'analytics.view'
])
WHERE r.organization_id IS NULL AND r.name = 'organization_admin'
ON CONFLICT DO NOTHING;

-- HR Admin: every canonical permission except organization.manage.
-- seed.sql expresses this as "WHERE key NOT IN ('organization.manage')". The 21
-- keys are enumerated here instead, so the grant is exactly the canonical
-- catalog and a deployment-local key that seed.sql does not define cannot be
-- swept into the role.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = ANY (ARRAY[
    'employees.view',
    'employees.create',
    'employees.update',
    'employees.delete',
    'leave.view',
    'leave.create',
    'leave.approve',
    'leave.manage',
    'onboarding.view',
    'onboarding.create',
    'onboarding.manage',
    'requests.view',
    'requests.create',
    'requests.manage',
    'documents.view',
    'documents.create',
    'documents.manage',
    'announcements.view',
    'announcements.create',
    'analytics.view',
    'users.manage'
])
WHERE r.organization_id IS NULL AND r.name = 'hr_admin'
ON CONFLICT DO NOTHING;

-- Manager.
-- NOTE (Phase 2): managers intentionally do NOT receive employees.view.
-- Direct-report visibility is a scope rule enforced by the employees SELECT RLS
-- policy (manager_id = auth_employee_id()), not an org-wide permission.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = ANY (ARRAY[
    'leave.view',
    'leave.create',
    'leave.approve',
    'onboarding.view',
    'requests.view',
    'requests.create',
    'documents.view',
    'announcements.view'
])
WHERE r.organization_id IS NULL AND r.name = 'manager'
ON CONFLICT DO NOTHING;

-- Employee.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = ANY (ARRAY[
    'leave.view',
    'leave.create',
    'onboarding.view',
    'requests.view',
    'requests.create',
    'documents.view',
    'announcements.view'
])
WHERE r.organization_id IS NULL AND r.name = 'employee'
ON CONFLICT DO NOTHING;

-- 4. Post-conditions ---------------------------------------------------------------
-- A partially reconciled catalog is worse than an unreconciled one, so the
-- migration aborts rather than reporting success on a half-applied state. These
-- checks hold on every subsequent run too.
--
-- Note what is NOT asserted: the grant check is "all canonical keys present",
-- not "exactly these keys". A deployment that had already granted something
-- extra to one of these roles keeps it; this migration never removes a grant.
--
-- The organization_admin check is deliberately wider than the repair. Section 3
-- adds only the three keys section 1 created, but the check below requires all
-- 22 canonical keys. If that role is missing some other canonical permission,
-- this migration aborts and reports it rather than silently leaving the
-- highest-privilege role under-provisioned; repairing it is then a decision to
-- make explicitly, not a side effect.

DO $$
DECLARE
    rec     RECORD;
    n_roles INT;
    n_perms INT;
    missing TEXT;
BEGIN
    SELECT string_agg(k, ', ' ORDER BY k) INTO missing
    FROM unnest(ARRAY['documents.create', 'announcements.create', 'analytics.view']) AS k
    WHERE NOT EXISTS (SELECT 1 FROM public.permissions p WHERE p.key = k);

    IF missing IS NOT NULL THEN
        RAISE EXCEPTION 'RBAC reconciliation failed: permission key(s) still absent: %', missing;
    END IF;

    FOR rec IN
        SELECT *
        FROM (VALUES
            ('organization_admin', ARRAY[
                'employees.view', 'employees.create', 'employees.update', 'employees.delete',
                'leave.view', 'leave.create', 'leave.approve', 'leave.manage',
                'onboarding.view', 'onboarding.create', 'onboarding.manage',
                'requests.view', 'requests.create', 'requests.manage',
                'documents.view', 'documents.create', 'documents.manage',
                'announcements.view', 'announcements.create',
                'analytics.view', 'organization.manage', 'users.manage'
            ]),
            ('hr_admin', ARRAY[
                'employees.view', 'employees.create', 'employees.update', 'employees.delete',
                'leave.view', 'leave.create', 'leave.approve', 'leave.manage',
                'onboarding.view', 'onboarding.create', 'onboarding.manage',
                'requests.view', 'requests.create', 'requests.manage',
                'documents.view', 'documents.create', 'documents.manage',
                'announcements.view', 'announcements.create',
                'analytics.view', 'users.manage'
            ]),
            ('manager', ARRAY[
                'leave.view', 'leave.create', 'leave.approve', 'onboarding.view',
                'requests.view', 'requests.create', 'documents.view', 'announcements.view'
            ]),
            ('employee', ARRAY[
                'leave.view', 'leave.create', 'onboarding.view',
                'requests.view', 'requests.create', 'documents.view', 'announcements.view'
            ])
        ) AS t(role_name, keys)
    LOOP
        SELECT count(*) INTO n_roles
        FROM public.roles
        WHERE organization_id IS NULL AND name = rec.role_name;

        IF n_roles <> 1 THEN
            RAISE EXCEPTION
                'RBAC reconciliation failed: expected exactly 1 global % role, found %. Resolve the duplicate or absent row by hand; this migration does not modify existing rows.',
                rec.role_name, n_roles;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM public.roles
            WHERE organization_id IS NULL AND name = rec.role_name AND is_system_role
        ) THEN
            RAISE EXCEPTION
                'RBAC reconciliation failed: the global % role exists but is_system_role is FALSE, so the profiles.role fallback in auth_has_permission() will ignore it. Correct it by hand; this migration does not modify existing rows.',
                rec.role_name;
        END IF;

        SELECT count(*) INTO n_perms
        FROM public.roles r
        JOIN public.role_permissions rp ON rp.role_id = r.id
        JOIN public.permissions p ON p.id = rp.permission_id
        WHERE r.organization_id IS NULL
          AND r.name = rec.role_name
          AND p.key = ANY (rec.keys);

        IF n_perms <> array_length(rec.keys, 1) THEN
            RAISE EXCEPTION
                'RBAC reconciliation failed: global % role holds % of its % canonical permissions',
                rec.role_name, n_perms, array_length(rec.keys, 1);
        END IF;
    END LOOP;

    -- Phase 2 rule, asserted explicitly because it is the one grant whose
    -- absence is deliberate and therefore the one most likely to be
    -- reintroduced by accident.
    IF EXISTS (
        SELECT 1
        FROM public.roles r
        JOIN public.role_permissions rp ON rp.role_id = r.id
        JOIN public.permissions p ON p.id = rp.permission_id
        WHERE r.organization_id IS NULL
          AND r.name = 'manager'
          AND r.is_system_role
          AND p.key = 'employees.view'
    ) THEN
        RAISE EXCEPTION 'RBAC reconciliation failed: the global manager role holds employees.view, which Phase 2 removes';
    END IF;
END $$;
