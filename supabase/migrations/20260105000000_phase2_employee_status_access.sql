-- Atlas Phase 2: block suspended and offboarded employees
-- Version: 1.0
--
-- Changing public.employees.employment_status did not affect access. Login,
-- middleware, requireAuth, and every RLS policy ignored it, so a suspended or
-- offboarded person kept whatever their Supabase Auth session and profile role
-- already allowed.
--
-- This migration is the database half of the fix. The application half calls
-- public.auth_employee_access_blocked() and refuses the session. Both are
-- required: sign-out revokes refresh tokens, but an already issued access JWT
-- stays valid until it expires (jwt_expiry in supabase/config.toml). RLS has
-- to reject that JWT.
--
-- Rule:
--   * The employee row linked by user_id inside the caller's own organization
--     (public.auth_org_id()) is the source of truth.
--   * employment_status in ('suspended', 'offboarded') blocks every
--     authenticated command on every RLS-protected table, whatever
--     profiles.role is. An HR or organization admin does not keep access
--     through the elevated role.
--   * invited, onboarding, and active are unchanged.
--   * A user with no employee row in their own organization is not blocked.
--     There is no status to enforce. A suspended row in some other
--     organization does not count.
--   * profiles.status is not consulted and is not modified.
--   * No employee, profile, role assignment, or Auth user is deleted. Setting
--     the status back to active (or invited / onboarding) clears the block.
--     The WITH CHECK expression tests the caller, not the row being written,
--     so an active administrator can still suspend someone and later restore
--     them.
--
-- The helper is SECURITY DEFINER with a fixed search_path, same convention as
-- auth_org_id() and auth_employee_id(). A policy that queried employees
-- directly would be filtered by employees RLS and could not see the blocked
-- row, or would recurse. The definer owner bypasses RLS, so the answer depends
-- only on the stored status.
--
-- Enforcement is one RESTRICTIVE policy per table that already has RLS, not an
-- edit to each permissive policy. Restrictive policies are AND-ed with the
-- permissive ones, so existing grants stay as they are and a blocked caller
-- still fails closed. New permissive policies added later do not reopen access
-- for a blocked caller as long as this restrictive policy remains.
--
-- auth.uid() IS NULL (service-role bootstrap, migrations) returns false. Those
-- contexts also bypass RLS unless FORCE is set, which it is not.
--
-- Deliberately not in this migration:
--   * No ban, delete, or update of auth.users.
--   * No change to employees.employment_status values, profile_roles, or
--     profiles.role.
--   * No change to employee creation or CSV import.

CREATE OR REPLACE FUNCTION public.auth_employee_access_blocked()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    blocked BOOLEAN := FALSE;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.user_id = auth.uid()
          AND e.organization_id = public.auth_org_id()
          AND e.employment_status IN ('suspended', 'offboarded')
    ) INTO blocked;

    RETURN COALESCE(blocked, FALSE);
END;
$$;

REVOKE ALL ON FUNCTION public.auth_employee_access_blocked() FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION public.auth_employee_access_blocked() FROM anon;
    END IF;
END $$;

GRANT EXECUTE ON FUNCTION public.auth_employee_access_blocked() TO authenticated;

-- organizations ----------------------------------------------------------------
DROP POLICY IF EXISTS "Blocked employees have no organization access" ON public.organizations;
CREATE POLICY "Blocked employees have no organization access"
ON public.organizations
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- profiles ---------------------------------------------------------------------
DROP POLICY IF EXISTS "Blocked employees have no profile access" ON public.profiles;
CREATE POLICY "Blocked employees have no profile access"
ON public.profiles
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- departments ------------------------------------------------------------------
DROP POLICY IF EXISTS "Blocked employees have no department access" ON public.departments;
CREATE POLICY "Blocked employees have no department access"
ON public.departments
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- employees --------------------------------------------------------------------
DROP POLICY IF EXISTS "Blocked employees have no employee access" ON public.employees;
CREATE POLICY "Blocked employees have no employee access"
ON public.employees
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- roles ------------------------------------------------------------------------
DROP POLICY IF EXISTS "Blocked employees have no role access" ON public.roles;
CREATE POLICY "Blocked employees have no role access"
ON public.roles
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- permissions ------------------------------------------------------------------
DROP POLICY IF EXISTS "Blocked employees have no permission access" ON public.permissions;
CREATE POLICY "Blocked employees have no permission access"
ON public.permissions
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- role_permissions -------------------------------------------------------------
DROP POLICY IF EXISTS "Blocked employees have no role permission access" ON public.role_permissions;
CREATE POLICY "Blocked employees have no role permission access"
ON public.role_permissions
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- profile_roles ----------------------------------------------------------------
DROP POLICY IF EXISTS "Blocked employees have no profile role access" ON public.profile_roles;
CREATE POLICY "Blocked employees have no profile role access"
ON public.profile_roles
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());
