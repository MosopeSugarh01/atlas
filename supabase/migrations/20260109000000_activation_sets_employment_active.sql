-- Account activation also moves the linked employee from invited to active.
-- The directory Status badge reads employees.employment_status, which
-- invitation provisioning sets to invited. Leaving that column unchanged
-- kept the badge on INVITED after the person had already activated.
--
-- Only invited becomes active. onboarding, active, suspended, and
-- offboarded stay as they are. Suspended and offboarded employees still
-- cannot activate.
--
-- The employee column trigger still rejects a signed-in user changing
-- their own employment_status. The exception matches profile activation:
-- atlas.invited_activation is set, and current_user is the definer owner
-- rather than authenticated.

CREATE OR REPLACE FUNCTION public.protect_employee_restricted_fields()
RETURNS TRIGGER AS $$
DECLARE
    self_service_fields TEXT[] := ARRAY[
        'phone',
        'address',
        'emergency_contact_name',
        'emergency_contact_phone',
        'updated_at'
    ];
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF OLD.user_id = auth.uid()
       AND OLD.employment_status = 'invited'
       AND NEW.employment_status = 'active'
       AND (to_jsonb(NEW) - ARRAY['employment_status', 'updated_at'])
           IS NOT DISTINCT FROM (to_jsonb(OLD) - ARRAY['employment_status', 'updated_at'])
       AND current_setting('atlas.invited_activation', true) = '1'
       AND current_user NOT IN ('authenticated', 'anon', 'authenticator') THEN
        RETURN NEW;
    END IF;

    IF public.auth_has_permission('employees.update') THEN
        RETURN NEW;
    END IF;

    IF OLD.user_id IS NULL OR OLD.user_id <> auth.uid() THEN
        RAISE EXCEPTION 'You are not allowed to update this employee record.'
            USING ERRCODE = '42501';
    END IF;

    IF (to_jsonb(NEW) - self_service_fields) IS DISTINCT FROM (to_jsonb(OLD) - self_service_fields) THEN
        RAISE EXCEPTION 'Only phone, address, and emergency contact details can be updated on your own record.'
            USING ERRCODE = '42501';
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
  v_employment text;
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

  SELECT employment_status
    INTO v_employment
  FROM public.employees
  WHERE user_id = v_uid
    AND organization_id = v_org
    AND employment_status NOT IN ('suspended', 'offboarded')
  FOR UPDATE;

  IF NOT FOUND THEN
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

  IF v_employment = 'invited' THEN
    UPDATE public.employees
    SET employment_status = 'active'
    WHERE user_id = v_uid
      AND organization_id = v_org
      AND employment_status = 'invited';

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> 1 THEN
      RAISE EXCEPTION 'activation did not apply' USING ERRCODE = '40001';
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_invited_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_invited_profile() TO authenticated;
