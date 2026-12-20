-- Disposable proof for employee account activation.
-- Not part of Vitest. Creates a stub schema and applies
-- 20260108000000_employee_account_activation.sql and
-- 20260109000000_activation_sets_employment_active.sql.
--
--   sudo -u postgres psql -c "DROP DATABASE IF EXISTS atlas_activation_iso;"
--   sudo -u postgres psql -c "CREATE DATABASE atlas_activation_iso;"
--   sudo -u postgres psql -d atlas_activation_iso -v ON_ERROR_STOP=1 \
--     -f supabase/verification/employee_account_activation.sql
--   sudo -u postgres psql -c "DROP DATABASE IF EXISTS atlas_activation_iso;"
--
-- Refuses to run unless the database name is atlas_activation_iso.
DO $$
BEGIN
  IF current_database() IS DISTINCT FROM 'atlas_activation_iso' THEN
    RAISE EXCEPTION 'refusing to run outside atlas_activation_iso';
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION public.auth_has_permission(permission text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT current_setting('atlas.test_has_permission', true) = '1'
$$;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  organization_id uuid,
  role text NOT NULL,
  status text NOT NULL,
  email text
);

CREATE TABLE public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  organization_id uuid NOT NULL,
  employment_status text NOT NULL
);

\ir ../migrations/20260108000000_employee_account_activation.sql
\ir ../migrations/20260109000000_activation_sets_employment_active.sql

DROP TRIGGER IF EXISTS protect_profile_authorization_fields ON public.profiles;
CREATE TRIGGER protect_profile_authorization_fields
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_authorization_fields();

DROP TRIGGER IF EXISTS protect_employee_restricted_fields ON public.employees;
CREATE TRIGGER protect_employee_restricted_fields
BEFORE UPDATE ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.protect_employee_restricted_fields();

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, UPDATE ON public.employees TO authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_has_permission(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.protect_profile_authorization_fields() TO authenticated;
GRANT EXECUTE ON FUNCTION public.protect_employee_restricted_fields() TO authenticated;

CREATE OR REPLACE FUNCTION public.attacker_flip()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM set_config('atlas.invited_activation', '1', true);
  UPDATE public.profiles
     SET status = 'active'
   WHERE id = auth.uid()
     AND status = 'invited';
END;
$$;

ALTER FUNCTION public.attacker_flip() OWNER TO authenticated;
REVOKE ALL ON FUNCTION public.attacker_flip() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attacker_flip() TO authenticated;

DO $t$
DECLARE
  invited uuid := '11111111-1111-4111-8111-111111111111';
  admin uuid := '22222222-2222-4222-8222-222222222222';
  other_org_user uuid := '33333333-3333-4333-8333-333333333333';
  suspended_user uuid := '44444444-4444-4444-8444-444444444444';
  offboarded_user uuid := '55555555-5555-4555-8555-555555555555';
  attacker uuid := '66666666-6666-4666-8666-666666666666';
  org_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  org_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_status text;
  v_role text;
  v_org uuid;
  v_employment text;
BEGIN
  PERFORM set_config('atlas.test_has_permission', '0', true);

  INSERT INTO public.profiles (id, organization_id, role, status, email) VALUES
    (invited, org_a, 'employee', 'invited', 'invited@example.com'),
    (admin, org_a, 'organization_admin', 'active', 'admin@example.com'),
    (other_org_user, org_a, 'employee', 'invited', 'cross@example.com'),
    (suspended_user, org_a, 'employee', 'invited', 'suspended@example.com'),
    (offboarded_user, org_a, 'employee', 'invited', 'offboarded@example.com'),
    (attacker, org_a, 'employee', 'invited', 'attacker@example.com');

  INSERT INTO public.employees (user_id, organization_id, employment_status) VALUES
    (invited, org_a, 'invited'),
    (other_org_user, org_b, 'active'),
    (suspended_user, org_a, 'suspended'),
    (offboarded_user, org_a, 'offboarded'),
    (attacker, org_a, 'invited');

  -- Direct self-activation, even with the gate flag set, stays invited.
  PERFORM set_config('request.jwt.claim.sub', invited::text, true);
  PERFORM set_config('atlas.invited_activation', '1', true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    UPDATE public.profiles SET status = 'active' WHERE id = invited;
    RAISE EXCEPTION 'direct guc update succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'direct guc update succeeded' THEN
        RAISE EXCEPTION 'FAIL direct authenticated update with GUC was allowed';
      END IF;
      IF SQLSTATE <> '42501' OR SQLERRM NOT LIKE '%cannot change your own%' THEN
        RAISE EXCEPTION 'FAIL direct update error was % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  SELECT status, role INTO v_status, v_role FROM public.profiles WHERE id = invited;
  IF v_status <> 'invited' OR v_role <> 'employee' THEN
    RAISE EXCEPTION 'FAIL status or role changed on direct update: % %', v_status, v_role;
  END IF;
  RAISE NOTICE 'PASS direct authenticated update with GUC rejected';

  -- Own role change is rejected.
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    UPDATE public.profiles SET role = 'organization_admin' WHERE id = invited;
    RAISE EXCEPTION 'direct role update succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'direct role update succeeded' OR SQLSTATE <> '42501' THEN
        RAISE EXCEPTION 'FAIL role update error was % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  RAISE NOTICE 'PASS direct role change rejected';

  -- Direct self-update of employment_status stays rejected.
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    UPDATE public.employees SET employment_status = 'active' WHERE user_id = invited;
    RAISE EXCEPTION 'direct employment update succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'direct employment update succeeded' OR SQLSTATE <> '42501' THEN
        RAISE EXCEPTION 'FAIL employment update error was % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  SELECT employment_status INTO v_employment FROM public.employees WHERE user_id = invited;
  IF v_employment <> 'invited' THEN
    RAISE EXCEPTION 'FAIL direct employment update changed status to %', v_employment;
  END IF;
  RAISE NOTICE 'PASS direct employment status change rejected';

  -- Same-organization activation succeeds once, keeps the role, and marks
  -- the invited employee active.
  PERFORM set_config('atlas.invited_activation', '', true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.activate_invited_profile();
  EXCEPTION
    WHEN OTHERS THEN
      RAISE EXCEPTION 'FAIL activation % %', SQLSTATE, SQLERRM;
  END;
  SELECT status, role, organization_id INTO v_status, v_role, v_org
  FROM public.profiles WHERE id = invited;
  SELECT employment_status INTO v_employment
  FROM public.employees WHERE user_id = invited;
  IF v_status <> 'active' OR v_role <> 'employee' OR v_org <> org_a OR v_employment <> 'active' THEN
    RAISE EXCEPTION 'FAIL activation result status=% role=% org=% employment=%',
      v_status, v_role, v_org, v_employment;
  END IF;
  RAISE NOTICE 'PASS activation updates profile status and employment status';

  -- Repeated activation does not run again.
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.activate_invited_profile();
    RAISE EXCEPTION 'repeat activation succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'repeat activation succeeded' OR SQLERRM NOT LIKE '%not awaiting activation%' THEN
        RAISE EXCEPTION 'FAIL repeat activation % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  SELECT status, role INTO v_status, v_role FROM public.profiles WHERE id = invited;
  IF v_status <> 'active' OR v_role <> 'employee' THEN
    RAISE EXCEPTION 'FAIL repeat activation mutated row % %', v_status, v_role;
  END IF;
  RAISE NOTICE 'PASS repeated activation rejected';

  -- Employee linked to another organization cannot activate.
  PERFORM set_config('request.jwt.claim.sub', other_org_user::text, true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.activate_invited_profile();
    RAISE EXCEPTION 'cross-org activation succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'cross-org activation succeeded' OR SQLERRM NOT LIKE '%does not match organization%' THEN
        RAISE EXCEPTION 'FAIL cross-org % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  SELECT status INTO v_status FROM public.profiles WHERE id = other_org_user;
  IF v_status <> 'invited' THEN
    RAISE EXCEPTION 'FAIL cross-org changed status to %', v_status;
  END IF;
  RAISE NOTICE 'PASS cross-organization activation rejected';

  -- Suspended and offboarded employee links stay blocked.
  PERFORM set_config('request.jwt.claim.sub', suspended_user::text, true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.activate_invited_profile();
    RAISE EXCEPTION 'suspended activation succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'suspended activation succeeded' OR SQLERRM NOT LIKE '%does not match organization%' THEN
        RAISE EXCEPTION 'FAIL suspended % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub', offboarded_user::text, true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.activate_invited_profile();
    RAISE EXCEPTION 'offboarded activation succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'offboarded activation succeeded' OR SQLERRM NOT LIKE '%does not match organization%' THEN
        RAISE EXCEPTION 'FAIL offboarded % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id IN (suspended_user, offboarded_user) AND status <> 'invited'
  ) THEN
    RAISE EXCEPTION 'FAIL suspended or offboarded profile changed';
  END IF;
  RAISE NOTICE 'PASS suspended and offboarded activation rejected';

  -- A definer function owned by authenticated cannot bypass the trigger.
  PERFORM set_config('request.jwt.claim.sub', attacker::text, true);
  PERFORM set_config('atlas.invited_activation', '', true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM public.attacker_flip();
    RAISE EXCEPTION 'attacker function succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'attacker function succeeded' OR SQLSTATE <> '42501' THEN
        RAISE EXCEPTION 'FAIL attacker function % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  SELECT status, role INTO v_status, v_role FROM public.profiles WHERE id = attacker;
  IF v_status <> 'invited' OR v_role <> 'employee' THEN
    RAISE EXCEPTION 'FAIL attacker changed profile % %', v_status, v_role;
  END IF;
  RAISE NOTICE 'PASS authenticated-owned definer function rejected';

  -- users.manage can change another profile and still cannot change its own.
  PERFORM set_config('request.jwt.claim.sub', admin::text, true);
  PERFORM set_config('atlas.test_has_permission', '1', true);
  PERFORM set_config('atlas.invited_activation', '', true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    UPDATE public.profiles SET status = 'suspended' WHERE id = attacker;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE EXCEPTION 'FAIL admin update of another profile % %', SQLSTATE, SQLERRM;
  END;
  SELECT status INTO v_status FROM public.profiles WHERE id = attacker;
  IF v_status <> 'suspended' THEN
    RAISE EXCEPTION 'FAIL admin status change did not apply: %', v_status;
  END IF;
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    UPDATE public.profiles SET role = 'employee' WHERE id = admin;
    RAISE EXCEPTION 'admin self role change succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'admin self role change succeeded' OR SQLSTATE <> '42501' THEN
        RAISE EXCEPTION 'FAIL admin self-change % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  RAISE NOTICE 'PASS users.manage still changes other profiles and not its own';

  -- Without users.manage, another user's authorization fields stay unchanged.
  PERFORM set_config('atlas.test_has_permission', '0', true);
  PERFORM set_config('request.jwt.claim.sub', invited::text, true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    UPDATE public.profiles SET status = 'active' WHERE id = other_org_user;
    RAISE EXCEPTION 'cross-user update succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'cross-user update succeeded'
         OR SQLERRM NOT LIKE '%requires user management permission%' THEN
        RAISE EXCEPTION 'FAIL cross-user update % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  RAISE NOTICE 'PASS unauthorized status change rejected';

  -- No session cannot call the function.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.activate_invited_profile();
    RAISE EXCEPTION 'anonymous activation succeeded';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'anonymous activation succeeded' OR SQLERRM NOT LIKE '%authentication required%' THEN
        RAISE EXCEPTION 'FAIL anonymous % %', SQLSTATE, SQLERRM;
      END IF;
  END;
  RAISE NOTICE 'PASS unauthenticated activation rejected';

  RAISE NOTICE 'ALL ACTIVATION SQL CHECKS PASSED';
END $t$;
