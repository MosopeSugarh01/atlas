-- Live database verification for Atlas Phase 2 Stage 1.
-- This script is NOT part of the Vitest suite. The unit tests under tests/security
-- simulate the same rules; this script is what actually proves RLS, triggers,
-- and foreign keys against PostgreSQL.
--
-- Prerequisites (a local Postgres with a Supabase-shaped auth stub is enough):
--   * Migrations applied in order, including 20260102000000_phase2_employee_access.sql
--   * auth.users(id uuid primary key) and auth.uid() reading request.jwt.claim.sub
--   * an "authenticated" role with DML on public tables and EXECUTE on public/auth functions
--
-- The script inserts fixtures, asserts, and ROLLBACKs. A failed assertion raises.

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

ROLLBACK;
