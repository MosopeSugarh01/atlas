-- Atlas Phase 3: Onboarding checklists, assignment, document review, and completion.
--
-- Account activation now moves an invited employee to onboarding. HR marks
-- onboarding complete, which moves that employee to active.
--
-- Onboarding documents live in the private storage bucket onboarding-documents.
-- They are separate from the Phase 6 knowledge store.

-- 1. Activation lands in onboarding ------------------------------------------------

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
       AND NEW.employment_status = 'onboarding'
       AND (to_jsonb(NEW) - ARRAY['employment_status', 'updated_at'])
           IS NOT DISTINCT FROM (to_jsonb(OLD) - ARRAY['employment_status', 'updated_at'])
       AND current_setting('atlas.invited_activation', true) = '1'
       AND current_user NOT IN ('authenticated', 'anon', 'authenticator') THEN
        RETURN NEW;
    END IF;

    IF OLD.employment_status IN ('invited', 'active', 'onboarding')
       AND NEW.employment_status = 'onboarding'
       AND (to_jsonb(NEW) - ARRAY['employment_status', 'updated_at'])
           IS NOT DISTINCT FROM (to_jsonb(OLD) - ARRAY['employment_status', 'updated_at'])
       AND current_setting('atlas.onboarding_transition', true) = '1'
       AND current_user NOT IN ('authenticated', 'anon', 'authenticator') THEN
        RETURN NEW;
    END IF;

    IF OLD.employment_status = 'onboarding'
       AND NEW.employment_status = 'active'
       AND (to_jsonb(NEW) - ARRAY['employment_status', 'updated_at'])
           IS NOT DISTINCT FROM (to_jsonb(OLD) - ARRAY['employment_status', 'updated_at'])
       AND current_setting('atlas.onboarding_transition', true) = '1'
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
    SET employment_status = 'onboarding'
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

-- 2. Tables ------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.onboarding_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_onboarding_templates_org_row UNIQUE (organization_id, id),
    CONSTRAINT onboarding_templates_name_not_blank CHECK (length(btrim(name)) > 0)
);

CREATE TABLE IF NOT EXISTS public.onboarding_template_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    template_id UUID NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    item_type TEXT NOT NULL CHECK (item_type IN ('task', 'document')),
    required BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_onboarding_template_items_org_row UNIQUE (organization_id, id),
    CONSTRAINT onboarding_template_items_title_not_blank CHECK (length(btrim(title)) > 0),
    CONSTRAINT fk_onboarding_template_items_template
        FOREIGN KEY (organization_id, template_id)
        REFERENCES public.onboarding_templates (organization_id, id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.onboarding_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL,
    template_id UUID,
    template_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'cancelled')),
    progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    completed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    last_reminded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_onboarding_assignments_org_row UNIQUE (organization_id, id),
    CONSTRAINT fk_onboarding_assignments_employee
        FOREIGN KEY (organization_id, employee_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_onboarding_assignments_template
        FOREIGN KEY (organization_id, template_id)
        REFERENCES public.onboarding_templates (organization_id, id)
        ON DELETE SET NULL (template_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_onboarding_assignments_one_open
    ON public.onboarding_assignments (employee_id)
    WHERE status = 'in_progress';

CREATE TABLE IF NOT EXISTS public.onboarding_assignment_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    assignment_id UUID NOT NULL,
    employee_id UUID NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    item_type TEXT NOT NULL CHECK (item_type IN ('task', 'document')),
    required BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'completed', 'submitted', 'approved', 'revision_requested')),
    review_note TEXT,
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    storage_path TEXT,
    file_name TEXT,
    file_size BIGINT,
    content_type TEXT,
    uploaded_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_onboarding_assignment_items_org_row UNIQUE (organization_id, id),
    CONSTRAINT fk_onboarding_assignment_items_assignment
        FOREIGN KEY (organization_id, assignment_id)
        REFERENCES public.onboarding_assignments (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_onboarding_assignment_items_employee
        FOREIGN KEY (organization_id, employee_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT onboarding_assignment_items_status_matches_type CHECK (
        (item_type = 'task' AND status IN ('pending', 'completed'))
        OR (item_type = 'document' AND status IN ('pending', 'submitted', 'approved', 'revision_requested'))
    )
);

CREATE TABLE IF NOT EXISTS public.onboarding_reminders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    assignment_id UUID NOT NULL,
    employee_id UUID NOT NULL,
    outstanding_count INTEGER NOT NULL CHECK (outstanding_count > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    acknowledged_at TIMESTAMPTZ,
    CONSTRAINT fk_onboarding_reminders_assignment
        FOREIGN KEY (organization_id, assignment_id)
        REFERENCES public.onboarding_assignments (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_onboarding_reminders_employee
        FOREIGN KEY (organization_id, employee_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_onboarding_templates_org ON public.onboarding_templates (organization_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_template_items_template ON public.onboarding_template_items (template_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_assignments_org ON public.onboarding_assignments (organization_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_assignments_employee ON public.onboarding_assignments (employee_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_assignment_items_assignment ON public.onboarding_assignment_items (assignment_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_reminders_employee ON public.onboarding_reminders (employee_id);

CREATE TRIGGER update_onboarding_templates_updated_at
BEFORE UPDATE ON public.onboarding_templates
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_onboarding_template_items_updated_at
BEFORE UPDATE ON public.onboarding_template_items
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_onboarding_assignments_updated_at
BEFORE UPDATE ON public.onboarding_assignments
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_onboarding_assignment_items_updated_at
BEFORE UPDATE ON public.onboarding_assignment_items
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 3. Visibility helper -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auth_can_view_onboarding_employee(p_employee_id UUID)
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
              OR public.auth_has_permission('onboarding.manage')
          )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.auth_can_view_onboarding_employee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_can_view_onboarding_employee(UUID) TO authenticated;

-- 4. Progress ----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.refresh_onboarding_progress()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_assignment UUID;
    v_total INTEGER;
    v_done INTEGER;
BEGIN
    v_assignment := COALESCE(NEW.assignment_id, OLD.assignment_id);

    SELECT
        count(*),
        count(*) FILTER (
            WHERE (item_type = 'task' AND status = 'completed')
               OR (item_type = 'document' AND status = 'approved')
        )
    INTO v_total, v_done
    FROM public.onboarding_assignment_items
    WHERE assignment_id = v_assignment;

    UPDATE public.onboarding_assignments
    SET progress_percent = CASE
        WHEN v_total = 0 THEN 0
        ELSE round((v_done::numeric / v_total::numeric) * 100)
    END
    WHERE id = v_assignment;

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER refresh_onboarding_progress
AFTER INSERT OR UPDATE OR DELETE ON public.onboarding_assignment_items
FOR EACH ROW EXECUTE FUNCTION public.refresh_onboarding_progress();

-- 5. RLS ---------------------------------------------------------------------------

ALTER TABLE public.onboarding_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_template_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_assignment_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_reminders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Onboarding staff can view templates"
ON public.onboarding_templates FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND (
        public.auth_has_permission('onboarding.create')
        OR public.auth_has_permission('onboarding.manage')
    )
);

CREATE POLICY "Onboarding creators can insert templates"
ON public.onboarding_templates FOR INSERT TO authenticated
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('onboarding.create')
);

CREATE POLICY "Onboarding creators can update templates"
ON public.onboarding_templates FOR UPDATE TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('onboarding.create')
)
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('onboarding.create')
);

CREATE POLICY "Onboarding staff can view template items"
ON public.onboarding_template_items FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND (
        public.auth_has_permission('onboarding.create')
        OR public.auth_has_permission('onboarding.manage')
    )
);

CREATE POLICY "Onboarding creators can insert template items"
ON public.onboarding_template_items FOR INSERT TO authenticated
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('onboarding.create')
);

CREATE POLICY "Onboarding creators can update template items"
ON public.onboarding_template_items FOR UPDATE TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('onboarding.create')
)
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('onboarding.create')
);

CREATE POLICY "Onboarding creators can delete template items"
ON public.onboarding_template_items FOR DELETE TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('onboarding.create')
);

CREATE POLICY "Onboarding assignments visible to self, manager, and HR"
ON public.onboarding_assignments FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_can_view_onboarding_employee(employee_id)
);

CREATE POLICY "Onboarding items visible to self, manager, and HR"
ON public.onboarding_assignment_items FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_can_view_onboarding_employee(employee_id)
);

CREATE POLICY "Employees can view their onboarding reminders"
ON public.onboarding_reminders FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND (
        employee_id = public.auth_employee_id()
        OR public.auth_has_permission('onboarding.manage')
        OR public.auth_can_view_onboarding_employee(employee_id)
    )
);

CREATE POLICY "Employees can acknowledge their onboarding reminders"
ON public.onboarding_reminders FOR UPDATE TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND employee_id = public.auth_employee_id()
)
WITH CHECK (
    organization_id = public.auth_org_id()
    AND employee_id = public.auth_employee_id()
);

CREATE POLICY "Blocked employees have no onboarding template access"
ON public.onboarding_templates AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no onboarding template item access"
ON public.onboarding_template_items AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no onboarding assignment access"
ON public.onboarding_assignments AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no onboarding item access"
ON public.onboarding_assignment_items AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no onboarding reminder access"
ON public.onboarding_reminders AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- 6. State transitions -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.initiate_employee_onboarding(
    p_employee_id UUID,
    p_template_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_template public.onboarding_templates%ROWTYPE;
    v_employee public.employees%ROWTYPE;
    v_assignment UUID;
    v_items INTEGER;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('onboarding.manage') THEN
        RAISE EXCEPTION 'not allowed to initiate onboarding' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_employee
    FROM public.employees
    WHERE id = p_employee_id
      AND organization_id = v_org
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'employee not found' USING ERRCODE = '23514';
    END IF;

    IF v_employee.employment_status IN ('suspended', 'offboarded') THEN
        RAISE EXCEPTION 'employee is not eligible for onboarding' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_template
    FROM public.onboarding_templates
    WHERE id = p_template_id
      AND organization_id = v_org
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'template not found' USING ERRCODE = '23514';
    END IF;

    SELECT count(*) INTO v_items
    FROM public.onboarding_template_items
    WHERE template_id = v_template.id
      AND organization_id = v_org;

    IF v_items < 1 THEN
        RAISE EXCEPTION 'template has no items' USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.onboarding_assignments
        WHERE employee_id = v_employee.id
          AND status = 'in_progress'
    ) THEN
        RAISE EXCEPTION 'employee already has onboarding in progress' USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.onboarding_assignments (
        organization_id, employee_id, template_id, template_name, status
    ) VALUES (
        v_org, v_employee.id, v_template.id, v_template.name, 'in_progress'
    )
    RETURNING id INTO v_assignment;

    INSERT INTO public.onboarding_assignment_items (
        organization_id, assignment_id, employee_id, title, description,
        item_type, required, sort_order, status
    )
    SELECT
        v_org, v_assignment, v_employee.id, title, description,
        item_type, required, sort_order, 'pending'
    FROM public.onboarding_template_items
    WHERE template_id = v_template.id
      AND organization_id = v_org
    ORDER BY sort_order, created_at;

    IF v_employee.employment_status IN ('invited', 'active', 'onboarding')
       AND v_employee.employment_status <> 'invited' THEN
        PERFORM set_config('atlas.onboarding_transition', '1', true);
        UPDATE public.employees
        SET employment_status = 'onboarding'
        WHERE id = v_employee.id
          AND organization_id = v_org
          AND employment_status IN ('active', 'onboarding');
    END IF;

    RETURN v_assignment;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_onboarding_task(p_item_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item public.onboarding_assignment_items%ROWTYPE;
    v_assignment public.onboarding_assignments%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_item
    FROM public.onboarding_assignment_items
    WHERE id = p_item_id
      AND organization_id = public.auth_org_id()
    FOR UPDATE;

    IF NOT FOUND OR v_item.employee_id IS DISTINCT FROM public.auth_employee_id() THEN
        RAISE EXCEPTION 'onboarding item not found' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_assignment
    FROM public.onboarding_assignments
    WHERE id = v_item.assignment_id
    FOR UPDATE;

    IF v_assignment.status IS DISTINCT FROM 'in_progress' THEN
        RAISE EXCEPTION 'onboarding is not in progress' USING ERRCODE = '23514';
    END IF;

    IF v_item.item_type IS DISTINCT FROM 'task' OR v_item.status IS DISTINCT FROM 'pending' THEN
        RAISE EXCEPTION 'task cannot be completed' USING ERRCODE = '23514';
    END IF;

    UPDATE public.onboarding_assignment_items
    SET status = 'completed',
        completed_at = NOW()
    WHERE id = v_item.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_onboarding_document(
    p_item_id UUID,
    p_storage_path TEXT,
    p_file_name TEXT,
    p_file_size BIGINT,
    p_content_type TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item public.onboarding_assignment_items%ROWTYPE;
    v_assignment public.onboarding_assignments%ROWTYPE;
    v_expected_prefix TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_item
    FROM public.onboarding_assignment_items
    WHERE id = p_item_id
      AND organization_id = public.auth_org_id()
    FOR UPDATE;

    IF NOT FOUND OR v_item.employee_id IS DISTINCT FROM public.auth_employee_id() THEN
        RAISE EXCEPTION 'onboarding item not found' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_assignment
    FROM public.onboarding_assignments
    WHERE id = v_item.assignment_id
    FOR UPDATE;

    IF v_assignment.status IS DISTINCT FROM 'in_progress' THEN
        RAISE EXCEPTION 'onboarding is not in progress' USING ERRCODE = '23514';
    END IF;

    IF v_item.item_type IS DISTINCT FROM 'document'
       OR v_item.status NOT IN ('pending', 'revision_requested', 'submitted') THEN
        RAISE EXCEPTION 'document cannot be submitted' USING ERRCODE = '23514';
    END IF;

    v_expected_prefix := v_item.organization_id::text || '/' || v_item.employee_id::text || '/' || v_item.id::text || '/';
    IF p_storage_path IS NULL
       OR position(v_expected_prefix IN p_storage_path) <> 1
       OR p_file_name IS NULL
       OR length(btrim(p_file_name)) = 0
       OR p_file_size IS NULL
       OR p_file_size <= 0
       OR p_file_size > 10485760 THEN
        RAISE EXCEPTION 'document upload is invalid' USING ERRCODE = '23514';
    END IF;

    UPDATE public.onboarding_assignment_items
    SET status = 'submitted',
        storage_path = p_storage_path,
        file_name = btrim(p_file_name),
        file_size = p_file_size,
        content_type = p_content_type,
        uploaded_at = NOW(),
        review_note = NULL,
        reviewed_by = NULL,
        reviewed_at = NULL,
        completed_at = NULL
    WHERE id = v_item.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_onboarding_item(
    p_item_id UUID,
    p_decision TEXT,
    p_note TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item public.onboarding_assignment_items%ROWTYPE;
    v_assignment public.onboarding_assignments%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('onboarding.manage') THEN
        RAISE EXCEPTION 'not allowed to review onboarding' USING ERRCODE = '42501';
    END IF;

    IF p_decision NOT IN ('approved', 'revision_requested') THEN
        RAISE EXCEPTION 'review decision is invalid' USING ERRCODE = '23514';
    END IF;

    IF p_decision = 'revision_requested' AND (p_note IS NULL OR length(btrim(p_note)) = 0) THEN
        RAISE EXCEPTION 'a revision note is required' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_item
    FROM public.onboarding_assignment_items
    WHERE id = p_item_id
      AND organization_id = public.auth_org_id()
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'onboarding item not found' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_assignment
    FROM public.onboarding_assignments
    WHERE id = v_item.assignment_id
    FOR UPDATE;

    IF v_assignment.status IS DISTINCT FROM 'in_progress' THEN
        RAISE EXCEPTION 'onboarding is not in progress' USING ERRCODE = '23514';
    END IF;

    IF v_item.item_type = 'document' AND v_item.status = 'submitted' THEN
        UPDATE public.onboarding_assignment_items
        SET status = p_decision,
            review_note = NULLIF(btrim(COALESCE(p_note, '')), ''),
            reviewed_by = auth.uid(),
            reviewed_at = NOW(),
            completed_at = CASE WHEN p_decision = 'approved' THEN NOW() ELSE NULL END
        WHERE id = v_item.id;
        RETURN;
    END IF;

    IF v_item.item_type = 'task' AND v_item.status = 'completed' AND p_decision = 'revision_requested' THEN
        UPDATE public.onboarding_assignment_items
        SET status = 'pending',
            review_note = btrim(p_note),
            reviewed_by = auth.uid(),
            reviewed_at = NOW(),
            completed_at = NULL
        WHERE id = v_item.id;
        RETURN;
    END IF;

    IF v_item.item_type = 'task' AND v_item.status = 'completed' AND p_decision = 'approved' THEN
        UPDATE public.onboarding_assignment_items
        SET review_note = NULLIF(btrim(COALESCE(p_note, '')), ''),
            reviewed_by = auth.uid(),
            reviewed_at = NOW()
        WHERE id = v_item.id;
        RETURN;
    END IF;

    RAISE EXCEPTION 'item is not ready for review' USING ERRCODE = '23514';
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_employee_onboarding(p_assignment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_assignment public.onboarding_assignments%ROWTYPE;
    v_employee public.employees%ROWTYPE;
    v_open INTEGER;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('onboarding.manage') THEN
        RAISE EXCEPTION 'not allowed to complete onboarding' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_assignment
    FROM public.onboarding_assignments
    WHERE id = p_assignment_id
      AND organization_id = public.auth_org_id()
    FOR UPDATE;

    IF NOT FOUND OR v_assignment.status IS DISTINCT FROM 'in_progress' THEN
        RAISE EXCEPTION 'onboarding is not in progress' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_employee
    FROM public.employees
    WHERE id = v_assignment.employee_id
      AND organization_id = v_assignment.organization_id
    FOR UPDATE;

    IF v_employee.employment_status IS DISTINCT FROM 'onboarding' THEN
        RAISE EXCEPTION 'employee is not in onboarding' USING ERRCODE = '23514';
    END IF;

    SELECT count(*) INTO v_open
    FROM public.onboarding_assignment_items
    WHERE assignment_id = v_assignment.id
      AND required
      AND NOT (
          (item_type = 'task' AND status = 'completed')
          OR (item_type = 'document' AND status = 'approved')
      );

    IF v_open > 0 THEN
        RAISE EXCEPTION 'required onboarding items are still open' USING ERRCODE = '23514';
    END IF;

    UPDATE public.onboarding_assignments
    SET status = 'completed',
        completed_at = NOW(),
        completed_by = auth.uid(),
        progress_percent = 100
    WHERE id = v_assignment.id;

    PERFORM set_config('atlas.onboarding_transition', '1', true);

    UPDATE public.employees
    SET employment_status = 'active'
    WHERE id = v_employee.id
      AND organization_id = v_employee.organization_id
      AND employment_status = 'onboarding';
END;
$$;

CREATE OR REPLACE FUNCTION public.record_due_onboarding_reminders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_count INTEGER := 0;
    v_row RECORD;
    v_outstanding INTEGER;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
    END IF;

    FOR v_row IN
        SELECT a.*
        FROM public.onboarding_assignments a
        WHERE a.organization_id = public.auth_org_id()
          AND a.status = 'in_progress'
          AND (
              a.employee_id = public.auth_employee_id()
              OR public.auth_has_permission('onboarding.manage')
          )
          AND (
              a.last_reminded_at IS NULL
              OR a.last_reminded_at < NOW() - INTERVAL '3 days'
          )
    LOOP
        SELECT count(*) INTO v_outstanding
        FROM public.onboarding_assignment_items i
        WHERE i.assignment_id = v_row.id
          AND NOT (
              (i.item_type = 'task' AND i.status = 'completed')
              OR (i.item_type = 'document' AND i.status = 'approved')
          );

        IF v_outstanding > 0 THEN
            INSERT INTO public.onboarding_reminders (
                organization_id, assignment_id, employee_id, outstanding_count
            ) VALUES (
                v_row.organization_id, v_row.id, v_row.employee_id, v_outstanding
            );

            UPDATE public.onboarding_assignments
            SET last_reminded_at = NOW()
            WHERE id = v_row.id;

            v_count := v_count + 1;
        END IF;
    END LOOP;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.initiate_employee_onboarding(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_onboarding_task(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_onboarding_document(UUID, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_onboarding_item(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_employee_onboarding(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_due_onboarding_reminders() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.initiate_employee_onboarding(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_onboarding_task(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_onboarding_document(UUID, TEXT, TEXT, BIGINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_onboarding_item(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_employee_onboarding(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_due_onboarding_reminders() TO authenticated;

-- 7. Private document bucket -------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'onboarding-documents',
    'onboarding-documents',
    false,
    10485760,
    ARRAY[
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Onboarding documents are readable by the employee, manager, and HR"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'onboarding-documents'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND public.auth_can_view_onboarding_employee(((storage.foldername(name))[2])::uuid)
);

CREATE POLICY "Employees can upload their own onboarding documents"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'onboarding-documents'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND (storage.foldername(name))[2] = public.auth_employee_id()::text
);

CREATE POLICY "Employees can replace their own onboarding documents"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'onboarding-documents'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND (storage.foldername(name))[2] = public.auth_employee_id()::text
)
WITH CHECK (
    bucket_id = 'onboarding-documents'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND (storage.foldername(name))[2] = public.auth_employee_id()::text
);

CREATE POLICY "Employees can remove their own onboarding documents"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'onboarding-documents'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND (storage.foldername(name))[2] = public.auth_employee_id()::text
);
