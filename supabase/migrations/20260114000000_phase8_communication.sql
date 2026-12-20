-- Atlas Phase 8: Announcement broadcasts and the notification center.
--
-- HR drafts, targets, schedules, publishes, and archives announcements.
-- Employees see relevant published announcements on the dashboard.
-- Workflow events write a persistent in-app notification log. Email delivery
-- uses Resend when RESEND_API_KEY is configured. Critical broadcasts also
-- create an immediate in-app alert.

-- 1. Tables ------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    audience_type TEXT NOT NULL CHECK (audience_type IN ('organization', 'department', 'role')),
    department_id UUID,
    allowed_roles TEXT[] NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'published', 'archived')),
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'critical')),
    publish_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_announcements_org_row UNIQUE (organization_id, id),
    CONSTRAINT fk_announcements_department
        FOREIGN KEY (organization_id, department_id)
        REFERENCES public.departments (organization_id, id)
        ON DELETE SET NULL (department_id),
    CONSTRAINT announcements_audience_shape CHECK (
        (audience_type = 'department' AND department_id IS NOT NULL)
        OR (audience_type = 'role' AND cardinality(allowed_roles) > 0)
        OR (audience_type = 'organization')
    ),
    CONSTRAINT announcements_title_body CHECK (
        char_length(btrim(title)) > 0 AND char_length(btrim(body)) > 0
    )
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    recipient_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('announcement', 'leave', 'hr_request', 'onboarding')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    href TEXT,
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'critical')),
    read_at TIMESTAMPTZ,
    email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'skipped', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_notifications_org_row UNIQUE (organization_id, id)
);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
    profile_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    in_app BOOLEAN NOT NULL DEFAULT TRUE,
    email BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_announcements_org_status
    ON public.announcements (organization_id, status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient
    ON public.notifications (recipient_profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_email_pending
    ON public.notifications (email_status, created_at)
    WHERE email_status = 'pending';

CREATE TRIGGER update_announcements_updated_at
BEFORE UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_notification_preferences_updated_at
BEFORE UPDATE ON public.notification_preferences
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. Notification helpers ----------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notification_pref_email(p_profile_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (SELECT email FROM public.notification_preferences WHERE profile_id = p_profile_id),
        TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.insert_notification(
    p_organization_id UUID,
    p_recipient_profile_id UUID,
    p_type TEXT,
    p_title TEXT,
    p_body TEXT,
    p_href TEXT,
    p_priority TEXT DEFAULT 'normal',
    p_email BOOLEAN DEFAULT TRUE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_id UUID;
    v_email_status TEXT;
BEGIN
    IF p_recipient_profile_id IS NULL OR p_organization_id IS NULL THEN
        RETURN NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = p_recipient_profile_id
          AND p.organization_id = p_organization_id
          AND p.status = 'active'
    ) THEN
        RETURN NULL;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.user_id = p_recipient_profile_id
          AND e.organization_id = p_organization_id
          AND e.employment_status IN ('suspended', 'offboarded')
    ) THEN
        RETURN NULL;
    END IF;

    v_email_status := CASE
        WHEN p_email AND public.notification_pref_email(p_recipient_profile_id) THEN 'pending'
        ELSE 'skipped'
    END;

    INSERT INTO public.notifications (
        organization_id, recipient_profile_id, type, title, body, href, priority, email_status
    ) VALUES (
        p_organization_id,
        p_recipient_profile_id,
        p_type,
        btrim(p_title),
        btrim(p_body),
        p_href,
        COALESCE(p_priority, 'normal'),
        v_email_status
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_employee(
    p_organization_id UUID,
    p_employee_id UUID,
    p_type TEXT,
    p_title TEXT,
    p_body TEXT,
    p_href TEXT,
    p_priority TEXT DEFAULT 'normal',
    p_email BOOLEAN DEFAULT TRUE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user UUID;
BEGIN
    SELECT user_id INTO v_user
    FROM public.employees
    WHERE id = p_employee_id
      AND organization_id = p_organization_id;

    RETURN public.insert_notification(
        p_organization_id, v_user, p_type, p_title, p_body, p_href, p_priority, p_email
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_hr_admins(
    p_organization_id UUID,
    p_type TEXT,
    p_title TEXT,
    p_body TEXT,
    p_href TEXT,
    p_exclude_profile_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile UUID;
BEGIN
    FOR v_profile IN
        SELECT p.id
        FROM public.profiles p
        WHERE p.organization_id = p_organization_id
          AND p.status = 'active'
          AND p.role IN ('hr_admin', 'organization_admin')
          AND (p_exclude_profile_id IS NULL OR p.id <> p_exclude_profile_id)
    LOOP
        PERFORM public.insert_notification(
            p_organization_id, v_profile, p_type, p_title, p_body, p_href, 'normal', TRUE
        );
    END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.announcement_matches_profile(
    p_announcement public.announcements,
    p_profile_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role TEXT;
    v_department UUID;
BEGIN
    SELECT role INTO v_role
    FROM public.profiles
    WHERE id = p_profile_id;

    SELECT department_id INTO v_department
    FROM public.employees
    WHERE user_id = p_profile_id
      AND organization_id = p_announcement.organization_id;

    RETURN CASE p_announcement.audience_type
        WHEN 'organization' THEN TRUE
        WHEN 'department' THEN p_announcement.department_id IS NOT NULL
            AND p_announcement.department_id = v_department
        WHEN 'role' THEN v_role = ANY (p_announcement.allowed_roles)
        ELSE FALSE
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public.fanout_announcement_notifications(p_announcement_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ann public.announcements%ROWTYPE;
    v_profile UUID;
    v_email BOOLEAN;
BEGIN
    SELECT * INTO v_ann
    FROM public.announcements
    WHERE id = p_announcement_id;

    IF NOT FOUND OR v_ann.status <> 'published' THEN
        RETURN;
    END IF;

    v_email := v_ann.priority = 'critical';

    FOR v_profile IN
        SELECT p.id
        FROM public.profiles p
        WHERE p.organization_id = v_ann.organization_id
          AND p.status = 'active'
          AND (v_ann.created_by IS NULL OR p.id <> v_ann.created_by)
          AND public.announcement_matches_profile(v_ann, p.id)
    LOOP
        PERFORM public.insert_notification(
            v_ann.organization_id,
            v_profile,
            'announcement',
            CASE WHEN v_ann.priority = 'critical' THEN 'Critical announcement: ' || v_ann.title ELSE v_ann.title END,
            left(v_ann.body, 280),
            '/dashboard/announcements',
            v_ann.priority,
            v_email
        );
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.notification_pref_email(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.insert_notification(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_employee(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_hr_admins(UUID, TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.announcement_matches_profile(public.announcements, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fanout_announcement_notifications(UUID) FROM PUBLIC, anon;

-- 3. Access helper -----------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auth_can_view_announcement(p_announcement_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ann public.announcements%ROWTYPE;
BEGIN
    SELECT * INTO v_ann
    FROM public.announcements
    WHERE id = p_announcement_id
      AND organization_id = public.auth_org_id();

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF public.auth_has_permission('announcements.create') THEN
        RETURN TRUE;
    END IF;

    IF NOT public.auth_has_permission('announcements.view') THEN
        RETURN FALSE;
    END IF;

    IF v_ann.status <> 'published' THEN
        RETURN FALSE;
    END IF;

    IF v_ann.expires_at IS NOT NULL AND v_ann.expires_at <= NOW() THEN
        RETURN FALSE;
    END IF;

    RETURN public.announcement_matches_profile(v_ann, auth.uid());
END;
$$;

REVOKE ALL ON FUNCTION public.auth_can_view_announcement(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_can_view_announcement(UUID) TO authenticated;

-- 4. RLS ---------------------------------------------------------------------------

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Announcements visible to authorized viewers"
ON public.announcements FOR SELECT TO authenticated
USING (public.auth_can_view_announcement(id));

CREATE POLICY "Users can read their notifications"
ON public.notifications FOR SELECT TO authenticated
USING (
    recipient_profile_id = auth.uid()
    AND organization_id = public.auth_org_id()
);

CREATE POLICY "Users can read their notification preferences"
ON public.notification_preferences FOR SELECT TO authenticated
USING (
    profile_id = auth.uid()
    AND organization_id = public.auth_org_id()
);

CREATE POLICY "Blocked employees have no announcement access"
ON public.announcements AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no notification access"
ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

CREATE POLICY "Blocked employees have no notification preference access"
ON public.notification_preferences AS RESTRICTIVE FOR ALL TO authenticated
USING (NOT public.auth_employee_access_blocked())
WITH CHECK (NOT public.auth_employee_access_blocked());

-- 5. Announcement RPCs -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.save_announcement(
    p_announcement_id UUID,
    p_title TEXT,
    p_body TEXT,
    p_audience_type TEXT,
    p_department_id UUID,
    p_allowed_roles TEXT[],
    p_priority TEXT,
    p_expires_at TIMESTAMPTZ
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
    v_priority TEXT := COALESCE(NULLIF(btrim(p_priority), ''), 'normal');
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.auth_has_permission('announcements.create') THEN
        RAISE EXCEPTION 'not allowed to draft announcements' USING ERRCODE = '42501';
    END IF;

    IF btrim(COALESCE(p_title, '')) = '' OR btrim(COALESCE(p_body, '')) = '' THEN
        RAISE EXCEPTION 'title and body are required' USING ERRCODE = '23514';
    END IF;

    IF p_audience_type NOT IN ('organization', 'department', 'role') THEN
        RAISE EXCEPTION 'invalid audience' USING ERRCODE = '23514';
    END IF;

    IF v_priority NOT IN ('normal', 'critical') THEN
        RAISE EXCEPTION 'invalid priority' USING ERRCODE = '23514';
    END IF;

    IF p_audience_type = 'department' AND p_department_id IS NULL THEN
        RAISE EXCEPTION 'department is required' USING ERRCODE = '23514';
    END IF;

    IF p_audience_type = 'role' AND cardinality(v_roles) = 0 THEN
        RAISE EXCEPTION 'valid role is required' USING ERRCODE = '23514';
    END IF;

    IF p_audience_type = 'department' AND NOT EXISTS (
        SELECT 1 FROM public.departments
        WHERE id = p_department_id AND organization_id = v_org AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'department is required' USING ERRCODE = '23514';
    END IF;

    IF p_announcement_id IS NULL THEN
        INSERT INTO public.announcements (
            organization_id, title, body, audience_type, department_id, allowed_roles,
            status, priority, expires_at, created_by
        ) VALUES (
            v_org,
            btrim(p_title),
            btrim(p_body),
            p_audience_type,
            CASE WHEN p_audience_type = 'department' THEN p_department_id ELSE NULL END,
            CASE WHEN p_audience_type = 'role' THEN v_roles ELSE '{}' END,
            'draft',
            v_priority,
            p_expires_at,
            auth.uid()
        )
        RETURNING id INTO v_id;
        RETURN v_id;
    END IF;

    UPDATE public.announcements
    SET title = btrim(p_title),
        body = btrim(p_body),
        audience_type = p_audience_type,
        department_id = CASE WHEN p_audience_type = 'department' THEN p_department_id ELSE NULL END,
        allowed_roles = CASE WHEN p_audience_type = 'role' THEN v_roles ELSE '{}' END,
        priority = v_priority,
        expires_at = p_expires_at
    WHERE id = p_announcement_id
      AND organization_id = v_org
      AND status IN ('draft', 'scheduled')
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
        RAISE EXCEPTION 'announcement not found' USING ERRCODE = '23514';
    END IF;

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_announcement(
    p_announcement_id UUID,
    p_publish_at TIMESTAMPTZ
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_ann public.announcements%ROWTYPE;
    v_when TIMESTAMPTZ := COALESCE(p_publish_at, NOW());
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.auth_has_permission('announcements.create') THEN
        RAISE EXCEPTION 'not allowed to publish announcements' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_ann
    FROM public.announcements
    WHERE id = p_announcement_id
      AND organization_id = v_org
      AND status IN ('draft', 'scheduled');

    IF NOT FOUND THEN
        RAISE EXCEPTION 'announcement not found' USING ERRCODE = '23514';
    END IF;

    IF v_when > NOW() THEN
        UPDATE public.announcements
        SET status = 'scheduled',
            publish_at = v_when,
            published_at = NULL
        WHERE id = v_ann.id;
        RETURN 'scheduled';
    END IF;

    UPDATE public.announcements
    SET status = 'published',
        publish_at = v_when,
        published_at = NOW()
    WHERE id = v_ann.id;

    PERFORM public.fanout_announcement_notifications(v_ann.id);
    RETURN 'published';
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_announcement(p_announcement_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.auth_has_permission('announcements.create') THEN
        RAISE EXCEPTION 'not allowed to archive announcements' USING ERRCODE = '42501';
    END IF;

    UPDATE public.announcements
    SET status = 'archived'
    WHERE id = p_announcement_id
      AND organization_id = v_org
      AND status <> 'archived';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'announcement not found' USING ERRCODE = '23514';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_due_announcements()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
    v_id UUID;
    v_count INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL THEN
        RETURN 0;
    END IF;

    FOR v_id IN
        SELECT id
        FROM public.announcements
        WHERE organization_id = v_org
          AND status = 'scheduled'
          AND publish_at IS NOT NULL
          AND publish_at <= NOW()
    LOOP
        UPDATE public.announcements
        SET status = 'published',
            published_at = NOW()
        WHERE id = v_id
          AND status = 'scheduled';

        IF FOUND THEN
            PERFORM public.fanout_announcement_notifications(v_id);
            v_count := v_count + 1;
        END IF;
    END LOOP;

    UPDATE public.announcements
    SET status = 'archived'
    WHERE organization_id = v_org
      AND status = 'published'
      AND expires_at IS NOT NULL
      AND expires_at <= NOW();

    RETURN v_count;
END;
$$;

-- 6. Notification RPCs -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not allowed to update notifications' USING ERRCODE = '42501';
    END IF;

    UPDATE public.notifications
    SET read_at = COALESCE(read_at, NOW())
    WHERE id = p_notification_id
      AND recipient_profile_id = auth.uid()
      AND organization_id = public.auth_org_id();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'notification not found' USING ERRCODE = '23514';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not allowed to update notifications' USING ERRCODE = '42501';
    END IF;

    UPDATE public.notifications
    SET read_at = NOW()
    WHERE recipient_profile_id = auth.uid()
      AND organization_id = public.auth_org_id()
      AND read_at IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_notification_preferences(
    p_in_app BOOLEAN,
    p_email BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org UUID := public.auth_org_id();
BEGIN
    IF auth.uid() IS NULL OR v_org IS NULL THEN
        RAISE EXCEPTION 'not allowed to update notification preferences' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.notification_preferences (profile_id, organization_id, in_app, email)
    VALUES (auth.uid(), v_org, COALESCE(p_in_app, TRUE), COALESCE(p_email, TRUE))
    ON CONFLICT (profile_id) DO UPDATE
    SET in_app = EXCLUDED.in_app,
        email = EXCLUDED.email,
        organization_id = EXCLUDED.organization_id,
        updated_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.save_announcement(UUID, TEXT, TEXT, TEXT, UUID, TEXT[], TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.publish_announcement(UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.archive_announcement(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.publish_due_announcements() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_notification_read(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_all_notifications_read() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_notification_preferences(BOOLEAN, BOOLEAN) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_announcement(UUID, TEXT, TEXT, TEXT, UUID, TEXT[], TEXT, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_announcement(UUID, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_announcement(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_due_announcements() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_notification_preferences(BOOLEAN, BOOLEAN) TO authenticated;

-- 7. Workflow triggers -------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.trg_leave_request_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_employee_name TEXT;
    v_actor UUID;
BEGIN
    SELECT btrim(first_name || ' ' || last_name) INTO v_employee_name
    FROM public.employees
    WHERE id = NEW.employee_id;

    SELECT user_id INTO v_actor
    FROM public.employees
    WHERE id = NEW.employee_id;

    IF TG_OP = 'INSERT' THEN
        IF NEW.approver_id IS NOT NULL AND EXISTS (
            SELECT 1
            FROM public.employees
            WHERE id = NEW.approver_id
              AND organization_id = NEW.organization_id
              AND user_id IS NOT NULL
        ) THEN
            PERFORM public.notify_employee(
                NEW.organization_id,
                NEW.approver_id,
                'leave',
                'Leave request awaiting approval',
                COALESCE(v_employee_name, 'An employee') || ' submitted a leave request.',
                '/dashboard/leave',
                'normal',
                TRUE
            );
        ELSE
            PERFORM public.notify_hr_admins(
                NEW.organization_id,
                'leave',
                'Leave request awaiting approval',
                COALESCE(v_employee_name, 'An employee') || ' submitted a leave request.',
                '/dashboard/leave',
                v_actor
            );
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status IN ('approved', 'rejected') THEN
            PERFORM public.notify_employee(
                NEW.organization_id,
                NEW.employee_id,
                'leave',
                CASE WHEN NEW.status = 'approved' THEN 'Leave request approved' ELSE 'Leave request rejected' END,
                'Your leave request was ' || NEW.status || '.',
                '/dashboard/leave',
                'normal',
                TRUE
            );
        ELSIF NEW.status = 'cancelled' AND NEW.approver_id IS NOT NULL THEN
            PERFORM public.notify_employee(
                NEW.organization_id,
                NEW.approver_id,
                'leave',
                'Leave request cancelled',
                COALESCE(v_employee_name, 'An employee') || ' cancelled a leave request.',
                '/dashboard/leave',
                'normal',
                TRUE
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_hr_request_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_requester_user UUID;
BEGIN
    SELECT user_id INTO v_requester_user
    FROM public.employees
    WHERE id = NEW.requester_id;

    IF TG_OP = 'INSERT' THEN
        PERFORM public.notify_hr_admins(
            NEW.organization_id,
            'hr_request',
            'New HR request',
            NEW.subject,
            '/dashboard/requests',
            v_requester_user
        );
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.assigned_hr_id IS DISTINCT FROM OLD.assigned_hr_id AND NEW.assigned_hr_id IS NOT NULL THEN
            PERFORM public.notify_employee(
                NEW.organization_id,
                NEW.assigned_hr_id,
                'hr_request',
                'HR request assigned to you',
                NEW.subject,
                '/dashboard/requests',
                'normal',
                TRUE
            );
        END IF;

        IF NEW.status IS DISTINCT FROM OLD.status THEN
            PERFORM public.notify_employee(
                NEW.organization_id,
                NEW.requester_id,
                'hr_request',
                'HR request updated',
                NEW.subject || ' is now ' || replace(NEW.status, '_', ' ') || '.',
                '/dashboard/requests',
                'normal',
                TRUE
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_onboarding_assignment_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM public.notify_employee(
            NEW.organization_id,
            NEW.employee_id,
            'onboarding',
            'Onboarding tasks assigned',
            'Complete your onboarding checklist: ' || NEW.template_name || '.',
            '/dashboard/onboarding',
            'normal',
            TRUE
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_onboarding_reminder_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.notify_employee(
        NEW.organization_id,
        NEW.employee_id,
        'onboarding',
        'Onboarding reminder',
        NEW.outstanding_count::text || ' onboarding item(s) still need your attention.',
        '/dashboard/onboarding',
        'normal',
        TRUE
    );
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_onboarding_item_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'revision_requested' THEN
        PERFORM public.notify_employee(
            NEW.organization_id,
            NEW.employee_id,
            'onboarding',
            'Onboarding revision requested',
            NEW.title || ' needs another submission.',
            '/dashboard/onboarding',
            'normal',
            TRUE
        );
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS leave_request_notifications ON public.leave_requests;
CREATE TRIGGER leave_request_notifications
AFTER INSERT OR UPDATE OF status ON public.leave_requests
FOR EACH ROW EXECUTE FUNCTION public.trg_leave_request_notifications();

DROP TRIGGER IF EXISTS hr_request_notifications ON public.hr_requests;
CREATE TRIGGER hr_request_notifications
AFTER INSERT OR UPDATE OF status, assigned_hr_id ON public.hr_requests
FOR EACH ROW EXECUTE FUNCTION public.trg_hr_request_notifications();

DROP TRIGGER IF EXISTS onboarding_assignment_notifications ON public.onboarding_assignments;
CREATE TRIGGER onboarding_assignment_notifications
AFTER INSERT ON public.onboarding_assignments
FOR EACH ROW EXECUTE FUNCTION public.trg_onboarding_assignment_notifications();

DROP TRIGGER IF EXISTS onboarding_reminder_notifications ON public.onboarding_reminders;
CREATE TRIGGER onboarding_reminder_notifications
AFTER INSERT ON public.onboarding_reminders
FOR EACH ROW EXECUTE FUNCTION public.trg_onboarding_reminder_notifications();

DROP TRIGGER IF EXISTS onboarding_item_notifications ON public.onboarding_assignment_items;
CREATE TRIGGER onboarding_item_notifications
AFTER UPDATE OF status ON public.onboarding_assignment_items
FOR EACH ROW EXECUTE FUNCTION public.trg_onboarding_item_notifications();

REVOKE ALL ON FUNCTION public.trg_leave_request_notifications() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trg_hr_request_notifications() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trg_onboarding_assignment_notifications() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trg_onboarding_reminder_notifications() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trg_onboarding_item_notifications() FROM PUBLIC, anon;
