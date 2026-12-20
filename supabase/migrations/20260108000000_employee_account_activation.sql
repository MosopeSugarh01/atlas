-- Let an invited user become active only through activate_invited_profile().
-- A direct profile update still cannot change the caller's own status, role,
-- or organization. The function checks the signed-in user, requires status
-- invited, and requires an employee row in that same organization that is
-- not suspended or offboarded. It changes profiles.status.
-- 20260109000000_activation_sets_employment_active.sql also moves an
-- invited employee to employment_status active.
--
-- The trigger exception is limited to that function. The function is
-- SECURITY DEFINER, so current_user during its update is the function owner.
-- A signed-in user who sets atlas.invited_activation and updates the row
-- directly still has current_user authenticated and is rejected. The trigger
-- stays SECURITY INVOKER so that check sees the updating user.

CREATE OR REPLACE FUNCTION public.protect_profile_authorization_fields()
RETURNS TRIGGER AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.role IS DISTINCT FROM 'employee' OR NEW.organization_id IS NOT NULL THEN
            RAISE EXCEPTION 'Profiles cannot be created with elevated role or organization assignment.'
                USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    IF (NEW.role IS DISTINCT FROM OLD.role)
        OR (NEW.organization_id IS DISTINCT FROM OLD.organization_id)
        OR (NEW.status IS DISTINCT FROM OLD.status) THEN

        IF OLD.id = auth.uid()
           AND OLD.status = 'invited'
           AND NEW.status = 'active'
           AND NEW.role IS NOT DISTINCT FROM OLD.role
           AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
           AND current_setting('atlas.invited_activation', true) = '1'
           AND current_user NOT IN ('authenticated', 'anon', 'authenticator') THEN
            RETURN NEW;
        END IF;

        IF OLD.id = auth.uid() THEN
            RAISE EXCEPTION 'You cannot change your own role, organization, or account status.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_has_permission('users.manage') THEN
            RAISE EXCEPTION 'Changing authorization fields requires user management permission.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public;

CREATE OR REPLACE FUNCTION public.activate_invited_profile()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_org uuid;
  v_role text;
  v_status text;
  v_updated integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT organization_id, role, status
    INTO v_org, v_role, v_status
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR v_status IS DISTINCT FROM 'invited' OR v_org IS NULL THEN
    RAISE EXCEPTION 'profile is not awaiting activation' USING ERRCODE = '23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.employees
    WHERE user_id = v_uid
      AND organization_id = v_org
      AND employment_status NOT IN ('suspended', 'offboarded')
  ) THEN
    RAISE EXCEPTION 'employee link does not match organization' USING ERRCODE = '23514';
  END IF;

  PERFORM set_config('atlas.invited_activation', '1', true);

  UPDATE public.profiles
  SET status = 'active'
  WHERE id = v_uid
    AND status = 'invited'
    AND organization_id = v_org
    AND role IS NOT DISTINCT FROM v_role;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'activation did not apply' USING ERRCODE = '40001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_invited_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_invited_profile() TO authenticated;
