-- Atlas Phase 6: Knowledge store, document versions, and access policies.
--
-- HR uploads company policies and documents, publishes new versions, and
-- archives obsolete files. Employees can search and open only the current
-- authorized version. Vector indexing and the AI assistant stay in Phase 7.

-- 1. Tables ------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.knowledge_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    access_level TEXT NOT NULL CHECK (access_level IN ('organization', 'department', 'role', 'hr')),
    department_id UUID,
    allowed_roles TEXT[] NOT NULL DEFAULT '{}',
    owner_employee_id UUID,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    current_version INTEGER NOT NULL DEFAULT 0 CHECK (current_version >= 0),
    current_version_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_knowledge_documents_org_row UNIQUE (organization_id, id),
    CONSTRAINT fk_knowledge_documents_department
        FOREIGN KEY (organization_id, department_id)
        REFERENCES public.departments (organization_id, id)
        ON DELETE SET NULL (department_id),
    CONSTRAINT fk_knowledge_documents_owner
        FOREIGN KEY (organization_id, owner_employee_id)
        REFERENCES public.employees (organization_id, id)
        ON DELETE SET NULL (owner_employee_id),
    CONSTRAINT knowledge_documents_access_shape CHECK (
        (access_level = 'department' AND department_id IS NOT NULL)
        OR (access_level = 'role' AND cardinality(allowed_roles) > 0)
        OR (access_level IN ('organization', 'hr'))
    )
);

CREATE TABLE IF NOT EXISTS public.knowledge_document_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    document_id UUID NOT NULL,
    version_number INTEGER NOT NULL CHECK (version_number > 0),
    storage_path TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size > 0),
    content_type TEXT NOT NULL,
    uploaded_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_knowledge_document_versions_org_row UNIQUE (organization_id, id),
    CONSTRAINT uq_knowledge_document_versions_number UNIQUE (document_id, version_number),
    CONSTRAINT uq_knowledge_document_versions_path UNIQUE (storage_path),
    CONSTRAINT fk_knowledge_document_versions_document
        FOREIGN KEY (organization_id, document_id)
        REFERENCES public.knowledge_documents (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_knowledge_document_versions_uploader
        FOREIGN KEY (organization_id, uploaded_by)
        REFERENCES public.employees (organization_id, id)
        ON DELETE SET NULL (uploaded_by)
);

ALTER TABLE public.knowledge_documents
    DROP CONSTRAINT IF EXISTS fk_knowledge_documents_current_version;
ALTER TABLE public.knowledge_documents
    ADD CONSTRAINT fk_knowledge_documents_current_version
        FOREIGN KEY (organization_id, current_version_id)
        REFERENCES public.knowledge_document_versions (organization_id, id)
        ON DELETE SET NULL (current_version_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_documents_org_status
    ON public.knowledge_documents (organization_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_document_versions_document
    ON public.knowledge_document_versions (document_id, version_number DESC);

CREATE TRIGGER update_knowledge_documents_updated_at
BEFORE UPDATE ON public.knowledge_documents
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. Access helper -----------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auth_can_view_knowledge_document(p_document_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_doc public.knowledge_documents%ROWTYPE;
    v_role TEXT;
    v_department UUID;
BEGIN
    SELECT * INTO v_doc
    FROM public.knowledge_documents
    WHERE id = p_document_id
      AND organization_id = public.auth_org_id();

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF public.auth_has_permission('documents.manage') THEN
        RETURN TRUE;
    END IF;

    IF NOT public.auth_has_permission('documents.view') OR v_doc.status <> 'active' THEN
        RETURN FALSE;
    END IF;

    SELECT role INTO v_role
    FROM public.profiles
    WHERE id = auth.uid();

    SELECT department_id INTO v_department
    FROM public.employees
    WHERE id = public.auth_employee_id();

    RETURN CASE v_doc.access_level
        WHEN 'organization' THEN TRUE
        WHEN 'hr' THEN v_role IN ('hr_admin', 'organization_admin')
        WHEN 'department' THEN v_doc.department_id IS NOT NULL AND v_doc.department_id = v_department
        WHEN 'role' THEN v_role = ANY (v_doc.allowed_roles)
        ELSE FALSE
    END;
END;
$$;

REVOKE ALL ON FUNCTION public.auth_can_view_knowledge_document(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_can_view_knowledge_document(UUID) TO authenticated;

-- 3. RLS ---------------------------------------------------------------------------

ALTER TABLE public.knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_document_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Knowledge documents visible to authorized viewers"
ON public.knowledge_documents FOR SELECT TO authenticated
USING (public.auth_can_view_knowledge_document(id));

CREATE POLICY "Knowledge document versions visible to authorized viewers"
ON public.knowledge_document_versions FOR SELECT TO authenticated
USING (public.auth_can_view_knowledge_document(document_id));

CREATE POLICY "Blocked employees have no knowledge document access"
ON public.knowledge_documents AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no knowledge document version access"
ON public.knowledge_document_versions AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- 4. Mutations ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_knowledge_document(
    p_title TEXT,
    p_category TEXT,
    p_access_level TEXT,
    p_department_id UUID,
    p_allowed_roles TEXT[]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_id UUID;
    v_roles TEXT[] := COALESCE(p_allowed_roles, '{}');
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('documents.create') THEN
        RAISE EXCEPTION 'not allowed to upload knowledge documents' USING ERRCODE = '42501';
    END IF;

    IF p_title IS NULL OR btrim(p_title) = '' OR p_category IS NULL OR btrim(p_category) = '' THEN
        RAISE EXCEPTION 'title and category are required' USING ERRCODE = '23514';
    END IF;

    IF p_access_level NOT IN ('organization', 'department', 'role', 'hr') THEN
        RAISE EXCEPTION 'access level is invalid' USING ERRCODE = '23514';
    END IF;

    IF p_access_level = 'department' THEN
        IF p_department_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.departments
            WHERE id = p_department_id AND organization_id = v_org AND status = 'active'
        ) THEN
            RAISE EXCEPTION 'department is required for department access' USING ERRCODE = '23514';
        END IF;
    END IF;

    IF p_access_level = 'role' THEN
        IF cardinality(v_roles) = 0 OR EXISTS (
            SELECT 1 FROM unnest(v_roles) AS role_name
            WHERE role_name NOT IN ('organization_admin', 'hr_admin', 'manager', 'employee')
        ) THEN
            RAISE EXCEPTION 'choose at least one valid role' USING ERRCODE = '23514';
        END IF;
    ELSE
        v_roles := '{}';
    END IF;

    INSERT INTO public.knowledge_documents (
        organization_id, title, category, access_level, department_id, allowed_roles, owner_employee_id
    ) VALUES (
        v_org,
        btrim(p_title),
        btrim(p_category),
        p_access_level,
        CASE WHEN p_access_level = 'department' THEN p_department_id ELSE NULL END,
        v_roles,
        public.auth_employee_id()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.add_knowledge_document_version(
    p_document_id UUID,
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
    v_doc public.knowledge_documents%ROWTYPE;
    v_version INTEGER;
    v_id UUID;
    v_expected_prefix TEXT;
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('documents.create') THEN
        RAISE EXCEPTION 'not allowed to upload knowledge documents' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_doc
    FROM public.knowledge_documents
    WHERE id = p_document_id
      AND organization_id = v_org
    FOR UPDATE;

    IF NOT FOUND OR v_doc.status <> 'active' THEN
        RAISE EXCEPTION 'knowledge document not found' USING ERRCODE = '23514';
    END IF;

    v_version := v_doc.current_version + 1;
    v_expected_prefix := v_org::text || '/' || v_doc.id::text || '/' || v_version::text || '/';
    IF p_storage_path IS NULL OR position(v_expected_prefix in p_storage_path) <> 1 THEN
        RAISE EXCEPTION 'document path is invalid' USING ERRCODE = '23514';
    END IF;

    IF p_file_name IS NULL OR btrim(p_file_name) = '' OR p_file_size IS NULL OR p_file_size <= 0 OR p_file_size > 10485760 THEN
        RAISE EXCEPTION 'document file is invalid' USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.knowledge_document_versions (
        organization_id, document_id, version_number, storage_path, file_name, file_size, content_type, uploaded_by
    ) VALUES (
        v_org, v_doc.id, v_version, p_storage_path, btrim(p_file_name), p_file_size, p_content_type, public.auth_employee_id()
    )
    RETURNING id INTO v_id;

    UPDATE public.knowledge_documents
    SET current_version = v_version,
        current_version_id = v_id
    WHERE id = v_doc.id;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_knowledge_document_access(
    p_document_id UUID,
    p_title TEXT,
    p_category TEXT,
    p_access_level TEXT,
    p_department_id UUID,
    p_allowed_roles TEXT[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_roles TEXT[] := COALESCE(p_allowed_roles, '{}');
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('documents.manage') THEN
        RAISE EXCEPTION 'not allowed to manage knowledge documents' USING ERRCODE = '42501';
    END IF;

    IF p_title IS NULL OR btrim(p_title) = '' OR p_category IS NULL OR btrim(p_category) = '' THEN
        RAISE EXCEPTION 'title and category are required' USING ERRCODE = '23514';
    END IF;

    IF p_access_level NOT IN ('organization', 'department', 'role', 'hr') THEN
        RAISE EXCEPTION 'access level is invalid' USING ERRCODE = '23514';
    END IF;

    IF p_access_level = 'department' THEN
        IF p_department_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.departments
            WHERE id = p_department_id AND organization_id = v_org AND status = 'active'
        ) THEN
            RAISE EXCEPTION 'department is required for department access' USING ERRCODE = '23514';
        END IF;
    END IF;

    IF p_access_level = 'role' THEN
        IF cardinality(v_roles) = 0 OR EXISTS (
            SELECT 1 FROM unnest(v_roles) AS role_name
            WHERE role_name NOT IN ('organization_admin', 'hr_admin', 'manager', 'employee')
        ) THEN
            RAISE EXCEPTION 'choose at least one valid role' USING ERRCODE = '23514';
        END IF;
    ELSE
        v_roles := '{}';
    END IF;

    UPDATE public.knowledge_documents
    SET title = btrim(p_title),
        category = btrim(p_category),
        access_level = p_access_level,
        department_id = CASE WHEN p_access_level = 'department' THEN p_department_id ELSE NULL END,
        allowed_roles = v_roles
    WHERE id = p_document_id
      AND organization_id = v_org
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'knowledge document not found' USING ERRCODE = '23514';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_knowledge_document(p_document_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
BEGIN
    IF auth.uid() IS NULL OR NOT public.auth_has_permission('documents.manage') THEN
        RAISE EXCEPTION 'not allowed to manage knowledge documents' USING ERRCODE = '42501';
    END IF;

    UPDATE public.knowledge_documents
    SET status = 'archived'
    WHERE id = p_document_id
      AND organization_id = v_org
      AND status = 'active';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'knowledge document not found' USING ERRCODE = '23514';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_knowledge_document(TEXT, TEXT, TEXT, UUID, TEXT[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_knowledge_document_version(UUID, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_knowledge_document_access(UUID, TEXT, TEXT, TEXT, UUID, TEXT[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archive_knowledge_document(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_knowledge_document(TEXT, TEXT, TEXT, UUID, TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_knowledge_document_version(UUID, TEXT, TEXT, BIGINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_knowledge_document_access(UUID, TEXT, TEXT, TEXT, UUID, TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_knowledge_document(UUID) TO authenticated;

-- 5. Private knowledge bucket ------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'knowledge-documents',
    'knowledge-documents',
    false,
    10485760,
    ARRAY[
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'text/plain',
        'text/markdown'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Knowledge documents are readable by authorized viewers"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'knowledge-documents'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND public.auth_can_view_knowledge_document(((storage.foldername(name))[2])::uuid)
    AND (
        public.auth_has_permission('documents.manage')
        OR (storage.foldername(name))[3] = (
            SELECT current_version::text
            FROM public.knowledge_documents
            WHERE id = ((storage.foldername(name))[2])::uuid
        )
    )
);

CREATE POLICY "HR can upload knowledge documents"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'knowledge-documents'
    AND (storage.foldername(name))[1] = public.auth_org_id()::text
    AND public.auth_has_permission('documents.create')
);
