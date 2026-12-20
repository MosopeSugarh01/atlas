-- Atlas Phase 5: HR service requests, queue assignment, and status tracking.
--
-- Employees and managers submit tickets. HR works a shared queue, assigns
-- tickets to HR team members, and moves status through pending, in review,
-- processing, and completed or rejected. Attachments live in the private
-- hr-request-attachments bucket. Email and the notification center stay in Phase 8.

-- 1. Tables ------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.hr_request_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_hr_request_categories_org_row UNIQUE (organization_id, id),
    CONSTRAINT uq_hr_request_categories_org_name UNIQUE (organization_id, name)
);

CREATE TABLE IF NOT EXISTS public.hr_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    requester_id UUID NOT NULL,
    category_id UUID NOT NULL,
    subject TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'processing', 'completed', 'rejected')),
    assigned_hr_id UUID,
    resolution_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_hr_requests_org_row UNIQUE (organization_id, id),
    CONSTRAINT fk_hr_requests_requester
        FOREIGN KEY (organization_id, requester_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_hr_requests_category
        FOREIGN KEY (organization_id, category_id)
        REFERENCES public.hr_request_categories (organization_id, id),
    CONSTRAINT fk_hr_requests_assignee
        FOREIGN KEY (organization_id, assigned_hr_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE SET NULL (assigned_hr_id)
);

CREATE TABLE IF NOT EXISTS public.hr_request_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    request_id UUID NOT NULL,
    requester_id UUID NOT NULL,
    storage_path TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size > 0),
    content_type TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_hr_request_attachments_org_row UNIQUE (organization_id, id),
    CONSTRAINT uq_hr_request_attachments_path UNIQUE (storage_path),
    CONSTRAINT fk_hr_request_attachments_request
        FOREIGN KEY (organization_id, request_id)
        REFERENCES public.hr_requests (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_hr_request_attachments_requester
        FOREIGN KEY (organization_id, requester_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.hr_request_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    request_id UUID NOT NULL,
    actor_employee_id UUID,
    action TEXT NOT NULL CHECK (action IN ('submitted', 'assigned', 'status_changed', 'attachment_added')),
    from_status TEXT,
    to_status TEXT,
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_hr_request_events_request
        FOREIGN KEY (organization_id, request_id)
        REFERENCES public.hr_requests (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_hr_request_events_actor
        FOREIGN KEY (organization_id, actor_employee_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE SET NULL (actor_employee_id)
);

CREATE INDEX IF NOT EXISTS idx_hr_request_categories_org ON public.hr_request_categories (organization_id);
CREATE INDEX IF NOT EXISTS idx_hr_requests_org_status ON public.hr_requests (organization_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hr_requests_requester ON public.hr_requests (requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hr_request_attachments_request ON public.hr_request_attachments (request_id);
CREATE INDEX IF NOT EXISTS idx_hr_request_events_request ON public.hr_request_events (request_id, created_at);

CREATE TRIGGER update_hr_request_categories_updated_at
BEFORE UPDATE ON public.hr_request_categories
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_hr_requests_updated_at
BEFORE UPDATE ON public.hr_requests
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. Helpers -----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auth_can_view_hr_request(p_request_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.hr_requests r
        WHERE r.id = p_request_id
          AND r.organization_id = public.auth_org_id()
          AND (
              r.requester_id = public.auth_employee_id()
              OR public.auth_has_permission('requests.manage')
          )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.auth_can_view_hr_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_can_view_hr_request(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.hr_request_status_allowed(p_from TEXT, p_to TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE
        WHEN p_from = 'pending' AND p_to IN ('in_review', 'rejected') THEN TRUE
        WHEN p_from = 'in_review' AND p_to IN ('processing', 'rejected') THEN TRUE
        WHEN p_from = 'processing' AND p_to IN ('completed', 'rejected') THEN TRUE
        ELSE FALSE
    END;
$$;

CREATE OR REPLACE FUNCTION public.record_hr_request_event(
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
    INSERT INTO public.hr_request_events (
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

CREATE OR REPLACE FUNCTION public.ensure_hr_request_categories()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_name TEXT;
    v_count INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.auth_has_permission('requests.view') THEN
        RAISE EXCEPTION 'not allowed to open HR request categories' USING ERRCODE = '42501';
    END IF;

    FOREACH v_name IN ARRAY ARRAY[
        'Employment Letter',
        'Info Update',
        'Benefits Inquiry',
        'General Inquiry',
        'Document Request'
    ]
    LOOP
        INSERT INTO public.hr_request_categories (organization_id, name)
        VALUES (v_org, v_name)
        ON CONFLICT (organization_id, name) DO NOTHING;
        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

-- 3. RLS ---------------------------------------------------------------------------

ALTER TABLE public.hr_request_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_request_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_request_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "HR request viewers can read categories"
ON public.hr_request_categories FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('requests.view')
);

CREATE POLICY "HR request managers can insert categories"
ON public.hr_request_categories FOR INSERT TO authenticated
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('requests.manage')
);

CREATE POLICY "HR request managers can update categories"
ON public.hr_request_categories FOR UPDATE TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('requests.manage')
)
WITH CHECK (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('requests.manage')
);

CREATE POLICY "HR requests visible to the requester and HR"
ON public.hr_requests FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND (
        requester_id = public.auth_employee_id()
        OR public.auth_has_permission('requests.manage')
    )
);

CREATE POLICY "HR request attachments visible to the requester and HR"
ON public.hr_request_attachments FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_can_view_hr_request(request_id)
);

CREATE POLICY "HR request history visible to the requester and HR"
ON public.hr_request_events FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_can_view_hr_request(request_id)
);

CREATE POLICY "Blocked employees have no HR request category access"
ON public.hr_request_categories AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no HR request access"
ON public.hr_requests AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no HR request attachment access"
ON public.hr_request_attachments AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no HR request history access"
ON public.hr_request_events AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- 4. State transitions -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.save_hr_request_category(
    p_category_id UUID,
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
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('requests.manage') THEN
        RAISE EXCEPTION 'not allowed to manage HR request categories' USING ERRCODE = '42501';
    END IF;

    IF p_name IS NULL OR btrim(p_name) = '' THEN
        RAISE EXCEPTION 'category name is required' USING ERRCODE = '23514';
    END IF;

    IF p_category_id IS NULL THEN
        INSERT INTO public.hr_request_categories (organization_id, name)
        VALUES (v_org, btrim(p_name))
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.hr_request_categories
        SET name = btrim(p_name)
        WHERE id = p_category_id
          AND organization_id = v_org
          AND status = 'active'
        RETURNING id INTO v_id;

        IF v_id IS NULL THEN
            RAISE EXCEPTION 'category not found' USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_hr_request_category(p_category_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('requests.manage') THEN
        RAISE EXCEPTION 'not allowed to manage HR request categories' USING ERRCODE = '42501';
    END IF;

    UPDATE public.hr_request_categories
    SET status = 'archived'
    WHERE id = p_category_id
      AND organization_id = v_org
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'category not found' USING ERRCODE = '23514';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_hr_request(
    p_category_id UUID,
    p_subject TEXT,
    p_description TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_employee public.employees%ROWTYPE;
    v_category public.hr_request_categories%ROWTYPE;
    v_request UUID;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('requests.create') THEN
        RAISE EXCEPTION 'not allowed to submit HR requests' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_employee
    FROM public.employees
    WHERE id = public.auth_employee_id()
      AND organization_id = v_org;

    IF NOT FOUND OR v_employee.employment_status NOT IN ('onboarding', 'active') THEN
        RAISE EXCEPTION 'employee is not eligible to submit HR requests' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_category
    FROM public.hr_request_categories
    WHERE id = p_category_id
      AND organization_id = v_org
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'category not found' USING ERRCODE = '23514';
    END IF;

    IF p_subject IS NULL OR btrim(p_subject) = '' OR p_description IS NULL OR btrim(p_description) = '' THEN
        RAISE EXCEPTION 'subject and description are required' USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.hr_requests (
        organization_id, requester_id, category_id, subject, description, status
    ) VALUES (
        v_org, v_employee.id, v_category.id, btrim(p_subject), btrim(p_description), 'pending'
    )
    RETURNING id INTO v_request;

    PERFORM public.record_hr_request_event(
        v_org, v_request, 'submitted', NULL, 'pending', p_subject
    );

    RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.add_hr_request_attachment(
    p_request_id UUID,
    p_storage_path TEXT,
    p_file_name TEXT,
    p_file_size BIGINT,
    p_content_type TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_request public.hr_requests%ROWTYPE;
    v_id UUID;
    v_expected_prefix TEXT;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('requests.create') THEN
        RAISE EXCEPTION 'not allowed to attach files to HR requests' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_request
    FROM public.hr_requests
    WHERE id = p_request_id
      AND organization_id = v_org
    FOR UPDATE;

    IF NOT FOUND OR v_request.requester_id IS DISTINCT FROM public.auth_employee_id() THEN
        RAISE EXCEPTION 'HR request not found' USING ERRCODE = '42501';
    END IF;

    IF v_request.status IN ('completed', 'rejected') THEN
        RAISE EXCEPTION 'closed HR requests cannot receive attachments' USING ERRCODE = '23514';
    END IF;

    v_expected_prefix := v_org::text || '/' || v_request.requester_id::text || '/' || v_request.id::text || '/';
    IF p_storage_path IS NULL OR position(v_expected_prefix in p_storage_path) <> 1 THEN
        RAISE EXCEPTION 'attachment path is invalid' USING ERRCODE = '23514';
    END IF;

    IF p_file_name IS NULL OR btrim(p_file_name) = '' OR p_file_size IS NULL OR p_file_size <= 0 OR p_file_size > 10485760 THEN
        RAISE EXCEPTION 'attachment file is invalid' USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.hr_request_attachments (
        organization_id, request_id, requester_id, storage_path, file_name, file_size, content_type
    ) VALUES (
        v_org, v_request.id, v_request.requester_id, p_storage_path, btrim(p_file_name), p_file_size, p_content_type
    )
    RETURNING id INTO v_id;

    PERFORM public.record_hr_request_event(
        v_org, v_request.id, 'attachment_added', v_request.status, v_request.status, p_file_name
    );

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_hr_request(
    p_request_id UUID,
    p_assignee_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_request public.hr_requests%ROWTYPE;
    v_assignee public.employees%ROWTYPE;
    v_role TEXT;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('requests.manage') THEN
        RAISE EXCEPTION 'not allowed to assign HR requests' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_request
    FROM public.hr_requests
    WHERE id = p_request_id
      AND organization_id = v_org
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'HR request not found' USING ERRCODE = '23514';
    END IF;

    IF v_request.status IN ('completed', 'rejected') THEN
        RAISE EXCEPTION 'closed HR requests cannot be assigned' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_assignee
    FROM public.employees
    WHERE id = p_assignee_id
      AND organization_id = v_org;

    IF NOT FOUND OR v_assignee.user_id IS NULL THEN
        RAISE EXCEPTION 'assignee not found' USING ERRCODE = '23514';
    END IF;

    SELECT role INTO v_role
    FROM public.profiles
    WHERE id = v_assignee.user_id
      AND organization_id = v_org
      AND status = 'active';

    IF v_role IS NULL OR v_role NOT IN ('hr_admin', 'organization_admin') THEN
        RAISE EXCEPTION 'tickets can be assigned only to HR team members' USING ERRCODE = '23514';
    END IF;

    UPDATE public.hr_requests
    SET assigned_hr_id = v_assignee.id
    WHERE id = v_request.id;

    PERFORM public.record_hr_request_event(
        v_org, v_request.id, 'assigned', v_request.status, v_request.status, v_assignee.first_name || ' ' || v_assignee.last_name
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_hr_request_status(
    p_request_id UUID,
    p_status TEXT,
    p_resolution_notes TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_request public.hr_requests%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('requests.manage') THEN
        RAISE EXCEPTION 'not allowed to update HR requests' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_request
    FROM public.hr_requests
    WHERE id = p_request_id
      AND organization_id = v_org
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'HR request not found' USING ERRCODE = '23514';
    END IF;

    IF NOT public.hr_request_status_allowed(v_request.status, p_status) THEN
        RAISE EXCEPTION 'HR request status change is not allowed' USING ERRCODE = '23514';
    END IF;

    IF p_status IN ('completed', 'rejected') AND (p_resolution_notes IS NULL OR btrim(p_resolution_notes) = '') THEN
        RAISE EXCEPTION 'resolution notes are required to close a request' USING ERRCODE = '23514';
    END IF;

    UPDATE public.hr_requests
    SET status = p_status,
        resolution_notes = CASE
            WHEN p_status IN ('completed', 'rejected') THEN btrim(p_resolution_notes)
            ELSE resolution_notes
        END
    WHERE id = v_request.id;

    PERFORM public.record_hr_request_event(
        v_org, v_request.id, 'status_changed', v_request.status, p_status, p_resolution_notes
    );
END;
$$;

REVOKE ALL ON FUNCTION public.hr_request_status_allowed(TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_hr_request_event(UUID, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ensure_hr_request_categories() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_hr_request_category(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archive_hr_request_category(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_hr_request(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_hr_request_attachment(UUID, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_hr_request(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_hr_request_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.ensure_hr_request_categories() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_hr_request_category(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_hr_request_category(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_hr_request(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_hr_request_attachment(UUID, TEXT, TEXT, BIGINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_hr_request(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_hr_request_status(UUID, TEXT, TEXT) TO authenticated;

-- 5. Private attachment bucket -----------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'hr-request-attachments',
    'hr-request-attachments',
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

CREATE POLICY "HR request attachments are readable by the requester and HR"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'hr-request-attachments'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND (
        (storage.foldername(name))[2] = public.auth_employee_id()::text
        OR public.auth_has_permission('requests.manage')
    )
);

CREATE POLICY "Employees can upload their own HR request attachments"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'hr-request-attachments'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND (storage.foldername(name))[2] = public.auth_employee_id()::text
);
