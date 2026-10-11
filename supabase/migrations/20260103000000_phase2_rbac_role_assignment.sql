-- Atlas Phase 2 (Stage 1 follow-up): RBAC role-assignment hardening
-- Version: 1.0
--
-- Closes three latent authorization defects in the Phase 0 RBAC layer.
--
-- None of them is exploitable on a database whose public.roles table holds only
-- the global organization_admin row: there, auth_has_permission() returns false
-- for every permission for every hr_admin / manager / employee profile, so the
-- users.manage precondition on the profile_roles policy is never satisfied. All
-- three become live the moment the remaining global system roles are
-- provisioned, which is why this migration must land before that happens.
--
-- Contents:
--   1. public.auth_can_assign_role(uuid): decides which roles a users.manage
--      caller may assign through profile_roles. Reads the role's own row rather
--      than trusting an application-supplied role name.
--   2. public.auth_has_permission(text) replaced. Explicit profile_roles
--      assignments must name a global role or a role in the profile's own
--      organization, and the legacy profiles.role fallback resolves only against
--      global system roles, so an organization-scoped role can no longer shadow
--      a global role by name.
--   3. profile_roles: the single FOR ALL policy is replaced by explicit
--      INSERT / UPDATE / DELETE policies. INSERT and UPDATE additionally require
--      auth_can_assign_role(); DELETE deliberately does not, so a bad or legacy
--      assignment always remains removable. The Phase 0 SELECT policy is left
--      untouched, and read access is therefore unchanged.
--   4. roles.is_system_role now defaults to FALSE, so a new custom role is not
--      implicitly a global system role.
--   5. roles: organization-scoped rows may not reuse the four standard system
--      role names, making name shadowing unrepresentable as well as ineffective.
--
-- Deliberately NOT in this migration:
--   * No seeding or repair of the missing hr_admin / manager / employee global
--     system roles. That is a separate change and must come after this one.
--   * No change to the permissions catalog.
--   * No UNIQUE / UNIQUE NULLS NOT DISTINCT constraint on role names.
--   * No INSERT or UPDATE policy on role_permissions. It stays readable-only to
--     authenticated callers and writable only by the owner / service role.
--   * No application, ROLE_DEFAULT_PERMISSIONS, or signup-bootstrap change. The
--     bootstrap in features/auth/actions/auth.actions.ts assigns
--     organization_admin through the service-role client, which bypasses RLS, so
--     item 3 does not apply to it. That asymmetry is the intended model:
--     bootstrap may assign organization_admin, a users.manage caller may not.
--
-- Rollback notes (nothing here is destructive; no existing row is modified):
--   * auth_has_permission() can be restored verbatim from
--     20260101000001_phase0_rls.sql.
--   * auth_can_assign_role() can be dropped.
--   * The three profile_roles policies can be dropped and the original
--     "Admins can manage profile roles" FOR ALL policy recreated from
--     20260101000001_phase0_rls.sql.
--   * roles.is_system_role DEFAULT can be set back to TRUE.
--   * chk_roles_reserved_names can be dropped.

-- 1. Helper: which roles may a users.manage caller assign? ---------------------
-- Same SECURITY DEFINER conventions as auth_org_id() / auth_has_permission().
-- Running as definer is deliberate: a policy expression that queries another
-- table is subject to that table's RLS, so an inline lookup against public.roles
-- would be filtered by the roles SELECT policy. Resolving it here makes the rule
-- depend only on the role's actual row.

CREATE OR REPLACE FUNCTION public.auth_can_assign_role(target_role_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
    allowed BOOLEAN := FALSE;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM public.roles r
        WHERE r.id = target_role_id
          -- A global role, or a role owned by the caller's own organization.
          AND (
              r.organization_id IS NULL
              OR r.organization_id = public.auth_org_id()
          )
          -- organization_admin is bootstrap-only. The service-role signup
          -- bootstrap bypasses RLS and is unaffected by this restriction.
          AND NOT (
              r.organization_id IS NULL
              AND r.name = 'organization_admin'
          )
    ) INTO allowed;

    RETURN COALESCE(allowed, FALSE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. Organization-safe permission resolution -----------------------------------
-- Replaces the Phase 0 body, whose join was:
--     LEFT JOIN public.roles r ON r.id = pr.role_id OR r.name = p.role
-- Neither branch constrained the role by organization, and the name branch did
-- not require a system role. Name, parameter, return type, SECURITY DEFINER and
-- search_path are unchanged, so the 18 policy clauses and two Phase 2 triggers
-- that call this function need no edit.
--
-- The assignment branch is expressed as a correlated EXISTS rather than a
-- LEFT JOIN so that p.organization_id can be compared against r.organization_id
-- without left-join row multiplication making the predicate ambiguous.

CREATE OR REPLACE FUNCTION public.auth_has_permission(perm_key TEXT)
RETURNS BOOLEAN AS $$
DECLARE
    has_perm BOOLEAN := FALSE;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        JOIN public.roles r
          ON (
               -- Explicit assignment, restricted to a role this tenant may use.
               EXISTS (
                   SELECT 1
                   FROM public.profile_roles pr
                   WHERE pr.profile_id = p.id
                     AND pr.role_id = r.id
               )
               AND (
                   r.organization_id IS NULL
                   OR r.organization_id = p.organization_id
               )
             )
          OR (
               -- Legacy profiles.role fallback: global system roles only, so an
               -- organization-scoped role cannot shadow a global role by name.
               r.name = p.role
               AND r.organization_id IS NULL
               AND r.is_system_role = TRUE
             )
        JOIN public.role_permissions rp ON rp.role_id = r.id
        JOIN public.permissions perm ON perm.id = rp.permission_id
        WHERE p.id = auth.uid()
          AND perm.key = perm_key
    ) INTO has_perm;

    RETURN COALESCE(has_perm, FALSE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 3. profile_roles: explicit per-command authorization -------------------------
-- The Phase 0 policy validated the target profile's organization but never the
-- role being assigned, so any discoverable role id was acceptable. Splitting the
-- FOR ALL policy keeps removal available for cleanup while constraining writes.
-- The Phase 0 SELECT policy ("Users can view profile roles within their
-- organization") is intentionally left in place.

DROP POLICY IF EXISTS "Admins can manage profile roles" ON public.profile_roles;
DROP POLICY IF EXISTS "Admins can assign assignable roles" ON public.profile_roles;
DROP POLICY IF EXISTS "Admins can change role assignments" ON public.profile_roles;
DROP POLICY IF EXISTS "Admins can remove role assignments" ON public.profile_roles;

CREATE POLICY "Admins can assign assignable roles"
ON public.profile_roles FOR INSERT
TO authenticated
WITH CHECK (
    public.auth_has_permission('users.manage') AND
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = public.profile_roles.profile_id
          AND p.organization_id = public.auth_org_id()
    ) AND
    public.auth_can_assign_role(public.profile_roles.role_id)
);

CREATE POLICY "Admins can change role assignments"
ON public.profile_roles FOR UPDATE
TO authenticated
USING (
    public.auth_has_permission('users.manage') AND
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = public.profile_roles.profile_id
          AND p.organization_id = public.auth_org_id()
    ) AND
    public.auth_can_assign_role(public.profile_roles.role_id)
)
WITH CHECK (
    public.auth_has_permission('users.manage') AND
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = public.profile_roles.profile_id
          AND p.organization_id = public.auth_org_id()
    ) AND
    public.auth_can_assign_role(public.profile_roles.role_id)
);

-- Removal is NOT gated on auth_can_assign_role: a bad or legacy assignment must
-- stay removable by the organization's user managers.
CREATE POLICY "Admins can remove role assignments"
ON public.profile_roles FOR DELETE
TO authenticated
USING (
    public.auth_has_permission('users.manage') AND
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = public.profile_roles.profile_id
          AND p.organization_id = public.auth_org_id()
    )
);

-- 4. New custom roles are not system roles -------------------------------------
-- Catalog-only change: existing rows keep their current is_system_role value,
-- and seed.sql sets the column explicitly for the four global system roles.

ALTER TABLE public.roles ALTER COLUMN is_system_role SET DEFAULT FALSE;

-- 5. Reserved system role names -------------------------------------------------
-- Row-local, so a CHECK is sufficient: an organization-scoped role may not reuse
-- one of the four names that profiles.role is constrained to. This makes the
-- shadowing in item 2 unrepresentable as well as ineffective.

DO $$
DECLARE
    offending INT;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_roles_reserved_names'
    ) THEN
        SELECT count(*) INTO offending
        FROM public.roles
        WHERE organization_id IS NOT NULL
          AND name IN ('organization_admin', 'hr_admin', 'manager', 'employee');

        IF offending > 0 THEN
            RAISE EXCEPTION
                'Cannot reserve system role names: % organization-scoped role(s) already use one of organization_admin, hr_admin, manager, employee. Rename or remove them, then re-run this migration.',
                offending
                USING ERRCODE = 'check_violation';
        END IF;

        ALTER TABLE public.roles
            ADD CONSTRAINT chk_roles_reserved_names CHECK (
                organization_id IS NULL
                OR name NOT IN (
                    'organization_admin',
                    'hr_admin',
                    'manager',
                    'employee'
                )
            );
    END IF;
END $$;
