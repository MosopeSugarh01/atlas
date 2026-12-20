-- Atlas Phase 4: Leave policy engine, balance tracker, and approval routing.
--
-- HR configures leave types and organization holidays. Eligible employees
-- receive an annual balance. Requests exclude weekends and holidays, reserve
-- pending days, and route to the direct manager. HR can override a decision.
-- Approved leave deducts from the balance. Status changes are recorded on
-- leave_request_events. Email and the notification center stay in Phase 8.

-- 1. Tables ------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.leave_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    annual_days INTEGER NOT NULL CHECK (annual_days >= 0),
    carries_over BOOLEAN NOT NULL DEFAULT FALSE,
    max_carry_over INTEGER NOT NULL DEFAULT 0 CHECK (max_carry_over >= 0),
    requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_leave_types_org_row UNIQUE (organization_id, id),
    CONSTRAINT uq_leave_types_org_name UNIQUE (organization_id, name),
    CONSTRAINT chk_leave_types_carry CHECK (
        (carries_over = FALSE AND max_carry_over = 0)
        OR (carries_over = TRUE)
    )
);

CREATE TABLE IF NOT EXISTS public.leave_holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    holiday_date DATE NOT NULL,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_leave_holidays_org_row UNIQUE (organization_id, id),
    CONSTRAINT uq_leave_holidays_org_date UNIQUE (organization_id, holiday_date)
);

CREATE TABLE IF NOT EXISTS public.leave_balances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL,
    leave_type_id UUID NOT NULL,
    year INTEGER NOT NULL CHECK (year >= 2000 AND year <= 2100),
    allocated INTEGER NOT NULL CHECK (allocated >= 0),
    used INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0),
    pending INTEGER NOT NULL DEFAULT 0 CHECK (pending >= 0),
    carried_over INTEGER NOT NULL DEFAULT 0 CHECK (carried_over >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_leave_balances_org_row UNIQUE (organization_id, id),
    CONSTRAINT uq_leave_balances_employee_type_year UNIQUE (employee_id, leave_type_id, year),
    CONSTRAINT fk_leave_balances_employee
        FOREIGN KEY (organization_id, employee_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_leave_balances_type
        FOREIGN KEY (organization_id, leave_type_id)
        REFERENCES public.leave_types (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT chk_leave_balances_usage CHECK (used + pending <= allocated)
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL,
    leave_type_id UUID NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    duration_days INTEGER NOT NULL CHECK (duration_days > 0),
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    approver_id UUID,
    reviewer_comment TEXT,
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_leave_requests_org_row UNIQUE (organization_id, id),
    CONSTRAINT chk_leave_requests_dates CHECK (end_date >= start_date),
    CONSTRAINT fk_leave_requests_employee
        FOREIGN KEY (organization_id, employee_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_leave_requests_type
        FOREIGN KEY (organization_id, leave_type_id)
        REFERENCES public.leave_types (organization_id, id),
    CONSTRAINT fk_leave_requests_approver
        FOREIGN KEY (organization_id, approver_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE SET NULL (approver_id),
    CONSTRAINT fk_leave_requests_reviewer
        FOREIGN KEY (organization_id, reviewed_by)
        REFERENCES public.employees (organization_id, id)
        ON DELETE SET NULL (reviewed_by)
);

CREATE TABLE IF NOT EXISTS public.leave_request_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    request_id UUID NOT NULL,
    actor_employee_id UUID,
    action TEXT NOT NULL CHECK (action IN ('submitted', 'approved', 'rejected', 'cancelled', 'overridden')),
    from_status TEXT,
    to_status TEXT NOT NULL,
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_leave_request_events_request
        FOREIGN KEY (organization_id, request_id)
        REFERENCES public.leave_requests (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_leave_request_events_actor
        FOREIGN KEY (organization_id, actor_employee_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE SET NULL (actor_employee_id)
);

CREATE INDEX IF NOT EXISTS idx_leave_types_org ON public.leave_types (organization_id);
CREATE INDEX IF NOT EXISTS idx_leave_holidays_org ON public.leave_holidays (organization_id);
CREATE INDEX IF NOT EXISTS idx_leave_balances_employee ON public.leave_balances (employee_id, year);
CREATE INDEX IF NOT EXISTS idx_leave_requests_employee ON public.leave_requests (employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_approver ON public.leave_requests (approver_id, status);
CREATE INDEX IF NOT EXISTS idx_leave_request_events_request ON public.leave_request_events (request_id, created_at);

CREATE TRIGGER update_leave_types_updated_at
BEFORE UPDATE ON public.leave_types
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_leave_holidays_updated_at
BEFORE UPDATE ON public.leave_holidays
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_leave_balances_updated_at
BEFORE UPDATE ON public.leave_balances
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_leave_requests_updated_at
BEFORE UPDATE ON public.leave_requests
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. Helpers -----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auth_can_view_leave_employee(p_employee_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.id = p_employee_id
          AND e.organization_id = public.auth_org_id()
          AND (
              e.id = public.auth_employee_id()
              OR e.manager_id = public.auth_employee_id()
              OR public.auth_has_permission('leave.manage')
          )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.auth_can_view_leave_employee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_can_view_leave_employee(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.leave_org_year(p_organization_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
    v_tz TEXT;
BEGIN
    SELECT timezone INTO v_tz
    FROM public.organizations
    WHERE id = p_organization_id;

    RETURN EXTRACT(YEAR FROM (NOW() AT TIME ZONE COALESCE(v_tz, 'UTC')))::INTEGER;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_duration_days(
    p_organization_id UUID,
    p_start DATE,
    p_end DATE
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
    v_day DATE;
    v_count INTEGER := 0;
BEGIN
    IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN
        RETURN 0;
    END IF;

    v_day := p_start;
    WHILE v_day <= p_end LOOP
        IF EXTRACT(ISODOW FROM v_day) < 6
           AND NOT EXISTS (
               SELECT 1
               FROM public.leave_holidays h
               WHERE h.organization_id = p_organization_id
                 AND h.holiday_date = v_day
           ) THEN
            v_count := v_count + 1;
        END IF;
        v_day := v_day + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_carry_over_days(
    p_leave_type public.leave_types,
    p_previous public.leave_balances
)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_unused INTEGER;
BEGIN
    IF p_previous.id IS NULL OR NOT p_leave_type.carries_over THEN
        RETURN 0;
    END IF;

    v_unused := GREATEST(p_previous.allocated - p_previous.used, 0);
    RETURN LEAST(v_unused, p_leave_type.max_carry_over);
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_employee_leave_balances(
    p_organization_id UUID,
    p_employee_id UUID,
    p_year INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_type public.leave_types%ROWTYPE;
    v_previous public.leave_balances%ROWTYPE;
    v_carry INTEGER;
    v_allocated INTEGER;
BEGIN
    FOR v_type IN
        SELECT *
        FROM public.leave_types
        WHERE organization_id = p_organization_id
          AND status = 'active'
    LOOP
        IF EXISTS (
            SELECT 1
            FROM public.leave_balances
            WHERE employee_id = p_employee_id
              AND leave_type_id = v_type.id
              AND year = p_year
        ) THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_previous
        FROM public.leave_balances
        WHERE employee_id = p_employee_id
          AND leave_type_id = v_type.id
          AND year = p_year - 1;

        v_carry := public.leave_carry_over_days(v_type, v_previous);
        v_allocated := v_type.annual_days + v_carry;

        INSERT INTO public.leave_balances (
            organization_id, employee_id, leave_type_id, year,
            allocated, used, pending, carried_over
        ) VALUES (
            p_organization_id, p_employee_id, v_type.id, p_year,
            v_allocated, 0, 0, v_carry
        );
    END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.allocate_leave_balances_for_employee()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.employment_status IN ('onboarding', 'active') THEN
        PERFORM public.ensure_employee_leave_balances(
            NEW.organization_id,
            NEW.id,
            public.leave_org_year(NEW.organization_id)
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER allocate_leave_balances_for_employee
AFTER INSERT OR UPDATE OF employment_status ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.allocate_leave_balances_for_employee();

CREATE OR REPLACE FUNCTION public.record_leave_request_event(
    p_organization_id UUID,
    p_request_id UUID,
    p_action TEXT,
    p_from_status TEXT,
    p_to_status TEXT,
    p_comment TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.leave_request_events (
        organization_id, request_id, actor_employee_id, action, from_status, to_status, comment
    ) VALUES (
        p_organization_id,
        p_request_id,
        public.auth_employee_id(),
        p_action,
        p_from_status,
        p_to_status,
        NULLIF(btrim(COALESCE(p_comment, '')), '')
    );
END;
$$;

-- 3. RLS ---------------------------------------------------------------------------

ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_request_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Leave viewers can read leave types"
ON public.leave_types FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.view')
);

CREATE POLICY "Leave managers can insert leave types"
ON public.leave_types FOR INSERT TO authenticated
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.manage')
);

CREATE POLICY "Leave managers can update leave types"
ON public.leave_types FOR UPDATE TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.manage')
)
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.manage')
);

CREATE POLICY "Leave viewers can read holidays"
ON public.leave_holidays FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.view')
);

CREATE POLICY "Leave managers can insert holidays"
ON public.leave_holidays FOR INSERT TO authenticated
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.manage')
);

CREATE POLICY "Leave managers can update holidays"
ON public.leave_holidays FOR UPDATE TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.manage')
)
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.manage')
);

CREATE POLICY "Leave managers can delete holidays"
ON public.leave_holidays FOR DELETE TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('leave.manage')
);

CREATE POLICY "Leave balances visible to self, manager, and HR"
ON public.leave_balances FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_can_view_leave_employee(employee_id)
);

CREATE POLICY "Leave requests visible to self, manager, and HR"
ON public.leave_requests FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_can_view_leave_employee(employee_id)
);

CREATE POLICY "Leave history visible to self, manager, and HR"
ON public.leave_request_events FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND EXISTS (
        SELECT 1
        FROM public.leave_requests r
        WHERE r.id = request_id
          AND r.organization_id = public.auth_org_id()
          AND public.auth_can_view_leave_employee(r.employee_id)
    )
);

CREATE POLICY "Blocked employees have no leave type access"
ON public.leave_types AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no leave holiday access"
ON public.leave_holidays AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no leave balance access"
ON public.leave_balances AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no leave request access"
ON public.leave_requests AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no leave history access"
ON public.leave_request_events AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- 4. State transitions -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ensure_leave_balances()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_year INTEGER;
    v_employee RECORD;
    v_count INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.auth_has_permission('leave.view') THEN
        RAISE EXCEPTION 'not allowed to open leave balances' USING ERRCODE = '42501';
    END IF;

    v_year := public.leave_org_year(v_org);

    FOR v_employee IN
        SELECT id
        FROM public.employees
        WHERE organization_id = v_org
          AND employment_status IN ('onboarding', 'active')
          AND (
              id = public.auth_employee_id()
              OR manager_id = public.auth_employee_id()
              OR public.auth_has_permission('leave.manage')
          )
    LOOP
        PERFORM public.ensure_employee_leave_balances(v_org, v_employee.id, v_year);
        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_leave_type(
    p_leave_type_id UUID,
    p_name TEXT,
    p_annual_days INTEGER,
    p_carries_over BOOLEAN,
    p_max_carry_over INTEGER,
    p_requires_approval BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_id UUID;
    v_year INTEGER;
    v_employee RECORD;
    v_carry INTEGER;
    v_allocated INTEGER;
    v_balance public.leave_balances%ROWTYPE;
    v_type public.leave_types%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('leave.manage') THEN
        RAISE EXCEPTION 'not allowed to manage leave types' USING ERRCODE = '42501';
    END IF;

    IF p_name IS NULL OR btrim(p_name) = '' THEN
        RAISE EXCEPTION 'leave type name is required' USING ERRCODE = '23514';
    END IF;

    IF p_annual_days IS NULL OR p_annual_days < 0 THEN
        RAISE EXCEPTION 'annual days must be zero or more' USING ERRCODE = '23514';
    END IF;

    IF COALESCE(p_carries_over, FALSE) = FALSE THEN
        p_max_carry_over := 0;
    ELSIF p_max_carry_over IS NULL OR p_max_carry_over < 0 THEN
        RAISE EXCEPTION 'carry-over limit must be zero or more' USING ERRCODE = '23514';
    END IF;

    IF p_leave_type_id IS NULL THEN
        INSERT INTO public.leave_types (
            organization_id, name, annual_days, carries_over, max_carry_over, requires_approval
        ) VALUES (
            v_org, btrim(p_name), p_annual_days, COALESCE(p_carries_over, FALSE),
            COALESCE(p_max_carry_over, 0), COALESCE(p_requires_approval, TRUE)
        )
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.leave_types
        SET name = btrim(p_name),
            annual_days = p_annual_days,
            carries_over = COALESCE(p_carries_over, FALSE),
            max_carry_over = COALESCE(p_max_carry_over, 0),
            requires_approval = COALESCE(p_requires_approval, TRUE)
        WHERE id = p_leave_type_id
          AND organization_id = v_org
          AND status = 'active'
        RETURNING id INTO v_id;

        IF v_id IS NULL THEN
            RAISE EXCEPTION 'leave type not found' USING ERRCODE = '23514';
        END IF;
    END IF;

    SELECT * INTO v_type FROM public.leave_types WHERE id = v_id;
    v_year := public.leave_org_year(v_org);

    FOR v_employee IN
        SELECT id
        FROM public.employees
        WHERE organization_id = v_org
          AND employment_status IN ('onboarding', 'active')
    LOOP
        PERFORM public.ensure_employee_leave_balances(v_org, v_employee.id, v_year);

        SELECT * INTO v_balance
        FROM public.leave_balances
        WHERE employee_id = v_employee.id
          AND leave_type_id = v_id
          AND year = v_year
        FOR UPDATE;

        v_carry := v_balance.carried_over;
        v_allocated := GREATEST(v_type.annual_days + v_carry, v_balance.used + v_balance.pending);

        UPDATE public.leave_balances
        SET allocated = v_allocated
        WHERE id = v_balance.id;
    END LOOP;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_leave_type(p_leave_type_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('leave.manage') THEN
        RAISE EXCEPTION 'not allowed to manage leave types' USING ERRCODE = '42501';
    END IF;

    UPDATE public.leave_types
    SET status = 'archived'
    WHERE id = p_leave_type_id
      AND organization_id = v_org
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'leave type not found' USING ERRCODE = '23514';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_leave_holiday(
    p_holiday_id UUID,
    p_holiday_date DATE,
    p_name TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_id UUID;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('leave.manage') THEN
        RAISE EXCEPTION 'not allowed to manage holidays' USING ERRCODE = '42501';
    END IF;

    IF p_holiday_date IS NULL OR p_name IS NULL OR btrim(p_name) = '' THEN
        RAISE EXCEPTION 'holiday date and name are required' USING ERRCODE = '23514';
    END IF;

    IF p_holiday_id IS NULL THEN
        INSERT INTO public.leave_holidays (organization_id, holiday_date, name)
        VALUES (v_org, p_holiday_date, btrim(p_name))
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.leave_holidays
        SET holiday_date = p_holiday_date,
            name = btrim(p_name)
        WHERE id = p_holiday_id
          AND organization_id = v_org
        RETURNING id INTO v_id;

        IF v_id IS NULL THEN
            RAISE EXCEPTION 'holiday not found' USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_leave_holiday(p_holiday_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('leave.manage') THEN
        RAISE EXCEPTION 'not allowed to manage holidays' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.leave_holidays
    WHERE id = p_holiday_id
      AND organization_id = v_org;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'holiday not found' USING ERRCODE = '23514';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_leave_request(
    p_leave_type_id UUID,
    p_start_date DATE,
    p_end_date DATE,
    p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_employee public.employees%ROWTYPE;
    v_type public.leave_types%ROWTYPE;
    v_year INTEGER;
    v_duration INTEGER;
    v_balance public.leave_balances%ROWTYPE;
    v_request UUID;
    v_status TEXT;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('leave.create') THEN
        RAISE EXCEPTION 'not allowed to request leave' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_employee
    FROM public.employees
    WHERE id = public.auth_employee_id()
      AND organization_id = v_org
    FOR UPDATE;

    IF NOT FOUND OR v_employee.employment_status NOT IN ('onboarding', 'active') THEN
        RAISE EXCEPTION 'employee is not eligible to request leave' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_type
    FROM public.leave_types
    WHERE id = p_leave_type_id
      AND organization_id = v_org
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'leave type not found' USING ERRCODE = '23514';
    END IF;

    IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date THEN
        RAISE EXCEPTION 'leave dates are invalid' USING ERRCODE = '23514';
    END IF;

    IF EXTRACT(YEAR FROM p_start_date) <> EXTRACT(YEAR FROM p_end_date) THEN
        RAISE EXCEPTION 'leave must start and end in the same year' USING ERRCODE = '23514';
    END IF;

    v_year := EXTRACT(YEAR FROM p_start_date)::INTEGER;
    PERFORM public.ensure_employee_leave_balances(v_org, v_employee.id, v_year);

    v_duration := public.leave_duration_days(v_org, p_start_date, p_end_date);
    IF v_duration <= 0 THEN
        RAISE EXCEPTION 'leave duration must include at least one working day' USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.leave_requests r
        WHERE r.employee_id = v_employee.id
          AND r.status IN ('pending', 'approved')
          AND r.start_date <= p_end_date
          AND r.end_date >= p_start_date
    ) THEN
        RAISE EXCEPTION 'leave dates overlap an existing request' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_balance
    FROM public.leave_balances
    WHERE employee_id = v_employee.id
      AND leave_type_id = v_type.id
      AND year = v_year
    FOR UPDATE;

    IF NOT FOUND OR (v_balance.allocated - v_balance.used - v_balance.pending) < v_duration THEN
        RAISE EXCEPTION 'leave request exceeds the remaining balance' USING ERRCODE = '23514';
    END IF;

    IF v_type.requires_approval THEN
        v_status := 'pending';
        UPDATE public.leave_balances
        SET pending = pending + v_duration
        WHERE id = v_balance.id;
    ELSE
        v_status := 'approved';
        UPDATE public.leave_balances
        SET used = used + v_duration
        WHERE id = v_balance.id;
    END IF;

    INSERT INTO public.leave_requests (
        organization_id, employee_id, leave_type_id, start_date, end_date,
        duration_days, reason, status, approver_id, reviewed_at, reviewed_by
    ) VALUES (
        v_org, v_employee.id, v_type.id, p_start_date, p_end_date,
        v_duration, NULLIF(btrim(COALESCE(p_reason, '')), ''), v_status, v_employee.manager_id,
        CASE WHEN v_status = 'approved' THEN NOW() ELSE NULL END,
        CASE WHEN v_status = 'approved' THEN v_employee.id ELSE NULL END
    )
    RETURNING id INTO v_request;

    PERFORM public.record_leave_request_event(
        v_org, v_request, 'submitted', NULL, v_status, p_reason
    );

    RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_leave_request(p_request_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_request public.leave_requests%ROWTYPE;
    v_year INTEGER;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('leave.create') THEN
        RAISE EXCEPTION 'not allowed to cancel leave' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_request
    FROM public.leave_requests
    WHERE id = p_request_id
      AND organization_id = v_org
    FOR UPDATE;

    IF NOT FOUND OR v_request.employee_id <> public.auth_employee_id() THEN
        RAISE EXCEPTION 'leave request not found' USING ERRCODE = '23514';
    END IF;

    IF v_request.status <> 'pending' THEN
        RAISE EXCEPTION 'only a pending leave request can be cancelled' USING ERRCODE = '23514';
    END IF;

    v_year := EXTRACT(YEAR FROM v_request.start_date)::INTEGER;

    UPDATE public.leave_balances
    SET pending = pending - v_request.duration_days
    WHERE employee_id = v_request.employee_id
      AND leave_type_id = v_request.leave_type_id
      AND year = v_year;

    UPDATE public.leave_requests
    SET status = 'cancelled'
    WHERE id = v_request.id;

    PERFORM public.record_leave_request_event(
        v_org, v_request.id, 'cancelled', 'pending', 'cancelled', NULL
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.review_leave_request(
    p_request_id UUID,
    p_decision TEXT,
    p_comment TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_actor UUID := public.auth_employee_id();
    v_request public.leave_requests%ROWTYPE;
    v_employee public.employees%ROWTYPE;
    v_balance public.leave_balances%ROWTYPE;
    v_year INTEGER;
    v_is_hr BOOLEAN := public.auth_has_permission('leave.manage');
    v_is_manager BOOLEAN := FALSE;
    v_action TEXT;
    v_from TEXT;
BEGIN
    IF auth.uid() IS NULL OR v_actor IS NULL THEN
        RAISE EXCEPTION 'not allowed to review leave' USING ERRCODE = '42501';
    END IF;

    IF p_decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'leave decision is invalid' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_request
    FROM public.leave_requests
    WHERE id = p_request_id
      AND organization_id = v_org
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'leave request not found' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_employee
    FROM public.employees
    WHERE id = v_request.employee_id
      AND organization_id = v_org;

    v_is_manager := public.auth_has_permission('leave.approve')
        AND v_employee.manager_id = v_actor
        AND v_request.employee_id <> v_actor;

    IF NOT v_is_hr AND NOT v_is_manager THEN
        RAISE EXCEPTION 'not allowed to review this leave request' USING ERRCODE = '42501';
    END IF;

    IF v_request.employee_id = v_actor AND NOT v_is_hr THEN
        RAISE EXCEPTION 'you cannot review your own leave request' USING ERRCODE = '42501';
    END IF;

    IF v_request.status IN ('cancelled') THEN
        RAISE EXCEPTION 'cancelled leave cannot be reviewed' USING ERRCODE = '23514';
    END IF;

    IF NOT v_is_hr AND v_request.status <> 'pending' THEN
        RAISE EXCEPTION 'managers can review only pending leave requests' USING ERRCODE = '23514';
    END IF;

    IF v_is_hr AND v_request.status = p_decision THEN
        RAISE EXCEPTION 'leave request already has that decision' USING ERRCODE = '23514';
    END IF;

    IF p_decision = 'rejected' AND (p_comment IS NULL OR btrim(p_comment) = '') THEN
        RAISE EXCEPTION 'a comment is required to reject leave' USING ERRCODE = '23514';
    END IF;

    v_year := EXTRACT(YEAR FROM v_request.start_date)::INTEGER;
    v_from := v_request.status;

    SELECT * INTO v_balance
    FROM public.leave_balances
    WHERE employee_id = v_request.employee_id
      AND leave_type_id = v_request.leave_type_id
      AND year = v_year
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'leave balance not found' USING ERRCODE = '23514';
    END IF;

    IF v_request.status = 'pending' AND p_decision = 'approved' THEN
        UPDATE public.leave_balances
        SET pending = pending - v_request.duration_days,
            used = used + v_request.duration_days
        WHERE id = v_balance.id;
    ELSIF v_request.status = 'pending' AND p_decision = 'rejected' THEN
        UPDATE public.leave_balances
        SET pending = pending - v_request.duration_days
        WHERE id = v_balance.id;
    ELSIF v_request.status = 'approved' AND p_decision = 'rejected' THEN
        UPDATE public.leave_balances
        SET used = used - v_request.duration_days
        WHERE id = v_balance.id;
    ELSIF v_request.status = 'rejected' AND p_decision = 'approved' THEN
        IF (v_balance.allocated - v_balance.used - v_balance.pending) < v_request.duration_days THEN
            RAISE EXCEPTION 'leave request exceeds the remaining balance' USING ERRCODE = '23514';
        END IF;
        UPDATE public.leave_balances
        SET used = used + v_request.duration_days
        WHERE id = v_balance.id;
    END IF;

    UPDATE public.leave_requests
    SET status = p_decision,
        reviewer_comment = NULLIF(btrim(COALESCE(p_comment, '')), ''),
        reviewed_at = NOW(),
        reviewed_by = v_actor
    WHERE id = v_request.id;

    v_action := CASE
        WHEN v_from = 'pending' THEN p_decision
        ELSE 'overridden'
    END;

    PERFORM public.record_leave_request_event(
        v_org, v_request.id, v_action, v_from, p_decision, p_comment
    );
END;
$$;

REVOKE ALL ON FUNCTION public.leave_org_year(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.leave_duration_days(UUID, DATE, DATE) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ensure_employee_leave_balances(UUID, UUID, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_leave_request_event(UUID, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ensure_leave_balances() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_leave_type(UUID, TEXT, INTEGER, BOOLEAN, INTEGER, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archive_leave_type(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_leave_holiday(UUID, DATE, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_leave_holiday(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_leave_request(UUID, DATE, DATE, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_leave_request(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_leave_request(UUID, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.leave_duration_days(UUID, DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_leave_balances() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_leave_type(UUID, TEXT, INTEGER, BOOLEAN, INTEGER, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_leave_type(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_leave_holiday(UUID, DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_leave_holiday(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_leave_request(UUID, DATE, DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_leave_request(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_leave_request(UUID, TEXT, TEXT) TO authenticated;

-- Existing eligible employees receive balances for the current year once types exist.
-- Types are created later, so allocation happens in save_leave_type and the employee trigger.
