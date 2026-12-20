-- Provision an invited Auth user against a pre-existing employee, atomically.
-- Callable only with the service-role key after the server action has verified
-- users.manage and the employee's organization. Never expose service key.
CREATE OR REPLACE FUNCTION public.provision_employee_invitation(
  p_organization_id uuid,
  p_employee_id uuid,
  p_auth_user_id uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_employee public.employees%ROWTYPE;
  v_role_id uuid;
  v_email text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_employee FROM public.employees
   WHERE id = p_employee_id AND organization_id = p_organization_id
   FOR UPDATE;
  IF NOT FOUND OR v_employee.user_id IS NOT NULL
     OR v_employee.employment_status IN ('suspended', 'offboarded') THEN
    RAISE EXCEPTION 'employee cannot be invited' USING ERRCODE = '23514';
  END IF;

  SELECT lower(email) INTO v_email FROM auth.users WHERE id = p_auth_user_id;
  IF v_email IS NULL OR v_email <> lower(v_employee.email) THEN
    RAISE EXCEPTION 'auth email does not match employee' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = p_auth_user_id) OR
     EXISTS (SELECT 1 FROM public.employees WHERE user_id = p_auth_user_id) THEN
    RAISE EXCEPTION 'auth account is already linked' USING ERRCODE = '23505';
  END IF;

  SELECT id INTO v_role_id FROM public.roles
   WHERE name = 'employee' AND organization_id IS NULL AND is_system_role = true;
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'global employee role is missing' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.profiles
    (id, organization_id, email, first_name, last_name, role, status)
  VALUES (p_auth_user_id, p_organization_id, v_employee.email,
          v_employee.first_name, v_employee.last_name, 'employee', 'invited');

  INSERT INTO public.profile_roles (profile_id, role_id)
    VALUES (p_auth_user_id, v_role_id);

  UPDATE public.employees SET user_id = p_auth_user_id,
    employment_status = 'invited'
    WHERE id = p_employee_id AND organization_id = p_organization_id;
END;
$$;

REVOKE ALL ON FUNCTION public.provision_employee_invitation(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provision_employee_invitation(uuid,uuid,uuid) TO service_role;
