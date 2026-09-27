-- Atlas Phase 0: Row Level Security (RLS) & Security Definer Functions
-- Version: 1.0

-- 1. Security Definer Helper Functions (avoids RLS recursion and optimizes performance)

-- Get current authenticated user's organization_id
CREATE OR REPLACE FUNCTION public.auth_org_id()
RETURNS UUID AS $$
DECLARE
    org_id UUID;
BEGIN
    SELECT organization_id INTO org_id
    FROM public.profiles
    WHERE id = auth.uid();
    RETURN org_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Check if current authenticated user has a specific permission
CREATE OR REPLACE FUNCTION public.auth_has_permission(perm_key TEXT)
RETURNS BOOLEAN AS $$
DECLARE
    has_perm BOOLEAN := FALSE;
BEGIN
    -- Check via profile_roles junction table OR fallback profile role
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        LEFT JOIN public.profile_roles pr ON pr.profile_id = p.id
        LEFT JOIN public.roles r ON r.id = pr.role_id OR r.name = p.role
        JOIN public.role_permissions rp ON rp.role_id = r.id
        JOIN public.permissions perm ON perm.id = rp.permission_id
        WHERE p.id = auth.uid() AND perm.key = perm_key
    ) INTO has_perm;

    RETURN COALESCE(has_perm, FALSE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Check if current authenticated user has an administrative role
CREATE OR REPLACE FUNCTION public.auth_is_admin()
RETURNS BOOLEAN AS $$
DECLARE
    is_adm BOOLEAN := FALSE;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role IN ('organization_admin', 'hr_admin')
    ) INTO is_adm;

    RETURN COALESCE(is_adm, FALSE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. Enable RLS on all tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_roles ENABLE ROW LEVEL SECURITY;

-- 3. RLS Policies: Organizations
CREATE POLICY "Users can view their own organization"
ON public.organizations FOR SELECT
TO authenticated
USING (id = public.auth_org_id());

CREATE POLICY "Authenticated users can create organization during onboarding"
ON public.organizations FOR INSERT
TO authenticated
WITH CHECK (true);

CREATE POLICY "Admins can update their organization"
ON public.organizations FOR UPDATE
TO authenticated
USING (id = public.auth_org_id() AND public.auth_has_permission('organization.manage'))
WITH CHECK (id = public.auth_org_id() AND public.auth_has_permission('organization.manage'));

-- 4. RLS Policies: Profiles
CREATE POLICY "Users can view profiles within their organization"
ON public.profiles FOR SELECT
TO authenticated
USING (organization_id = public.auth_org_id() OR id = auth.uid());

CREATE POLICY "Users can insert their own profile"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (id = auth.uid());

CREATE POLICY "Users can update their own profile or admins can update org profiles"
ON public.profiles FOR UPDATE
TO authenticated
USING (
    id = auth.uid() OR 
    (organization_id = public.auth_org_id() AND public.auth_has_permission('users.manage'))
)
WITH CHECK (
    id = auth.uid() OR 
    (organization_id = public.auth_org_id() AND public.auth_has_permission('users.manage'))
);

-- 5. RLS Policies: Departments
CREATE POLICY "Users can view departments within their organization"
ON public.departments FOR SELECT
TO authenticated
USING (organization_id = public.auth_org_id());

CREATE POLICY "Admins can insert departments"
ON public.departments FOR INSERT
TO authenticated
WITH CHECK (organization_id = public.auth_org_id() AND public.auth_has_permission('organization.manage'));

CREATE POLICY "Admins can update departments"
ON public.departments FOR UPDATE
TO authenticated
USING (organization_id = public.auth_org_id() AND public.auth_has_permission('organization.manage'))
WITH CHECK (organization_id = public.auth_org_id() AND public.auth_has_permission('organization.manage'));

CREATE POLICY "Admins can delete departments"
ON public.departments FOR DELETE
TO authenticated
USING (organization_id = public.auth_org_id() AND public.auth_has_permission('organization.manage'));

-- 6. RLS Policies: Employees
CREATE POLICY "Users can view employees within their organization"
ON public.employees FOR SELECT
TO authenticated
USING (
    organization_id = public.auth_org_id() AND (
        user_id = auth.uid() OR
        public.auth_has_permission('employees.view')
    )
);

CREATE POLICY "HR/Admins can insert employee records"
ON public.employees FOR INSERT
TO authenticated
WITH CHECK (
    organization_id = public.auth_org_id() AND 
    public.auth_has_permission('employees.create')
);

CREATE POLICY "HR/Admins or employees themselves can update employee records"
ON public.employees FOR UPDATE
TO authenticated
USING (
    organization_id = public.auth_org_id() AND (
        public.auth_has_permission('employees.update') OR
        user_id = auth.uid()
    )
)
WITH CHECK (
    organization_id = public.auth_org_id() AND (
        public.auth_has_permission('employees.update') OR
        user_id = auth.uid()
    )
);

CREATE POLICY "Admins can delete employee records"
ON public.employees FOR DELETE
TO authenticated
USING (
    organization_id = public.auth_org_id() AND 
    public.auth_has_permission('employees.delete')
);

-- 7. RLS Policies: Roles
CREATE POLICY "Users can view system roles and organization roles"
ON public.roles FOR SELECT
TO authenticated
USING (
    is_system_role = true OR 
    organization_id = public.auth_org_id()
);

CREATE POLICY "Admins can manage custom roles"
ON public.roles FOR ALL
TO authenticated
USING (
    organization_id = public.auth_org_id() AND 
    public.auth_has_permission('organization.manage')
)
WITH CHECK (
    organization_id = public.auth_org_id() AND 
    public.auth_has_permission('organization.manage')
);

-- 8. RLS Policies: Permissions & Role Permissions
CREATE POLICY "Authenticated users can view permissions"
ON public.permissions FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "Authenticated users can view role permissions"
ON public.role_permissions FOR SELECT
TO authenticated
USING (true);

-- 9. RLS Policies: Profile Roles
CREATE POLICY "Users can view profile roles within their organization"
ON public.profile_roles FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = public.profile_roles.profile_id
          AND p.organization_id = public.auth_org_id()
    )
);

CREATE POLICY "Admins can manage profile roles"
ON public.profile_roles FOR ALL
TO authenticated
USING (
    public.auth_has_permission('users.manage') AND
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = public.profile_roles.profile_id
          AND p.organization_id = public.auth_org_id()
    )
)
WITH CHECK (
    public.auth_has_permission('users.manage') AND
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = public.profile_roles.profile_id
          AND p.organization_id = public.auth_org_id()
    )
);
