-- Atlas Phase 2 (Stage 1): Employee Access Hardening & Self-Service Foundation
-- Version: 1.0
--
-- Contents:
--   1. Self-service personal fields on employees (address, emergency contact).
--   2. Data cleanup: NULL out dangling/cross-tenant references so new constraints apply safely.
--   3. Tenant-safe composite foreign keys for employees.department_id, employees.manager_id,
--      and departments.department_head_id (which previously had NO foreign key at all).
--   4. CHECK constraint preventing an employee from being their own manager.
--   5. public.auth_employee_id() helper (same SECURITY DEFINER conventions as Phase 0 helpers).
--   6. Employee SELECT RLS rescoped: HR/Org Admin org-wide via employees.view,
--      managers see direct reports only, employees see only their own record.
--   7. Data fix: remove org-wide employees.view from the system manager role.
--   8. Column-protection triggers:
--        profiles  -> role / organization_id / status cannot be self-modified,
--        employees -> non-HR callers may modify only the self-service whitelist
--                     (phone, address, emergency_contact_name, emergency_contact_phone)
--                     and only on their own linked record.
--
-- Requires PostgreSQL 15+ for the FK "ON DELETE SET NULL (<column>)" column-list syntax.
-- This project pins major_version = 15 in supabase/config.toml. Guarded explicitly below.
--
-- Rollback notes (manual, no destructive schema changes are made):
--   * New columns can be dropped.
--   * Composite FKs can be dropped and the original single-column FKs restored
--     (employees_department_id_fkey, employees_manager_id_fkey; department_head_id had no FK).
--   * Triggers/functions/policy can be dropped; the prior SELECT policy is in
--     20260101000001_phase0_rls.sql. The role_permissions row can be re-inserted from seed.

-- 0. Version guard --------------------------------------------------------------------

DO $$
BEGIN
    IF current_setting('server_version_num')::int < 150000 THEN
        RAISE EXCEPTION
            'Atlas Phase 2 migration requires PostgreSQL 15+ (found %). The tenant-safe foreign keys use ON DELETE SET NULL (column) syntax introduced in PostgreSQL 15.',
            current_setting('server_version');
    END IF;
END $$;

-- 1. Employee self-service personal fields --------------------------------------------

ALTER TABLE public.employees
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT,
    ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT;

-- 2. Data cleanup before new constraints ----------------------------------------------
-- Smallest safe corrections only: references are set to NULL (no rows are deleted) when
-- they point at a row that does not exist in the SAME organization. Legitimate same-org
-- references are untouched.
--
--   2a. departments.department_head_id previously had NO foreign key, so dangling or
--       cross-tenant values are possible and must be cleared before the FK is added.
--   2b. employees.department_id / employees.manager_id had single-column FKs (no dangling
--       values possible), but cross-tenant references were not prevented; clear any found.
--   2c. Self-managed employees are cleared before the self-manager CHECK constraint.

UPDATE public.departments d
SET department_head_id = NULL
WHERE d.department_head_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = d.department_head_id
        AND e.organization_id = d.organization_id
  );

UPDATE public.employees emp
SET department_id = NULL
WHERE emp.department_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM public.departments d
      WHERE d.id = emp.department_id
        AND d.organization_id = emp.organization_id
  );

UPDATE public.employees emp
SET manager_id = NULL
WHERE emp.manager_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM public.employees m
      WHERE m.id = emp.manager_id
        AND m.organization_id = emp.organization_id
  );

UPDATE public.employees
SET manager_id = NULL
WHERE manager_id = id;

-- 3. Tenant-safe referential integrity ------------------------------------------------
-- Composite (organization_id, id) uniqueness enables composite foreign keys, which make
-- cross-tenant references unrepresentable at the database layer. RLS alone cannot do
-- this: it validates the row being written, not the rows it points to.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_employees_org_row'
    ) THEN
        ALTER TABLE public.employees
            ADD CONSTRAINT uq_employees_org_row UNIQUE (organization_id, id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_departments_org_row'
    ) THEN
        ALTER TABLE public.departments
            ADD CONSTRAINT uq_departments_org_row UNIQUE (organization_id, id);
    END IF;
END $$;

-- Replace the single-column FKs with tenant-safe composite FKs, preserving the original
-- ON DELETE SET NULL behavior for the reference column only (organization_id is never
-- nulled: PostgreSQL 15 column-list syntax).
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_department_id_fkey;
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_manager_id_fkey;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_employees_department_same_org'
    ) THEN
        ALTER TABLE public.employees
            ADD CONSTRAINT fk_employees_department_same_org
            FOREIGN KEY (organization_id, department_id)
            REFERENCES public.departments (organization_id, id)
            ON DELETE SET NULL (department_id);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_employees_manager_same_org'
    ) THEN
        ALTER TABLE public.employees
            ADD CONSTRAINT fk_employees_manager_same_org
            FOREIGN KEY (organization_id, manager_id)
            REFERENCES public.employees (organization_id, id)
            ON DELETE SET NULL (manager_id);
    END IF;

    -- departments.department_head_id previously had NO referential integrity at all.
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_departments_head_same_org'
    ) THEN
        ALTER TABLE public.departments
            ADD CONSTRAINT fk_departments_head_same_org
            FOREIGN KEY (organization_id, department_head_id)
            REFERENCES public.employees (organization_id, id)
            ON DELETE SET NULL (department_head_id);
    END IF;

    -- An employee can never be their own manager (previously app-layer only).
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_employees_not_own_manager'
    ) THEN
        ALTER TABLE public.employees
            ADD CONSTRAINT chk_employees_not_own_manager
            CHECK (manager_id IS NULL OR manager_id <> id);
    END IF;
END $$;

-- 4. Helper: resolve the caller's employee record -------------------------------------
-- Same SECURITY DEFINER conventions as auth_org_id()/auth_has_permission() in Phase 0.
-- Tenant isolation is preserved: the lookup requires BOTH the auth.uid() link AND that
-- the employee row belongs to the caller's own organization.

CREATE OR REPLACE FUNCTION public.auth_employee_id()
RETURNS UUID AS $$
DECLARE
    emp_id UUID;
BEGIN
    SELECT id INTO emp_id
    FROM public.employees
    WHERE user_id = auth.uid()
      AND organization_id = public.auth_org_id()
    LIMIT 1;
    RETURN emp_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Employee SELECT RLS: scoped visibility -------------------------------------------
-- organization_admin / hr_admin -> org-wide (employees.view permission)
-- manager                       -> direct reports only (manager_id = own employee id)
--                                  plus their own record via the self clause
-- employee                      -> own record only (user_id = auth.uid())
-- All clauses remain inside the tenant boundary (organization_id = auth_org_id()).

DROP POLICY IF EXISTS "Users can view employees within their organization" ON public.employees;
DROP POLICY IF EXISTS "Employees visible to self, direct manager, and authorized staff" ON public.employees;

CREATE POLICY "Employees visible to self, direct manager, and authorized staff"
ON public.employees FOR SELECT
TO authenticated
USING (
    organization_id = public.auth_org_id() AND (
        user_id = auth.uid() OR
        manager_id = public.auth_employee_id() OR
        public.auth_has_permission('employees.view')
    )
);

-- 6. Data fix: managers lose org-wide employees.view ----------------------------------
-- The seed file grants employees.view to the system manager role; seed uses
-- ON CONFLICT DO NOTHING, so already-provisioned databases must be corrected here.
-- (seed.sql is updated in the same change for fresh installs.)

DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.name = 'manager'
  AND r.is_system_role = TRUE
  AND r.organization_id IS NULL
  AND p.key = 'employees.view';

-- 7. Column protection: profiles ------------------------------------------------------
-- RLS cannot restrict WHICH columns an UPDATE touches, so a trigger enforces it.
-- Rules:
--   * Service-role / bootstrap / migration contexts (auth.uid() IS NULL) are exempt:
--     the signup bootstrap (features/auth/actions/auth.actions.ts) upserts an
--     organization_admin profile through the service-role admin client.
--   * A user may NEVER change role / organization_id / status on their OWN row,
--     even if they hold users.manage (no self-escalation).
--   * Changing those fields on ANOTHER user's row requires users.manage
--     (row reachability is still governed by the existing profiles UPDATE policy).
--   * Defense in depth on INSERT: an authenticated self-insert (allowed by the Phase 0
--     "Users can insert their own profile" policy) may not self-assign an elevated role
--     or attach itself to an organization. No current application path performs an
--     authenticated profile insert; bootstrap uses the service role.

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
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS protect_profile_authorization_fields ON public.profiles;

CREATE TRIGGER protect_profile_authorization_fields
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_authorization_fields();

-- 8. Column protection: employees -----------------------------------------------------
-- Rules:
--   * Service-role / bootstrap contexts (auth.uid() IS NULL) are exempt.
--   * Callers with employees.update (HR/Org Admin) keep full-record updates.
--   * Any other caller may only update their OWN linked record (employees.user_id =
--     auth.uid()) -- enforced here directly, not just via RLS row filtering -- and may
--     only change the approved self-service whitelist:
--       phone, address, emergency_contact_name, emergency_contact_phone.
--     The whitelist comparison strips those keys (plus updated_at, managed by the
--     Phase 0 timestamp trigger) from both row images; any other difference is rejected.
--     This automatically protects every current and future column outside the whitelist
--     (employee_number, names, email, job_title, department_id, manager_id,
--     employment_type, employment_status, start_date, organization_id, user_id, id, ...).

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
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS protect_employee_restricted_fields ON public.employees;

CREATE TRIGGER protect_employee_restricted_fields
BEFORE UPDATE ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.protect_employee_restricted_fields();
