-- Live database verification for Atlas Phase 2 Stage 1.
-- This script is NOT part of the Vitest suite. The unit tests under tests/security
-- simulate the same rules; this script is what actually proves RLS, triggers,
-- and foreign keys against PostgreSQL.
--
-- Prerequisites (a local Postgres with a Supabase-shaped auth stub is enough):
--   * Migrations applied in order through 20260105000000_phase2_employee_status_access.sql
--   * supabase/seed/seed.sql, which sections 1-5 and the active-admin writes in
--     section 11 require
--   * auth.users(id uuid primary key) and auth.uid() reading request.jwt.claim.sub
--   * an "authenticated" role with DML on public tables and EXECUTE on public/auth functions
--   * a "service_role" role with BYPASSRLS and the same table grants, for the
--     controlled recovery in section 11.7. The Supabase service_role has this.
--     Section 11 talks to PostgreSQL as that role. It does not boot Next.js.
--
-- The script inserts fixtures, asserts, and ROLLBACKs. A failed assertion raises.
--
-- NOTE on seeded roles. Sections 1-5 assume supabase/seed/seed.sql has been applied,
-- i.e. that all four global system roles (organization_admin, hr_admin, manager,
-- employee) exist in public.roles. A database holding only the organization_admin
-- row resolves no permissions at all for hr_admin / manager / employee profiles, so
-- those sections report failures that are seed drift rather than RLS defects.
-- Section 9 is deliberately independent of that: it creates the global HR role it
-- needs only when it is missing, so the RBAC regressions can be verified either way.

BEGIN;

-- Fixtures -----------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin-alpha@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'hr-alpha@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'mgr-alpha@example.com'),
  ('44444444-4444-4444-4444-444444444444', 'emp-alpha@example.com'),
  ('55555555-5555-5555-5555-555555555555', 'other-alpha@example.com'),
  ('66666666-6666-6666-6666-666666666666', 'admin-beta@example.com');

INSERT INTO public.organizations (id, name, slug) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Alpha Co', 'alpha-co'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Beta Co', 'beta-co');

INSERT INTO public.profiles (id, organization_id, email, role, status) VALUES
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admin-alpha@example.com', 'organization_admin', 'active'),
  ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'hr-alpha@example.com', 'hr_admin', 'active'),
  ('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'mgr-alpha@example.com', 'manager', 'active'),
  ('44444444-4444-4444-4444-444444444444', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'emp-alpha@example.com', 'employee', 'active'),
  ('55555555-5555-5555-5555-555555555555', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'other-alpha@example.com', 'employee', 'active'),
  ('66666666-6666-6666-6666-666666666666', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'admin-beta@example.com', 'organization_admin', 'active');

INSERT INTO public.departments (id, organization_id, name) VALUES
  ('d1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Engineering'),
  ('d2222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Finance');

INSERT INTO public.employees (
  id, organization_id, user_id, employee_number, first_name, last_name, email,
  department_id, manager_id, employment_status
) VALUES
  ('e1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '33333333-3333-3333-3333-333333333333', 'MGR-1', 'Maya', 'Manager', 'mgr-alpha@example.com',
   'd1111111-1111-1111-1111-111111111111', NULL, 'active'),
  ('e2222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '44444444-4444-4444-4444-444444444444', 'EMP-1', 'Eve', 'Employee', 'emp-alpha@example.com',
   'd1111111-1111-1111-1111-111111111111', 'e1111111-1111-1111-1111-111111111111', 'active'),
  ('e3333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '55555555-5555-5555-5555-555555555555', 'EMP-2', 'Omar', 'Other', 'other-alpha@example.com',
   'd1111111-1111-1111-1111-111111111111', NULL, 'active'),
  ('e4444444-4444-4444-4444-444444444444', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
   '66666666-6666-6666-6666-666666666666', 'BETA-1', 'Bea', 'Beta', 'admin-beta@example.com',
   'd2222222-2222-2222-2222-222222222222', NULL, 'active');

UPDATE public.departments
SET department_head_id = 'e1111111-1111-1111-1111-111111111111'
WHERE id = 'd1111111-1111-1111-1111-111111111111';

-- Helper: act as an authenticated user.
CREATE OR REPLACE FUNCTION pg_temp.as_user(uid uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid::text, true);
END;
$$ LANGUAGE plpgsql;

-- 1. Manager role no longer has employees.view --------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.role_permissions rp
    JOIN public.roles r ON r.id = rp.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE r.name = 'manager' AND r.is_system_role AND r.organization_id IS NULL
      AND p.key = 'employees.view'
  ) THEN
    RAISE EXCEPTION 'FAIL: manager role still has employees.view';
  END IF;
END $$;

-- 2. SELECT scope --------------------------------------------------------------
SET ROLE authenticated;

SELECT pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- manager
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: manager cannot see direct report (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e1111111-1111-1111-1111-111111111111';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: manager cannot see own record (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e3333333-3333-3333-3333-333333333333';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: manager can see unrelated employee (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e4444444-4444-4444-4444-444444444444';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: manager can see cross-tenant employee (count=%)', n; END IF;
END $$;

SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444'); -- employee
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: employee cannot see own record (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e3333333-3333-3333-3333-333333333333';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: employee can see another employee (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e1111111-1111-1111-1111-111111111111';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: employee can see their manager record (count=%)', n; END IF;
END $$;

SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222'); -- hr admin
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.employees WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 3 THEN RAISE EXCEPTION 'FAIL: HR admin org-wide count=% (expected 3)', n; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: HR admin sees other tenant (count=%)', n; END IF;
END $$;

SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111'); -- org admin
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.employees WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 3 THEN RAISE EXCEPTION 'FAIL: org admin org-wide count=% (expected 3)', n; END IF;
END $$;

-- 3. Profile self-update protection -------------------------------------------
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
BEGIN
  BEGIN
    UPDATE public.profiles SET role = 'organization_admin' WHERE id = '44444444-4444-4444-4444-444444444444';
    RAISE EXCEPTION 'FAIL: self role escalation was allowed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    UPDATE public.profiles SET organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' WHERE id = '44444444-4444-4444-4444-444444444444';
    RAISE EXCEPTION 'FAIL: self organization reassignment was allowed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    UPDATE public.profiles SET status = 'suspended' WHERE id = '44444444-4444-4444-4444-444444444444';
    RAISE EXCEPTION 'FAIL: self status change was allowed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  UPDATE public.profiles SET first_name = 'Eve' WHERE id = '44444444-4444-4444-4444-444444444444';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: self update of a non-protected profile field was blocked'; END IF;
END $$;

-- HR admin (users.manage) can change ANOTHER user's role, but not their own.
SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
BEGIN
  UPDATE public.profiles SET role = 'manager' WHERE id = '55555555-5555-5555-5555-555555555555';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: users.manage holder could not update another profile role'; END IF;
  BEGIN
    UPDATE public.profiles SET role = 'organization_admin' WHERE id = '22222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: users.manage holder self-escalated role';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

-- Manager (no users.manage) cannot change another user's role.
SELECT pg_temp.as_user('33333333-3333-3333-3333-333333333333');
DO $$
DECLARE n int;
BEGIN
  UPDATE public.profiles SET role = 'employee' WHERE id = '55555555-5555-5555-5555-555555555555';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: manager changed another user role'; END IF;
END $$;

-- Authenticated self-insert cannot claim an elevated role or an organization.
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
BEGIN
  BEGIN
    INSERT INTO public.profiles (id, email, role, organization_id)
    VALUES ('44444444-4444-4444-4444-444444444444', 'dup@example.com', 'organization_admin', NULL);
    RAISE EXCEPTION 'FAIL: authenticated insert assigned an elevated role';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

-- 4. Employee self-update whitelist -------------------------------------------
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
BEGIN
  UPDATE public.employees
  SET phone = '08011111111',
      address = '12 Marina Road',
      emergency_contact_name = 'Pat',
      emergency_contact_phone = '08022222222'
  WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: approved self-service update was blocked'; END IF;

  BEGIN
    UPDATE public.employees SET employee_number = 'HACK' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of employee_number allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET first_name = 'Root' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of first_name allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET last_name = 'Admin' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of last_name allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET email = 'hack@example.com' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of email allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET job_title = 'CEO' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of job_title allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET department_id = NULL WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of department_id allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET manager_id = NULL WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of manager_id allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET employment_type = 'contract' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of employment_type allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET employment_status = 'offboarded' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of employment_status allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET start_date = '2020-01-01' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of start_date allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of organization_id allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.employees SET user_id = '55555555-5555-5555-5555-555555555555' WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: self update of user_id allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Whitelist change bundled with a protected change must still fail.
  BEGIN
    UPDATE public.employees
    SET phone = '08099999999', employee_number = 'HACK2'
    WHERE id = 'e2222222-2222-2222-2222-222222222222';
    RAISE EXCEPTION 'FAIL: mixed whitelist + protected self update allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- 5. HR/Admin retain full employee updates ------------------------------------
SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
BEGIN
  UPDATE public.employees
  SET employment_status = 'suspended', job_title = 'Senior Engineer', phone = '08033333333'
  WHERE id = 'e3333333-3333-3333-3333-333333333333';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: HR admin full employee update was blocked'; END IF;
END $$;

SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
BEGIN
  UPDATE public.employees
  SET employment_status = 'active', job_title = 'Engineer'
  WHERE id = 'e3333333-3333-3333-3333-333333333333';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: org admin full employee update was blocked'; END IF;
END $$;

-- 6. Tenant-safe foreign keys -------------------------------------------------
SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
BEGIN
  BEGIN
    INSERT INTO public.employees (organization_id, employee_number, first_name, last_name, email, department_id)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X-1', 'A', 'A', 'x1@alpha.com', 'd2222222-2222-2222-2222-222222222222');
    RAISE EXCEPTION 'FAIL: cross-tenant department reference was accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;

  BEGIN
    INSERT INTO public.employees (organization_id, employee_number, first_name, last_name, email, manager_id)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X-2', 'B', 'B', 'x2@alpha.com', 'e4444444-4444-4444-4444-444444444444');
    RAISE EXCEPTION 'FAIL: cross-tenant manager reference was accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;

  BEGIN
    UPDATE public.departments
    SET department_head_id = 'e4444444-4444-4444-4444-444444444444'
    WHERE id = 'd1111111-1111-1111-1111-111111111111';
    RAISE EXCEPTION 'FAIL: cross-tenant department head was accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;

  BEGIN
    INSERT INTO public.employees (id, organization_id, employee_number, first_name, last_name, email, manager_id)
    VALUES ('e5555555-5555-5555-5555-555555555555', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X-3', 'C', 'C', 'x3@alpha.com', 'e5555555-5555-5555-5555-555555555555');
    RAISE EXCEPTION 'FAIL: self-manager was accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- Same-org references succeed.
  INSERT INTO public.employees (organization_id, employee_number, first_name, last_name, email, department_id, manager_id)
  VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X-4', 'Dee', 'Same', 'x4@alpha.com',
          'd1111111-1111-1111-1111-111111111111', 'e1111111-1111-1111-1111-111111111111');

  UPDATE public.departments
  SET department_head_id = 'e1111111-1111-1111-1111-111111111111'
  WHERE id = 'd1111111-1111-1111-1111-111111111111';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: same-org department head update was blocked'; END IF;

  -- Client-supplied foreign organization_id is rejected by RLS.
  BEGIN
    INSERT INTO public.employees (organization_id, employee_number, first_name, last_name, email)
    VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'X-5', 'E', 'E', 'x5@beta.com');
    RAISE EXCEPTION 'FAIL: cross-tenant insert was accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

RESET ROLE;

-- 7. ON DELETE SET NULL clears only the reference column ------------------------
DO $$
DECLARE
  org uuid;
  head uuid;
BEGIN
  DELETE FROM public.employees WHERE id = 'e1111111-1111-1111-1111-111111111111';
  SELECT manager_id, organization_id INTO head, org
  FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF head IS NOT NULL THEN RAISE EXCEPTION 'FAIL: manager_id was not cleared on manager delete'; END IF;
  IF org <> 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' THEN RAISE EXCEPTION 'FAIL: organization_id was cleared on manager delete'; END IF;

  SELECT department_head_id INTO head FROM public.departments WHERE id = 'd1111111-1111-1111-1111-111111111111';
  IF head IS NOT NULL THEN RAISE EXCEPTION 'FAIL: department_head_id was not cleared when head was deleted'; END IF;

  DELETE FROM public.departments WHERE id = 'd1111111-1111-1111-1111-111111111111';
  SELECT department_id, organization_id INTO head, org
  FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF head IS NOT NULL THEN RAISE EXCEPTION 'FAIL: department_id was not cleared on department delete'; END IF;
  IF org <> 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' THEN RAISE EXCEPTION 'FAIL: organization_id was cleared on department delete'; END IF;
END $$;

-- 8. Service-role bootstrap (auth.uid() IS NULL) still works --------------------
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$
DECLARE new_user uuid := '77777777-7777-7777-7777-777777777777';
DECLARE new_org uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
BEGIN
  INSERT INTO auth.users (id, email) VALUES (new_user, 'bootstrap@example.com');
  INSERT INTO public.organizations (id, name, slug) VALUES (new_org, 'Bootstrap Co', 'bootstrap-co');
  INSERT INTO public.profiles (id, organization_id, email, role, status)
  VALUES (new_user, new_org, 'bootstrap@example.com', 'organization_admin', 'active');
  INSERT INTO public.employees (organization_id, user_id, employee_number, first_name, last_name, email, job_title)
  VALUES (new_org, new_user, 'EMP-001', 'Boot', 'Strap', 'bootstrap@example.com', 'Administrator');
END $$;

-- 9. RBAC role-assignment hardening --------------------------------------------
-- Covers 20260103000000_phase2_rbac_role_assignment.sql: auth_can_assign_role(),
-- the organization-scoped auth_has_permission(), the split profile_roles policies,
-- and the reserved system role names.
--
-- Runs as the table owner at this point (RESET ROLE above), so the fixtures below
-- are created with RLS bypassed, exactly like the service-role client. Every row
-- is discarded by the final ROLLBACK.

-- 9.0 Preflight: the catalog rows this section depends on.
DO $$
DECLARE missing text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.roles
    WHERE name = 'organization_admin' AND organization_id IS NULL AND is_system_role
  ) THEN
    RAISE EXCEPTION 'FAIL: section 9 preflight - no global organization_admin system role; apply supabase/seed/seed.sql';
  END IF;

  SELECT string_agg(k, ', ') INTO missing
  FROM unnest(ARRAY['users.manage', 'employees.view', 'organization.manage', 'documents.manage']) AS k
  WHERE NOT EXISTS (SELECT 1 FROM public.permissions p WHERE p.key = k);

  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: section 9 preflight - missing permission key(s): %', missing;
  END IF;
END $$;

-- 9.1 Fixtures.
-- The global HR system role is created only when the deployment is missing it, so
-- this section behaves identically on a seeded and on a drifted database.
INSERT INTO public.roles (id, organization_id, name, description, is_system_role)
SELECT '9a000000-0000-0000-0000-000000000001', NULL, 'hr_admin', 'Verification fixture: global HR system role', TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM public.roles
  WHERE name = 'hr_admin' AND organization_id IS NULL AND is_system_role
);

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.name = 'hr_admin' AND r.organization_id IS NULL AND r.is_system_role
  AND p.key IN ('users.manage', 'employees.view')
ON CONFLICT DO NOTHING;

INSERT INTO public.roles (id, organization_id, name, description, is_system_role) VALUES
  ('9a000000-0000-0000-0000-00000000000a', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'alpha_reviewer', 'Verification fixture: custom role owned by Alpha Co', FALSE),
  ('9a000000-0000-0000-0000-00000000000b', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
   'beta_reviewer', 'Verification fixture: custom role owned by Beta Co', FALSE),
  -- Permitted by chk_roles_reserved_names (the constraint only covers
  -- organization-scoped rows) and therefore the sharpest test of the
  -- is_system_role requirement in the profiles.role fallback.
  ('9a000000-0000-0000-0000-00000000000c', NULL,
   'manager', 'Verification fixture: global NON-system role named manager', FALSE);

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '9a000000-0000-0000-0000-00000000000a', id FROM public.permissions WHERE key = 'documents.manage'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '9a000000-0000-0000-0000-00000000000b', id FROM public.permissions WHERE key = 'organization.manage'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '9a000000-0000-0000-0000-00000000000c', id FROM public.permissions WHERE key = 'organization.manage'
ON CONFLICT DO NOTHING;

-- Positive controls, so the negative assertions below cannot pass vacuously.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = '9a000000-0000-0000-0000-00000000000b' AND p.key = 'organization.manage'
  ) THEN
    RAISE EXCEPTION 'FAIL: beta_reviewer fixture is missing organization.manage';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = '9a000000-0000-0000-0000-00000000000c' AND p.key = 'organization.manage'
  ) THEN
    RAISE EXCEPTION 'FAIL: global non-system manager fixture is missing organization.manage';
  END IF;
END $$;

SET ROLE authenticated;

-- 9.2 (F, precondition) The employee does not yet hold the custom role permission.
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
BEGIN
  IF public.auth_has_permission('documents.manage') THEN
    RAISE EXCEPTION 'FAIL: employee already has documents.manage before any assignment';
  END IF;
END $$;

-- 9.3 (A, B, C, D, E) What a users.manage holder may and may not assign.
SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222'); -- hr admin
DO $$
DECLARE admin_role uuid;
BEGIN
  -- A. HR admin does not hold organization.manage.
  IF public.auth_has_permission('organization.manage') THEN
    RAISE EXCEPTION 'FAIL: HR admin holds organization.manage';
  END IF;

  -- B. HR admin does hold users.manage, so every negative result below is a
  -- decision made by auth_can_assign_role() and not a missing precondition.
  IF NOT public.auth_has_permission('users.manage') THEN
    RAISE EXCEPTION 'FAIL: HR admin does not hold users.manage';
  END IF;

  SELECT id INTO admin_role FROM public.roles
  WHERE name = 'organization_admin' AND organization_id IS NULL AND is_system_role;
  IF admin_role IS NULL THEN
    RAISE EXCEPTION 'FAIL: global organization_admin role is not visible to HR admin';
  END IF;

  -- C. The global organization_admin role is bootstrap-only.
  BEGIN
    INSERT INTO public.profile_roles (profile_id, role_id)
    VALUES ('44444444-4444-4444-4444-444444444444', admin_role);
    RAISE EXCEPTION 'FAIL: HR admin granted another user the global organization_admin role';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO public.profile_roles (profile_id, role_id)
    VALUES ('22222222-2222-2222-2222-222222222222', admin_role);
    RAISE EXCEPTION 'FAIL: HR admin self-granted the global organization_admin role';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- D. A role owned by another organization is not assignable, even though its id
  -- is known here (the roles SELECT policy hides it, but ids are guessable).
  BEGIN
    INSERT INTO public.profile_roles (profile_id, role_id)
    VALUES ('44444444-4444-4444-4444-444444444444', '9a000000-0000-0000-0000-00000000000b');
    RAISE EXCEPTION 'FAIL: HR admin assigned a role owned by another organization';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- E. An own-organization custom role is assignable.
  INSERT INTO public.profile_roles (profile_id, role_id)
  VALUES ('44444444-4444-4444-4444-444444444444', '9a000000-0000-0000-0000-00000000000a');
END $$;

-- 9.4 (F) The assignment that was allowed does grant its permission.
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
BEGIN
  IF NOT public.auth_has_permission('documents.manage') THEN
    RAISE EXCEPTION 'FAIL: same-organization role assignment did not grant documents.manage';
  END IF;
END $$;

-- 9.5 (H, part 2) A global role that is not a system role cannot satisfy the
-- profiles.role fallback. This is the shadowing case that survives the reserved
-- name constraint, since that constraint only applies to organization-scoped rows.
SELECT pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- profiles.role = 'manager'
DO $$
BEGIN
  IF public.auth_has_permission('organization.manage') THEN
    RAISE EXCEPTION 'FAIL: a global non-system role named manager satisfied the profiles.role fallback';
  END IF;
END $$;

RESET ROLE;

-- 9.6 (H, part 1) An organization-scoped role may not reuse a system role name,
-- so the original shadowing attempt is now unrepresentable rather than merely
-- ineffective. Checked as the owner: a CHECK constraint is not a privilege.
DO $$
BEGIN
  BEGIN
    INSERT INTO public.roles (id, organization_id, name, description, is_system_role)
    VALUES ('9a000000-0000-0000-0000-00000000000d', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
            'hr_admin', 'Verification fixture: shadowing attempt', FALSE);
    RAISE EXCEPTION 'FAIL: an organization-scoped role named hr_admin was accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

-- 9.7 (G) Even when a cross-organization assignment row exists - inserted here
-- with RLS bypassed, as a legacy row or a compromised service-role path would
-- leave it - auth_has_permission() must ignore it. This is the second, independent
-- half of the defence: the policy blocks the write, the function distrusts the row.
INSERT INTO public.profile_roles (profile_id, role_id)
VALUES ('22222222-2222-2222-2222-222222222222', '9a000000-0000-0000-0000-00000000000b');

-- 9.8 (I) The service-role bootstrap path can still create the organization_admin
-- assignment for the profile created in section 8. It bypasses RLS, so the
-- restriction in 9.3 (C) does not apply to it; that asymmetry is intended.
DO $$
DECLARE admin_role uuid;
BEGIN
  SELECT id INTO admin_role FROM public.roles
  WHERE name = 'organization_admin' AND organization_id IS NULL AND is_system_role;

  INSERT INTO public.profile_roles (profile_id, role_id)
  VALUES ('77777777-7777-7777-7777-777777777777', admin_role);

  IF NOT EXISTS (
    SELECT 1 FROM public.profile_roles
    WHERE profile_id = '77777777-7777-7777-7777-777777777777' AND role_id = admin_role
  ) THEN
    RAISE EXCEPTION 'FAIL: bootstrap organization_admin assignment was not created';
  END IF;
END $$;

SET ROLE authenticated;

SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
DECLARE n int;
BEGIN
  -- G. The cross-organization row from 9.7 grants nothing.
  IF public.auth_has_permission('organization.manage') THEN
    RAISE EXCEPTION 'FAIL: a cross-organization profile_roles row granted organization.manage';
  END IF;

  -- Removal is intentionally not gated on auth_can_assign_role(), so a bad or
  -- legacy assignment stays removable by the organization's user managers.
  DELETE FROM public.profile_roles
  WHERE profile_id = '22222222-2222-2222-2222-222222222222'
    AND role_id = '9a000000-0000-0000-0000-00000000000b';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN
    RAISE EXCEPTION 'FAIL: a cross-organization role assignment could not be removed (rows=%)', n;
  END IF;
END $$;

RESET ROLE;

-- 10. Suspended and offboarded employees cannot use the database ----------------
-- Covers 20260105000000_phase2_employee_status_access.sql.
-- auth_employee_access_blocked() plus the restrictive policies must refuse every
-- authenticated command, including for hr_admin and organization_admin. The
-- employee row, profile role, and manager link are still there afterwards, and
-- an active administrator can set the status back.
--
-- Runs as the table owner at this point. JWT claims left by section 9 are
-- cleared before owner writes so the column-protection triggers, which key off
-- auth.uid() rather than the current role, stay out of the way.

SELECT set_config('request.jwt.claim.sub', '', true);

INSERT INTO public.employees (
  id, organization_id, user_id, employee_number, first_name, last_name, email, employment_status
) VALUES
  ('eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '11111111-1111-1111-1111-111111111111', 'ADM-1', 'Ada', 'Admin', 'admin-alpha@example.com', 'active'),
  ('ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '22222222-2222-2222-2222-222222222222', 'HR-1', 'Helen', 'Hr', 'hr-alpha@example.com', 'active');

INSERT INTO auth.users (id, email) VALUES
  ('88888888-8888-8888-8888-888888888888', 'unlinked-alpha@example.com');

INSERT INTO public.profiles (id, organization_id, email, role, status) VALUES
  ('88888888-8888-8888-8888-888888888888', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'unlinked-alpha@example.com', 'organization_admin', 'active');

-- A suspended row in another organization must not affect the caller's own org.
INSERT INTO public.employees (
  id, organization_id, user_id, employee_number, first_name, last_name, email, employment_status
) VALUES
  ('eccccccc-cccc-cccc-cccc-cccccccccccc', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
   '44444444-4444-4444-4444-444444444444', 'XORG-1', 'Eve', 'Otherorg', 'eve-beta@example.com', 'suspended');

-- The restore steps below need employees.update. A drifted catalog's freshly
-- created hr_admin fixture (section 9) only has users.manage and employees.view.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'employees.update'
WHERE r.organization_id IS NULL
  AND r.is_system_role
  AND r.name IN ('organization_admin', 'hr_admin')
ON CONFLICT DO NOTHING;

SET ROLE authenticated;

-- 10.1 Active employees, including elevated roles, can read. Invited is not a block.
SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: active organization admin is blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot see own employee row (count=%)', n; END IF;
END $$;

SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: active HR admin is blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n < 1 THEN RAISE EXCEPTION 'FAIL: active HR admin cannot see organization employees'; END IF;
END $$;

SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: active employee is blocked by a suspended row in another organization';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot see own row (count=%)', n; END IF;
END $$;

-- 10.2 No linked employee row is not a block, even for an organization admin.
SELECT pg_temp.as_user('88888888-8888-8888-8888-888888888888');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: user with no employee row is blocked';
  END IF;
  SELECT count(*) INTO n FROM public.profiles WHERE id = '88888888-8888-8888-8888-888888888888';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: unlinked user cannot read own profile (count=%)', n; END IF;
END $$;

-- 10.3 invited and onboarding keep access.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees SET employment_status = 'invited' WHERE id = 'e2222222-2222-2222-2222-222222222222';
SET ROLE authenticated;
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: invited employee is blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: invited employee cannot see own row (count=%)', n; END IF;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees SET employment_status = 'onboarding' WHERE id = 'e2222222-2222-2222-2222-222222222222';
SET ROLE authenticated;
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: onboarding employee is blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: onboarding employee cannot see own row (count=%)', n; END IF;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees SET employment_status = 'active' WHERE id = 'e2222222-2222-2222-2222-222222222222';

-- 10.4 A suspended organization admin loses every table, then an active HR
-- admin restores the row in place.
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees SET employment_status = 'suspended' WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

SET ROLE authenticated;
SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE n int;
BEGIN
  IF NOT public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: suspended organization admin is not blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read employees (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.profiles;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read profiles (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.permissions;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read permissions (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.profile_roles;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read profile roles (count=%)', n; END IF;

  UPDATE public.employees SET phone = '0000000000' WHERE id = 'e2222222-2222-2222-2222-222222222222';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated an employee (rows=%)', n; END IF;

  BEGIN
    INSERT INTO public.organizations (name, slug) VALUES ('Blocked Org', 'blocked-org-status');
    RAISE EXCEPTION 'FAIL: suspended organization admin created an organization';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- The active HR admin still can, and the restore does not delete the row.
SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
BEGIN
  UPDATE public.employees
  SET employment_status = 'active'
  WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active HR admin could not restore a suspended employee'; END IF;
END $$;

SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE
  n int;
  number text;
  mgr uuid;
  assigned_role text;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: restored organization admin is still blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: restored organization admin cannot see own row (count=%)', n; END IF;
  SELECT employee_number, manager_id INTO number, mgr
  FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF number <> 'ADM-1' THEN RAISE EXCEPTION 'FAIL: restoring access changed employee_number'; END IF;
  IF mgr IS NOT NULL THEN RAISE EXCEPTION 'FAIL: restoring access changed manager_id'; END IF;
  SELECT role INTO assigned_role FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111';
  IF assigned_role <> 'organization_admin' THEN
    RAISE EXCEPTION 'FAIL: restoring access changed profiles.role to %', assigned_role;
  END IF;
END $$;

-- 10.5 An offboarded HR admin cannot use that role. The active organization
-- admin restores the same row.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees SET employment_status = 'offboarded' WHERE id = 'ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

SET ROLE authenticated;
SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
DECLARE n int;
BEGIN
  IF NOT public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: offboarded HR admin is not blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded HR admin can read employees (count=%)', n; END IF;
  UPDATE public.employees SET employment_status = 'active' WHERE id = 'ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded HR admin restored their own status (rows=%)', n; END IF;
END $$;

SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE assigned_role text;
BEGIN
  UPDATE public.employees
  SET employment_status = 'active'
  WHERE id = 'ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active organization admin could not restore an offboarded HR admin'; END IF;
  SELECT role INTO assigned_role FROM public.profiles WHERE id = '22222222-2222-2222-2222-222222222222';
  IF assigned_role <> 'hr_admin' THEN
    RAISE EXCEPTION 'FAIL: restoring an offboarded HR admin changed profiles.role to %', assigned_role;
  END IF;
END $$;

SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: restored HR admin is still blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: restored HR admin employee row is missing (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE employee_number = 'HR-1';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: restored HR admin employee_number changed (count=%)', n; END IF;
END $$;

-- 10.6 A suspended employee cannot keep using an existing session's JWT.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees SET employment_status = 'suspended' WHERE id = 'e2222222-2222-2222-2222-222222222222';

SET ROLE authenticated;
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF NOT public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: suspended employee is not blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended employee can still read own row (count=%)', n; END IF;
  UPDATE public.employees SET phone = '08000000000' WHERE id = 'e2222222-2222-2222-2222-222222222222';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended employee updated own row (rows=%)', n; END IF;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees SET employment_status = 'offboarded' WHERE id = 'e2222222-2222-2222-2222-222222222222';

SET ROLE authenticated;
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF NOT public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: offboarded employee is not blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can still read own row (count=%)', n; END IF;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);

DO $$
DECLARE
  number text;
  mgr uuid;
  assigned_role text;
BEGIN
  SELECT employee_number, manager_id INTO number, mgr
  FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF number <> 'EMP-1' THEN RAISE EXCEPTION 'FAIL: status changes rewrote employee_number to %', number; END IF;
  IF mgr IS NOT NULL THEN RAISE EXCEPTION 'FAIL: status changes rewrote manager_id'; END IF;
  SELECT role INTO assigned_role FROM public.profiles WHERE id = '44444444-4444-4444-4444-444444444444';
  IF assigned_role <> 'employee' THEN RAISE EXCEPTION 'FAIL: status changes rewrote profiles.role to %', assigned_role; END IF;

  UPDATE public.employees SET employment_status = 'active' WHERE id = 'e2222222-2222-2222-2222-222222222222';
END $$;

SET ROLE authenticated;
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: employee set back to active is still blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: reactivated employee cannot see own row (count=%)', n; END IF;
END $$;

RESET ROLE;

-- 11. Direct authenticated coverage of every RLS table -------------------------
-- Covers 20260105000000_phase2_employee_status_access.sql beyond section 10.
-- Every denial below is a SQL session: SET ROLE authenticated and
-- request.jwt.claim.sub set to the caller's auth user id. That is the session
-- PostgREST opens for a still-valid access token. No Next.js process is involved.
--
-- The duplicate-user query is the same SELECT as
-- supabase/verification/employee_user_id_duplicates.sql. It does not write.

-- 11.0 The read-only duplicate detector finds the intentional cross-organization
-- link from section 10, and that link does not block the Alpha employee.
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n
  FROM (
    SELECT e.user_id
    FROM public.employees e
    WHERE e.user_id IS NOT NULL
    GROUP BY e.user_id
    HAVING count(*) > 1
  ) duplicates
  WHERE user_id = '44444444-4444-4444-4444-444444444444';
  IF n <> 1 THEN
    RAISE EXCEPTION 'FAIL: duplicate user_id query missed the intentional two-organization link (count=%)', n;
  END IF;
END $$;

SET ROLE authenticated;
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: cross-organization duplicate user_id blocked the caller';
  END IF;
  IF auth.uid() <> '44444444-4444-4444-4444-444444444444' THEN
    RAISE EXCEPTION 'FAIL: authenticated JWT identity was not the employee under test';
  END IF;
END $$;

-- 11.1 An active organization admin keeps the writes their existing policies allow.
SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: active organization admin is blocked before section 11 writes';
  END IF;

  UPDATE public.organizations SET industry = 'Access Probe' WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active organization admin could not update their organization'; END IF;

  UPDATE public.profiles SET first_name = 'Ada' WHERE id = '11111111-1111-1111-1111-111111111111';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active organization admin could not update their profile'; END IF;

  INSERT INTO public.departments (id, organization_id, name)
  VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Access Probe');

  INSERT INTO public.roles (id, organization_id, name, description, is_system_role)
  VALUES ('9a000000-0000-0000-0000-0000000000e1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          'access_probe', 'Section 11 custom role', FALSE);
  UPDATE public.roles SET description = 'Section 11 custom role renamed'
  WHERE id = '9a000000-0000-0000-0000-0000000000e1';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active organization admin could not update a custom role'; END IF;

  UPDATE public.employees SET phone = '08044444444' WHERE id = 'e3333333-3333-3333-3333-333333333333';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active organization admin could not update another employee'; END IF;

  INSERT INTO public.employees (
    id, organization_id, employee_number, first_name, last_name, email
  ) VALUES (
    'e0d11111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'DEL-1', 'Del', 'Me', 'del-1@alpha.com'
  );
  DELETE FROM public.employees WHERE id = 'e0d11111-1111-1111-1111-111111111111';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active organization admin could not delete an employee'; END IF;

  INSERT INTO public.profile_roles (profile_id, role_id)
  VALUES ('55555555-5555-5555-5555-555555555555', '9a000000-0000-0000-0000-00000000000a');

  INSERT INTO public.organizations (id, name, slug)
  VALUES ('d0d0d0d0-d0d0-d0d0-d0d0-d0d0d0d0d0d0', 'Probe Org', 'probe-org-status');

  SELECT count(*) INTO n FROM public.organizations WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot read their organization'; END IF;
  SELECT count(*) INTO n FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot read their profile'; END IF;
  SELECT count(*) INTO n FROM public.departments WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot read the department they created'; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot read their employee row'; END IF;
  SELECT count(*) INTO n FROM public.roles WHERE is_system_role OR organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n < 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot read roles'; END IF;
  SELECT count(*) INTO n FROM public.permissions;
  IF n < 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot read permissions'; END IF;
  SELECT count(*) INTO n FROM public.role_permissions;
  IF n < 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot read role permissions'; END IF;
  SELECT count(*) INTO n FROM public.profile_roles
  WHERE profile_id = '55555555-5555-5555-5555-555555555555'
    AND role_id = '9a000000-0000-0000-0000-00000000000a';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active organization admin cannot read the role assignment they created'; END IF;

  -- permissions and role_permissions have no authenticated write policy. The
  -- restrictive policies must not open one.
  BEGIN
    INSERT INTO public.permissions (key, description) VALUES ('section11.probe', 'must not insert');
    RAISE EXCEPTION 'FAIL: active organization admin inserted a permission';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.role_permissions (role_id, permission_id)
    VALUES ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'FAIL: active organization admin inserted a role permission';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  DELETE FROM public.organizations WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: authenticated organization delete is now permitted (rows=%)', n; END IF;
  DELETE FROM public.profiles WHERE id = '22222222-2222-2222-2222-222222222222';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: authenticated profile delete is now permitted (rows=%)', n; END IF;
END $$;

-- 11.2 An active employee keeps self-service and catalog reads, and still cannot delete.
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.organizations WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot read their organization'; END IF;
  SELECT count(*) INTO n FROM public.profiles WHERE id = '44444444-4444-4444-4444-444444444444';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot read their profile'; END IF;
  SELECT count(*) INTO n FROM public.departments WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot read an organization department'; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot read their own row'; END IF;
  SELECT count(*) INTO n FROM public.roles WHERE is_system_role;
  IF n < 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot read system roles'; END IF;
  SELECT count(*) INTO n FROM public.permissions;
  IF n < 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot read permissions'; END IF;
  SELECT count(*) INTO n FROM public.role_permissions;
  IF n < 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot read role permissions'; END IF;
  SELECT count(*) INTO n FROM public.profile_roles
  WHERE profile_id = '44444444-4444-4444-4444-444444444444';
  IF n < 1 THEN RAISE EXCEPTION 'FAIL: active employee cannot read their role assignment'; END IF;

  UPDATE public.employees SET phone = '08055555555' WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active employee self-service phone update was blocked'; END IF;

  DELETE FROM public.employees WHERE id = 'e3333333-3333-3333-3333-333333333333';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: active employee deleted another employee (rows=%)', n; END IF;
END $$;

-- 11.3 An organization admin can suspend their own employee row. PostgreSQL
-- applies the restrictive WITH CHECK during that UPDATE while
-- auth_employee_access_blocked() still sees the pre-update status, so the write
-- commits. The next statement in the same session is blocked and cannot undo it.
SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE n int;
BEGIN
  UPDATE public.employees
  SET employment_status = 'suspended'
  WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    AND user_id = auth.uid();
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN
    RAISE EXCEPTION 'FAIL: organization admin self-suspend updated % rows; expected the pre-update status to allow exactly one row', n;
  END IF;
  IF NOT public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: organization admin is not blocked on the next statement after self-suspend';
  END IF;
  IF auth.uid() IS DISTINCT FROM '11111111-1111-1111-1111-111111111111' THEN
    RAISE EXCEPTION 'FAIL: self-suspend dropped the caller JWT identity';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: self-suspended organization admin can still read their employee row'; END IF;
  UPDATE public.employees
  SET employment_status = 'active'
  WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: self-suspended organization admin restored their own row (rows=%)', n; END IF;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$
DECLARE
  status text;
  number text;
  assigned_role text;
BEGIN
  SELECT employment_status, employee_number INTO status, number
  FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF status <> 'suspended' THEN RAISE EXCEPTION 'FAIL: self-suspend did not persist employment_status (status=%)', status; END IF;
  IF number <> 'ADM-1' THEN RAISE EXCEPTION 'FAIL: self-suspend changed employee_number to %', number; END IF;
  SELECT role INTO assigned_role FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111';
  IF assigned_role <> 'organization_admin' THEN
    RAISE EXCEPTION 'FAIL: self-suspend changed profiles.role to %', assigned_role;
  END IF;
END $$;

-- 11.4 Suspended organization admin, still presenting the same JWT, is denied
-- on all eight tables. Reads return no rows. Updates and deletes match nothing.
-- Inserts raise insufficient_privilege. The token itself is still the admin's id.
SET ROLE authenticated;
SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE n int;
BEGIN
  IF auth.uid() IS DISTINCT FROM '11111111-1111-1111-1111-111111111111' THEN
    RAISE EXCEPTION 'FAIL: suspended administrator request lost its access-token identity';
  END IF;
  IF NOT public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: suspended organization admin JWT is not blocked at the database';
  END IF;

  SELECT count(*) INTO n FROM public.organizations;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read organizations (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.profiles;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read profiles (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.departments;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read departments (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read employees (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.roles;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read roles (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.permissions;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read permissions (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.role_permissions;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read role permissions (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.profile_roles;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin can read profile roles (count=%)', n; END IF;

  UPDATE public.organizations SET industry = 'hack' WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated an organization (rows=%)', n; END IF;
  UPDATE public.profiles SET first_name = 'hack' WHERE id = '11111111-1111-1111-1111-111111111111';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated a profile (rows=%)', n; END IF;
  UPDATE public.departments SET name = 'hack' WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated a department (rows=%)', n; END IF;
  UPDATE public.employees SET phone = '000' WHERE id = 'e2222222-2222-2222-2222-222222222222';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated an employee (rows=%)', n; END IF;
  UPDATE public.roles SET description = 'hack' WHERE id = '9a000000-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated a role (rows=%)', n; END IF;
  UPDATE public.permissions SET description = 'hack' WHERE key = 'employees.view';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated a permission (rows=%)', n; END IF;
  UPDATE public.role_permissions SET role_id = role_id
  WHERE role_id = '20000000-0000-0000-0000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated role permissions (rows=%)', n; END IF;
  UPDATE public.profile_roles SET role_id = role_id
  WHERE profile_id = '55555555-5555-5555-5555-555555555555';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin updated a profile role (rows=%)', n; END IF;

  DELETE FROM public.organizations WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin deleted an organization (rows=%)', n; END IF;
  DELETE FROM public.profiles WHERE id = '22222222-2222-2222-2222-222222222222';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin deleted a profile (rows=%)', n; END IF;
  DELETE FROM public.departments WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin deleted a department (rows=%)', n; END IF;
  DELETE FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin deleted an employee (rows=%)', n; END IF;
  DELETE FROM public.roles WHERE id = '9a000000-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin deleted a role (rows=%)', n; END IF;
  DELETE FROM public.permissions WHERE key = 'employees.view';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin deleted a permission (rows=%)', n; END IF;
  DELETE FROM public.role_permissions WHERE role_id = '20000000-0000-0000-0000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin deleted role permissions (rows=%)', n; END IF;
  DELETE FROM public.profile_roles
  WHERE profile_id = '55555555-5555-5555-5555-555555555555'
    AND role_id = '9a000000-0000-0000-0000-00000000000a';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin deleted a profile role (rows=%)', n; END IF;

  BEGIN
    INSERT INTO public.organizations (name, slug) VALUES ('Blocked Again', 'blocked-again-status');
    RAISE EXCEPTION 'FAIL: suspended organization admin inserted an organization';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.profiles (id, email, role) VALUES ('11111111-1111-1111-1111-111111111111', 'admin-alpha@example.com', 'organization_admin');
    RAISE EXCEPTION 'FAIL: suspended organization admin inserted a profile';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.departments (organization_id, name)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Blocked Dept');
    RAISE EXCEPTION 'FAIL: suspended organization admin inserted a department';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.employees (organization_id, employee_number, first_name, last_name, email)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'BLK-1', 'Block', 'Ed', 'blocked-insert@alpha.com');
    RAISE EXCEPTION 'FAIL: suspended organization admin inserted an employee';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.roles (organization_id, name, is_system_role)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'blocked_probe', FALSE);
    RAISE EXCEPTION 'FAIL: suspended organization admin inserted a role';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.permissions (key, description) VALUES ('blocked.probe', 'no');
    RAISE EXCEPTION 'FAIL: suspended organization admin inserted a permission';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.role_permissions (role_id, permission_id)
    VALUES ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'FAIL: suspended organization admin inserted a role permission';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.profile_roles (profile_id, role_id)
    VALUES ('33333333-3333-3333-3333-333333333333', '9a000000-0000-0000-0000-00000000000a');
    RAISE EXCEPTION 'FAIL: suspended organization admin inserted a profile role';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.departments WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: suspended session removed a department (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.roles WHERE id = '9a000000-0000-0000-0000-0000000000e1';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: suspended session removed a custom role (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: suspended session removed an employee (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.profile_roles
  WHERE profile_id = '55555555-5555-5555-5555-555555555555'
    AND role_id = '9a000000-0000-0000-0000-00000000000a';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: suspended session removed a role assignment (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.profile_roles
  WHERE profile_id = '44444444-4444-4444-4444-444444444444'
    AND role_id = '9a000000-0000-0000-0000-00000000000a';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: suspended session removed the employee role assignment from section 9'; END IF;
END $$;

-- 11.5 The still-active HR admin reactivates the organization admin in place.
SET ROLE authenticated;
SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
DECLARE assigned_role text;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: active HR admin became blocked while restoring someone else';
  END IF;
  UPDATE public.employees
  SET employment_status = 'active'
  WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active HR admin could not reactivate the self-suspended organization admin'; END IF;
  SELECT role INTO assigned_role FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111';
  IF assigned_role <> 'organization_admin' THEN
    RAISE EXCEPTION 'FAIL: reactivation changed profiles.role to %', assigned_role;
  END IF;
END $$;

SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE
  n int;
  number text;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: reactivated organization admin is still blocked';
  END IF;
  SELECT employee_number INTO number FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF number <> 'ADM-1' THEN RAISE EXCEPTION 'FAIL: reactivation changed employee_number to %', number; END IF;

  DELETE FROM public.departments WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: reactivated organization admin could not delete a department'; END IF;
  DELETE FROM public.roles WHERE id = '9a000000-0000-0000-0000-0000000000e1';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: reactivated organization admin could not delete a custom role'; END IF;
  DELETE FROM public.profile_roles
  WHERE profile_id = '55555555-5555-5555-5555-555555555555'
    AND role_id = '9a000000-0000-0000-0000-00000000000a';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: reactivated organization admin could not delete a role assignment (rows=%)', n; END IF;
END $$;

-- Put the department back so the offboarded-employee read denial is measured
-- against a row an active employee is allowed to see.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
INSERT INTO public.departments (id, organization_id, name)
VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Access Probe');

-- 11.6 Offboarded employee, same JWT, all eight tables. An active organization
-- admin then restores that same row.
SET ROLE authenticated;
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.departments WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: employee lost department visibility before offboarding (count=%)', n; END IF;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees
SET employment_status = 'offboarded'
WHERE id = 'e2222222-2222-2222-2222-222222222222';

SET ROLE authenticated;
SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF auth.uid() IS DISTINCT FROM '44444444-4444-4444-4444-444444444444' THEN
    RAISE EXCEPTION 'FAIL: offboarded employee request lost its access-token identity';
  END IF;
  IF NOT public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: offboarded employee JWT is not blocked at the database';
  END IF;

  SELECT count(*) INTO n FROM public.organizations;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can read organizations (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.profiles;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can read profiles (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.departments;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can read departments (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.employees;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can read employees (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.roles;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can read roles (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.permissions;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can read permissions (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.role_permissions;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can read role permissions (count=%)', n; END IF;
  SELECT count(*) INTO n FROM public.profile_roles;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee can read profile roles (count=%)', n; END IF;

  UPDATE public.employees SET phone = '08066666666' WHERE id = 'e2222222-2222-2222-2222-222222222222';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee updated their own phone (rows=%)', n; END IF;
  DELETE FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee deleted their own row (rows=%)', n; END IF;
  DELETE FROM public.departments WHERE id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee deleted a department (rows=%)', n; END IF;
  DELETE FROM public.profile_roles WHERE profile_id = '44444444-4444-4444-4444-444444444444';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: offboarded employee deleted a role assignment (rows=%)', n; END IF;

  BEGIN
    INSERT INTO public.organizations (name, slug) VALUES ('Offboarded Org', 'offboarded-org-status');
    RAISE EXCEPTION 'FAIL: offboarded employee inserted an organization';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.employees (organization_id, employee_number, first_name, last_name, email)
    VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'OFF-1', 'Off', 'Board', 'offboard-insert@alpha.com');
    RAISE EXCEPTION 'FAIL: offboarded employee inserted an employee';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE
  number text;
  assigned_role text;
BEGIN
  UPDATE public.employees
  SET employment_status = 'active'
  WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: active organization admin could not reactivate an offboarded employee'; END IF;
  SELECT employee_number INTO number FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF number <> 'EMP-1' THEN RAISE EXCEPTION 'FAIL: reactivating an offboarded employee changed employee_number to %', number; END IF;
  SELECT role INTO assigned_role FROM public.profiles WHERE id = '44444444-4444-4444-4444-444444444444';
  IF assigned_role <> 'employee' THEN
    RAISE EXCEPTION 'FAIL: reactivating an offboarded employee changed profiles.role to %', assigned_role;
  END IF;
END $$;

SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: reactivated employee is still blocked';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: reactivated employee cannot read their own row (count=%)', n; END IF;
  UPDATE public.employees SET phone = '08077777777' WHERE id = 'e2222222-2222-2222-2222-222222222222';
  IF NOT FOUND THEN RAISE EXCEPTION 'FAIL: reactivated employee cannot update their own phone'; END IF;
END $$;

-- 11.7 With every administrator suspended, an authenticated JWT cannot restore
-- them. service_role, which bypasses RLS, can, once auth.uid() is cleared so
-- the column-protection trigger treats the write as the service-role path.
-- Role assignments and employee numbers stay on the rows.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
UPDATE public.employees
SET employment_status = 'suspended'
WHERE id IN (
  'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
);

SET ROLE authenticated;
SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE n int;
BEGIN
  UPDATE public.employees SET employment_status = 'active' WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended organization admin restored themselves while no other admin was active (rows=%)', n; END IF;
END $$;

SELECT pg_temp.as_user('22222222-2222-2222-2222-222222222222');
DO $$
DECLARE n int;
BEGIN
  UPDATE public.employees SET employment_status = 'active' WHERE id = 'ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: suspended HR admin restored themselves (rows=%)', n; END IF;
END $$;

SELECT pg_temp.as_user('44444444-4444-4444-4444-444444444444');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: active employee was blocked because administrators were suspended';
  END IF;
  UPDATE public.employees SET employment_status = 'active' WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: an active employee restored a suspended administrator (rows=%)', n; END IF;
END $$;

RESET ROLE;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'service_role' AND rolbypassrls
  ) THEN
    RAISE EXCEPTION 'FAIL: section 11.7 requires a service_role with BYPASSRLS. On Supabase that role already exists; do not grant BYPASSRLS to authenticated.';
  END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', '', true);
SET ROLE service_role;
DO $$
DECLARE n int;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: service-role recovery ran with a user JWT still set';
  END IF;
  UPDATE public.employees
  SET employment_status = 'active'
  WHERE id IN (
    'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
  );
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 2 THEN RAISE EXCEPTION 'FAIL: service_role restored % administrator rows, expected 2', n; END IF;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$
DECLARE
  number text;
  assigned_role text;
  n int;
BEGIN
  SELECT employee_number INTO number FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF number <> 'ADM-1' THEN RAISE EXCEPTION 'FAIL: service-role recovery changed employee_number to %', number; END IF;
  SELECT employee_number INTO number FROM public.employees WHERE id = 'ebbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  IF number <> 'HR-1' THEN RAISE EXCEPTION 'FAIL: service-role recovery changed the HR employee_number to %', number; END IF;
  SELECT role INTO assigned_role FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111';
  IF assigned_role <> 'organization_admin' THEN
    RAISE EXCEPTION 'FAIL: service-role recovery changed profiles.role to %', assigned_role;
  END IF;
  SELECT count(*) INTO n FROM public.profile_roles
  WHERE profile_id = '44444444-4444-4444-4444-444444444444'
    AND role_id = '9a000000-0000-0000-0000-00000000000a';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: service-role recovery removed an existing role assignment'; END IF;
END $$;

SET ROLE authenticated;
SELECT pg_temp.as_user('11111111-1111-1111-1111-111111111111');
DO $$
DECLARE n int;
BEGIN
  IF public.auth_employee_access_blocked() THEN
    RAISE EXCEPTION 'FAIL: organization admin is still blocked after service-role recovery';
  END IF;
  SELECT count(*) INTO n FROM public.employees WHERE id = 'eaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: recovered organization admin cannot read their employee row (count=%)', n; END IF;
END $$;

RESET ROLE;

ROLLBACK;
