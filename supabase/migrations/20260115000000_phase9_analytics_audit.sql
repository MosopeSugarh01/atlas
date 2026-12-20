-- Atlas Phase 9: Executive analytics, immutable audit logs, and manager-scoped reporting.
--
-- HR and organization admins see organization-wide operational metrics.
-- Managers see the same report types scoped to their direct team.
-- Administrative updates, profile edits, leave approvals, and role changes
-- write an append-only audit log.

-- 1. Manager analytics permission --------------------------------------------------

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.key = 'analytics.view'
WHERE r.organization_id IS NULL
  AND r.name = 'manager'
ON CONFLICT DO NOTHING;

-- 2. Audit log ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    resource_target TEXT NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_audit_logs_org_row UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created
    ON public.audit_logs (organization_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Organization admins can read audit logs"
ON public.audit_logs FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('organization.manage')
);

CREATE POLICY "Blocked employees have no audit log access"
ON public.audit_logs AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.write_audit_log(
    p_organization_id UUID,
    p_action TEXT,
    p_resource_target TEXT,
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_id UUID;
BEGIN
    IF p_organization_id IS NULL OR btrim(COALESCE(p_action, '')) = '' THEN
        RETURN NULL;
    END IF;

    IF auth.uid() IS NOT NULL AND p_organization_id IS DISTINCT FROM public.auth_org_id() THEN
        RETURN NULL;
    END IF;

    INSERT INTO public.audit_logs (
        organization_id, actor_id, action, resource_target, metadata_json
    ) VALUES (
        p_organization_id,
        auth.uid(),
        btrim(p_action),
        COALESCE(NULLIF(btrim(p_resource_target), ''), 'unknown'),
        COALESCE(p_metadata, '{}'::jsonb)
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.write_audit_log(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_audit_employee_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM public.write_audit_log(
            NEW.organization_id,
            'employee.created',
            NEW.id::text,
            jsonb_build_object(
                'email', NEW.email,
                'employment_status', NEW.employment_status
            )
        );
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        PERFORM public.write_audit_log(
            NEW.organization_id,
            CASE
                WHEN NEW.employment_status IS DISTINCT FROM OLD.employment_status THEN 'employee.status_changed'
                ELSE 'employee.updated'
            END,
            NEW.id::text,
            jsonb_build_object(
                'from_status', OLD.employment_status,
                'to_status', NEW.employment_status,
                'department_id', NEW.department_id,
                'manager_id', NEW.manager_id
            )
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_audit_profile_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.organization_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status THEN
        PERFORM public.write_audit_log(
            NEW.organization_id,
            CASE
                WHEN NEW.role IS DISTINCT FROM OLD.role THEN 'role.changed'
                ELSE 'profile.status_changed'
            END,
            NEW.id::text,
            jsonb_build_object(
                'from_role', OLD.role,
                'to_role', NEW.role,
                'from_status', OLD.status,
                'to_status', NEW.status
            )
        );
    ELSIF NEW.first_name IS DISTINCT FROM OLD.first_name
       OR NEW.last_name IS DISTINCT FROM OLD.last_name
       OR NEW.email IS DISTINCT FROM OLD.email THEN
        PERFORM public.write_audit_log(
            NEW.organization_id,
            'profile.updated',
            NEW.id::text,
            jsonb_build_object('email', NEW.email)
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_audit_profile_role_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID;
    v_profile UUID;
    v_role UUID;
BEGIN
    v_profile := COALESCE(NEW.profile_id, OLD.profile_id);
    v_role := COALESCE(NEW.role_id, OLD.role_id);

    SELECT organization_id INTO v_org
    FROM public.profiles
    WHERE id = v_profile;

    IF v_org IS NULL THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    PERFORM public.write_audit_log(
        v_org,
        CASE WHEN TG_OP = 'DELETE' THEN 'role.removed' ELSE 'role.assigned' END,
        v_profile::text,
        jsonb_build_object('role_id', v_role)
    );

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_audit_leave_decisions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('approved', 'rejected') THEN
        PERFORM public.write_audit_log(
            NEW.organization_id,
            CASE WHEN NEW.status = 'approved' THEN 'leave.approved' ELSE 'leave.rejected' END,
            NEW.id::text,
            jsonb_build_object(
                'employee_id', NEW.employee_id,
                'from_status', OLD.status,
                'to_status', NEW.status
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS audit_employee_changes ON public.employees;
CREATE TRIGGER audit_employee_changes
AFTER INSERT OR UPDATE ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.trg_audit_employee_changes();

DROP TRIGGER IF EXISTS audit_profile_changes ON public.profiles;
CREATE TRIGGER audit_profile_changes
AFTER UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.trg_audit_profile_changes();

DROP TRIGGER IF EXISTS audit_profile_role_changes ON public.profile_roles;
CREATE TRIGGER audit_profile_role_changes
AFTER INSERT OR DELETE ON public.profile_roles
FOR EACH ROW EXECUTE FUNCTION public.trg_audit_profile_role_changes();

DROP TRIGGER IF EXISTS audit_leave_decisions ON public.leave_requests;
CREATE TRIGGER audit_leave_decisions
AFTER UPDATE OF status ON public.leave_requests
FOR EACH ROW EXECUTE FUNCTION public.trg_audit_leave_decisions();

REVOKE ALL ON FUNCTION public.trg_audit_employee_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_audit_profile_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_audit_profile_role_changes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_audit_leave_decisions() FROM PUBLIC, anon, authenticated;

-- 3. Analytics snapshot ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.load_analytics_snapshot()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_role TEXT;
    v_manager UUID := public.auth_employee_id();
    v_team_only BOOLEAN := FALSE;
    v_employee_ids UUID[];
    v_headcount INTEGER := 0;
    v_active INTEGER := 0;
    v_onboarding INTEGER := 0;
    v_result JSONB;
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.auth_has_permission('analytics.view') THEN
        RAISE EXCEPTION 'not allowed to view analytics' USING ERRCODE = '42501';
    END IF;

    SELECT role INTO v_role
    FROM public.profiles
    WHERE id = auth.uid();

    v_team_only := v_role = 'manager'
        AND NOT public.auth_has_permission('employees.view')
        AND NOT public.auth_has_permission('organization.manage');

    SELECT COALESCE(array_agg(e.id), '{}')
    INTO v_employee_ids
    FROM public.employees e
    WHERE e.organization_id = v_org
      AND (
          NOT v_team_only
          OR e.manager_id = v_manager
      );

    SELECT count(*) INTO v_headcount
    FROM public.employees e
    WHERE e.id = ANY (v_employee_ids);

    SELECT count(*) INTO v_active
    FROM public.employees e
    WHERE e.id = ANY (v_employee_ids)
      AND e.employment_status = 'active';

    SELECT count(*) INTO v_onboarding
    FROM public.employees e
    WHERE e.id = ANY (v_employee_ids)
      AND e.employment_status = 'onboarding';

    SELECT jsonb_build_object(
        'scope', CASE WHEN v_team_only THEN 'team' ELSE 'organization' END,
        'headcount', v_headcount,
        'active', v_active,
        'onboarding_employees', v_onboarding,
        'by_status', COALESCE((
            SELECT jsonb_object_agg(employment_status, n)
            FROM (
                SELECT employment_status, count(*) AS n
                FROM public.employees
                WHERE id = ANY (v_employee_ids)
                GROUP BY employment_status
            ) s
        ), '{}'::jsonb),
        'by_employment_type', COALESCE((
            SELECT jsonb_object_agg(employment_type, n)
            FROM (
                SELECT employment_type, count(*) AS n
                FROM public.employees
                WHERE id = ANY (v_employee_ids)
                GROUP BY employment_type
            ) t
        ), '{}'::jsonb),
        'departments', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('name', name, 'count', n) ORDER BY name)
            FROM (
                SELECT COALESCE(d.name, 'Unassigned') AS name, count(*) AS n
                FROM public.employees e
                LEFT JOIN public.departments d ON d.id = e.department_id
                WHERE e.id = ANY (v_employee_ids)
                GROUP BY COALESCE(d.name, 'Unassigned')
            ) d
        ), '[]'::jsonb),
        'onboarding', jsonb_build_object(
            'in_progress', (
                SELECT count(*) FROM public.onboarding_assignments a
                WHERE a.organization_id = v_org
                  AND a.employee_id = ANY (v_employee_ids)
                  AND a.status = 'in_progress'
            ),
            'completed', (
                SELECT count(*) FROM public.onboarding_assignments a
                WHERE a.organization_id = v_org
                  AND a.employee_id = ANY (v_employee_ids)
                  AND a.status = 'completed'
            ),
            'delayed', (
                SELECT count(*) FROM public.onboarding_assignments a
                WHERE a.organization_id = v_org
                  AND a.employee_id = ANY (v_employee_ids)
                  AND a.status = 'in_progress'
                  AND a.started_at < NOW() - INTERVAL '14 days'
            ),
            'completion_rate', (
                SELECT CASE
                    WHEN count(*) = 0 THEN 0
                    ELSE round(100.0 * count(*) FILTER (WHERE status = 'completed') / count(*))
                END
                FROM public.onboarding_assignments a
                WHERE a.organization_id = v_org
                  AND a.employee_id = ANY (v_employee_ids)
                  AND a.status IN ('in_progress', 'completed')
            )
        ),
        'leave', jsonb_build_object(
            'approved_days', COALESCE((
                SELECT sum(duration_days) FROM public.leave_requests r
                WHERE r.organization_id = v_org
                  AND r.employee_id = ANY (v_employee_ids)
                  AND r.status = 'approved'
                  AND extract(year from r.start_date) = extract(year from CURRENT_DATE)
            ), 0),
            'pending', (
                SELECT count(*) FROM public.leave_requests r
                WHERE r.organization_id = v_org
                  AND r.employee_id = ANY (v_employee_ids)
                  AND r.status = 'pending'
            ),
            'peak_month', (
                SELECT to_char(date_trunc('month', r.start_date), 'Mon YYYY')
                FROM public.leave_requests r
                WHERE r.organization_id = v_org
                  AND r.employee_id = ANY (v_employee_ids)
                  AND r.status = 'approved'
                  AND extract(year from r.start_date) = extract(year from CURRENT_DATE)
                GROUP BY date_trunc('month', r.start_date)
                ORDER BY count(*) DESC, date_trunc('month', r.start_date) DESC
                LIMIT 1
            )
        ),
        'hr_requests', jsonb_build_object(
            'total', (
                SELECT count(*) FROM public.hr_requests r
                WHERE r.organization_id = v_org
                  AND (
                      (NOT v_team_only AND public.auth_has_permission('requests.manage'))
                      OR r.requester_id = ANY (v_employee_ids)
                  )
            ),
            'open', (
                SELECT count(*) FROM public.hr_requests r
                WHERE r.organization_id = v_org
                  AND r.status IN ('pending', 'in_review', 'processing')
                  AND (
                      (NOT v_team_only AND public.auth_has_permission('requests.manage'))
                      OR r.requester_id = ANY (v_employee_ids)
                  )
            ),
            'avg_resolution_hours', (
                SELECT round(avg(extract(epoch FROM (r.updated_at - r.created_at)) / 3600.0)::numeric, 1)
                FROM public.hr_requests r
                WHERE r.organization_id = v_org
                  AND r.status IN ('completed', 'rejected')
                  AND (
                      (NOT v_team_only AND public.auth_has_permission('requests.manage'))
                      OR r.requester_id = ANY (v_employee_ids)
                  )
            )
        )
    ) INTO v_result;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.load_analytics_snapshot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.load_analytics_snapshot() TO authenticated;
