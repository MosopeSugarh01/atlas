-- One Auth user may be linked to at most one employee row.
-- Null user_id stays allowed: directory records exist before an account is provisioned.
--
-- This migration does not update or delete employee rows. If non-null user_id
-- values are already duplicated, it aborts. Review
-- supabase/verification/employee_user_id_duplicates.sql and resolve those rows
-- before retrying. Do not apply this file to a database that still has duplicates.
-- CREATE UNIQUE INDEX is the guarantee. A duplicate committed after the
-- pre-check still makes that statement fail, and the migration stops there.

DO $$
DECLARE
  v_duplicate_users integer;
BEGIN
  SELECT count(*) INTO v_duplicate_users
  FROM (
    SELECT user_id
    FROM public.employees
    WHERE user_id IS NOT NULL
    GROUP BY user_id
    HAVING count(*) > 1
  ) duplicates;

  IF v_duplicate_users > 0 THEN
    RAISE EXCEPTION
      'employees.user_id has % duplicated non-null value(s). Review supabase/verification/employee_user_id_duplicates.sql. This migration does not modify employee rows.',
      v_duplicate_users
      USING ERRCODE = '23505';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_user_id
  ON public.employees (user_id)
  WHERE user_id IS NOT NULL;

-- Service-role lookup used to reuse an unlinked Auth user instead of creating a second one.
-- Returns no row when the email is unknown. Raises when more than one Auth user matches.
CREATE OR REPLACE FUNCTION public.lookup_auth_user_by_email(p_email text)
RETURNS TABLE (id uuid, email text, email_confirmed_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_matches integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;

  IF p_email IS NULL OR btrim(p_email) = '' THEN
    RAISE EXCEPTION 'email is required' USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO v_matches
  FROM auth.users
  WHERE lower(auth.users.email) = lower(btrim(p_email));

  IF v_matches > 1 THEN
    RAISE EXCEPTION 'multiple auth users match email' USING ERRCODE = '23505';
  END IF;

  RETURN QUERY
  SELECT auth.users.id, auth.users.email::text, auth.users.email_confirmed_at
  FROM auth.users
  WHERE lower(auth.users.email) = lower(btrim(p_email));
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_auth_user_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_auth_user_by_email(text) TO service_role;
