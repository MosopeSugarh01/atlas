-- Atlas Phase 7: Permission-aware AI assistant.
--
-- Current knowledge versions are chunked and embedded. Retrieval is tenant-
-- scoped and permission-aware. Chat sessions, pending confirmations, and
-- interaction logs stay bound to the signed-in user.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Knowledge chunks --------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    document_id UUID NOT NULL,
    version_id UUID NOT NULL,
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
    content_text TEXT NOT NULL,
    embedding vector(1536),
    permission_scope JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_knowledge_chunks_org_row UNIQUE (organization_id, id),
    CONSTRAINT uq_knowledge_chunks_version_index UNIQUE (version_id, chunk_index),
    CONSTRAINT fk_knowledge_chunks_document
        FOREIGN KEY (organization_id, document_id)
        REFERENCES public.knowledge_documents (organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT fk_knowledge_chunks_version
        FOREIGN KEY (organization_id, version_id)
        REFERENCES public.knowledge_document_versions (organization_id, id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_document
    ON public.knowledge_chunks (document_id, version_id);

ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Knowledge chunks visible to authorized viewers"
ON public.knowledge_chunks FOR SELECT TO authenticated
USING (public.auth_can_view_knowledge_document(document_id));

CREATE POLICY "Blocked employees have no knowledge chunk access"
ON public.knowledge_chunks AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

REVOKE INSERT, UPDATE, DELETE ON public.knowledge_chunks FROM PUBLIC, anon, authenticated;

-- 2. Chat, pending actions, and logs ----------------------------------------------

CREATE TABLE IF NOT EXISTS public.ai_chat_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Ask Atlas',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ai_chat_sessions_org_row UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS public.ai_chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    session_id UUID NOT NULL,
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ai_chat_messages_org_row UNIQUE (organization_id, id),
    CONSTRAINT fk_ai_chat_messages_session
        FOREIGN KEY (organization_id, session_id)
        REFERENCES public.ai_chat_sessions (organization_id, id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.ai_pending_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    session_id UUID NOT NULL,
    action_type TEXT NOT NULL CHECK (action_type IN ('leave_request', 'announcement_publish')),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    CONSTRAINT uq_ai_pending_actions_org_row UNIQUE (organization_id, id),
    CONSTRAINT fk_ai_pending_actions_session
        FOREIGN KEY (organization_id, session_id)
        REFERENCES public.ai_chat_sessions (organization_id, id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.ai_interaction_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    session_id UUID,
    intent TEXT NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_ai_interaction_logs_org_row UNIQUE (organization_id, id)
);

CREATE INDEX IF NOT EXISTS idx_ai_chat_sessions_profile
    ON public.ai_chat_sessions (profile_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_session
    ON public.ai_chat_messages (session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_pending_actions_session
    ON public.ai_pending_actions (session_id, status);
CREATE INDEX IF NOT EXISTS idx_ai_interaction_logs_org
    ON public.ai_interaction_logs (organization_id, created_at DESC);

ALTER TABLE public.ai_chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_pending_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_interaction_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read their own AI sessions"
ON public.ai_chat_sessions FOR SELECT TO authenticated
USING (organization_id = public.auth_org_id() AND profile_id = auth.uid());

CREATE POLICY "Users can read their own AI messages"
ON public.ai_chat_messages FOR SELECT TO authenticated
USING (organization_id = public.auth_org_id() AND profile_id = auth.uid());

CREATE POLICY "Users can read their own pending AI actions"
ON public.ai_pending_actions FOR SELECT TO authenticated
USING (organization_id = public.auth_org_id() AND profile_id = auth.uid());

CREATE POLICY "Organization admins can read AI interaction logs"
ON public.ai_interaction_logs FOR SELECT TO authenticated
USING (
    organization_id = public.auth_org_id()
    AND public.auth_has_permission('organization.manage')
);

CREATE POLICY "Blocked employees have no AI session access"
ON public.ai_chat_sessions AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no AI message access"
ON public.ai_chat_messages AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no AI action access"
ON public.ai_pending_actions AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no AI log access"
ON public.ai_interaction_logs AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

REVOKE INSERT, UPDATE, DELETE ON public.ai_chat_sessions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ai_chat_messages FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ai_pending_actions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ai_interaction_logs FROM PUBLIC, anon, authenticated;

-- 3. Indexing and retrieval --------------------------------------------------------

CREATE OR REPLACE FUNCTION public.replace_knowledge_chunks(
    p_document_id UUID,
    p_chunks JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_doc public.knowledge_documents%ROWTYPE;
    v_chunk JSONB;
    v_count INTEGER := 0;
    v_embedding vector(1536);
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.auth_has_permission('documents.create') THEN
        RAISE EXCEPTION 'not allowed to index knowledge documents' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_doc
    FROM public.knowledge_documents
    WHERE id = p_document_id
      AND organization_id = v_org;

    IF NOT FOUND OR v_doc.current_version_id IS NULL THEN
        RAISE EXCEPTION 'document not found' USING ERRCODE = 'P0002';
    END IF;

    DELETE FROM public.knowledge_chunks
    WHERE document_id = p_document_id
      AND organization_id = v_org;

    IF v_doc.status <> 'active' THEN
        RETURN 0;
    END IF;

    FOR v_chunk IN SELECT value FROM jsonb_array_elements(COALESCE(p_chunks, '[]'::jsonb))
    LOOP
        v_embedding := NULL;
        IF v_chunk ? 'embedding' AND jsonb_typeof(v_chunk->'embedding') = 'array' THEN
            v_embedding := (v_chunk->'embedding')::text::vector(1536);
        END IF;

        INSERT INTO public.knowledge_chunks (
            organization_id, document_id, version_id, chunk_index, content_text, embedding, permission_scope
        ) VALUES (
            v_org,
            v_doc.id,
            v_doc.current_version_id,
            COALESCE((v_chunk->>'chunk_index')::integer, v_count),
            btrim(COALESCE(v_chunk->>'content_text', '')),
            v_embedding,
            jsonb_build_object(
                'access_level', v_doc.access_level,
                'department_id', v_doc.department_id,
                'allowed_roles', to_jsonb(v_doc.allowed_roles)
            )
        );
        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.match_knowledge_chunks(
    p_query TEXT,
    p_embedding vector(1536) DEFAULT NULL,
    p_match_count INTEGER DEFAULT 6
)
RETURNS TABLE (
    chunk_id UUID,
    document_id UUID,
    title TEXT,
    content_text TEXT,
    score DOUBLE PRECISION
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_match_count, 6), 12));
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.auth_has_permission('documents.view') THEN
        RAISE EXCEPTION 'not allowed to search knowledge' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        c.id,
        c.document_id,
        d.title,
        c.content_text,
        CASE
            WHEN p_embedding IS NOT NULL AND c.embedding IS NOT NULL THEN 1 - (c.embedding <=> p_embedding)
            ELSE (
                SELECT count(*)::double precision
                FROM unnest(regexp_split_to_array(lower(COALESCE(p_query, '')), '[^a-z0-9]+')) AS word
                WHERE length(word) > 3
                  AND (c.content_text ILIKE '%' || word || '%' OR d.title ILIKE '%' || word || '%')
            )
        END AS score
    FROM public.knowledge_chunks c
    JOIN public.knowledge_documents d
      ON d.id = c.document_id
     AND d.organization_id = c.organization_id
    WHERE c.organization_id = v_org
      AND d.status = 'active'
      AND d.current_version_id = c.version_id
      AND public.auth_can_view_knowledge_document(d.id)
      AND (
          (p_embedding IS NOT NULL AND c.embedding IS NOT NULL)
          OR EXISTS (
              SELECT 1
              FROM unnest(regexp_split_to_array(lower(COALESCE(p_query, '')), '[^a-z0-9]+')) AS word
              WHERE length(word) > 3
                AND (c.content_text ILIKE '%' || word || '%' OR d.title ILIKE '%' || word || '%')
          )
      )
    ORDER BY score DESC, c.chunk_index ASC
    LIMIT v_limit;
END;
$$;

-- 4. Chat writes -------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ensure_ai_chat_session(p_session_id UUID DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_id UUID;
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL THEN
        RAISE EXCEPTION 'not allowed to start an AI session' USING ERRCODE = '42501';
    END IF;

    IF p_session_id IS NOT NULL THEN
        SELECT id INTO v_id
        FROM public.ai_chat_sessions
        WHERE id = p_session_id
          AND organization_id = v_org
          AND profile_id = auth.uid();
        IF v_id IS NOT NULL THEN
            RETURN v_id;
        END IF;
    END IF;

    INSERT INTO public.ai_chat_sessions (organization_id, profile_id)
    VALUES (v_org, auth.uid())
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.append_ai_chat_message(
    p_session_id UUID,
    p_role TEXT,
    p_content TEXT,
    p_citations JSONB DEFAULT '[]'::jsonb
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
    IF auth.uid() IS NULL OR v_org IS NULL THEN
        RAISE EXCEPTION 'not allowed to write AI messages' USING ERRCODE = '42501';
    END IF;

    IF p_role NOT IN ('user', 'assistant') OR btrim(COALESCE(p_content, '')) = '' THEN
        RAISE EXCEPTION 'message content is required' USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.ai_chat_sessions
        WHERE id = p_session_id
          AND organization_id = v_org
          AND profile_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'session not found' USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.ai_chat_messages (
        organization_id, session_id, profile_id, role, content, citations
    ) VALUES (
        v_org, p_session_id, auth.uid(), p_role, btrim(p_content), COALESCE(p_citations, '[]'::jsonb)
    )
    RETURNING id INTO v_id;

    UPDATE public.ai_chat_sessions
    SET updated_at = NOW()
    WHERE id = p_session_id;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_ai_pending_action(
    p_session_id UUID,
    p_action_type TEXT,
    p_payload JSONB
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
    IF auth.uid() IS NULL OR v_org IS NULL THEN
        RAISE EXCEPTION 'not allowed to prepare an AI action' USING ERRCODE = '42501';
    END IF;

    IF p_action_type = 'leave_request' AND NOT public.auth_has_permission('leave.create') THEN
        RAISE EXCEPTION 'not allowed to prepare a leave request' USING ERRCODE = '42501';
    END IF;

    IF p_action_type = 'announcement_publish' AND NOT public.auth_has_permission('announcements.create') THEN
        RAISE EXCEPTION 'not allowed to prepare an announcement' USING ERRCODE = '42501';
    END IF;

    IF p_action_type NOT IN ('leave_request', 'announcement_publish') THEN
        RAISE EXCEPTION 'unsupported AI action' USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.ai_chat_sessions
        WHERE id = p_session_id
          AND organization_id = v_org
          AND profile_id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'session not found' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.ai_pending_actions
    SET status = 'cancelled', resolved_at = NOW()
    WHERE session_id = p_session_id
      AND profile_id = auth.uid()
      AND status = 'pending';

    INSERT INTO public.ai_pending_actions (
        organization_id, profile_id, session_id, action_type, payload
    ) VALUES (
        v_org, auth.uid(), p_session_id, p_action_type, COALESCE(p_payload, '{}'::jsonb)
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_ai_pending_action(
    p_action_id UUID,
    p_decision TEXT
)
RETURNS public.ai_pending_actions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_action public.ai_pending_actions%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL THEN
        RAISE EXCEPTION 'not allowed to resolve an AI action' USING ERRCODE = '42501';
    END IF;

    IF p_decision NOT IN ('confirmed', 'cancelled') THEN
        RAISE EXCEPTION 'choose confirm or cancel' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_action
    FROM public.ai_pending_actions
    WHERE id = p_action_id
      AND organization_id = v_org
      AND profile_id = auth.uid()
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'pending action not found' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.ai_pending_actions
    SET status = p_decision, resolved_at = NOW()
    WHERE id = v_action.id
    RETURNING * INTO v_action;

    RETURN v_action;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_ai_interaction(
    p_session_id UUID,
    p_intent TEXT,
    p_metadata JSONB DEFAULT '{}'::jsonb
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
    IF auth.uid() IS NULL OR v_org IS NULL THEN
        RETURN NULL;
    END IF;

    INSERT INTO public.ai_interaction_logs (
        organization_id, actor_id, session_id, intent, metadata_json
    ) VALUES (
        v_org, auth.uid(), p_session_id, COALESCE(NULLIF(btrim(p_intent), ''), 'chat'), COALESCE(p_metadata, '{}'::jsonb)
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_knowledge_chunks(UUID, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.match_knowledge_chunks(TEXT, vector, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ensure_ai_chat_session(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.append_ai_chat_message(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_ai_pending_action(UUID, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resolve_ai_pending_action(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.log_ai_interaction(UUID, TEXT, JSONB) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.replace_knowledge_chunks(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.match_knowledge_chunks(TEXT, vector, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_ai_chat_session(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.append_ai_chat_message(UUID, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_ai_pending_action(UUID, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_ai_pending_action(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_ai_interaction(UUID, TEXT, JSONB) TO authenticated;
