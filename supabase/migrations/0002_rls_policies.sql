-- ============================================================================
-- MySanta Row Level Security & Privileged Functions (0002_rls_policies.sql)
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Profiles
-- ----------------------------------------------------------------------------
CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- Events
-- ----------------------------------------------------------------------------
CREATE POLICY "Organizers can manage their own events"
  ON public.events FOR ALL
  USING (auth.uid() = organizer_id)
  WITH CHECK (auth.uid() = organizer_id);

CREATE POLICY "Confirmed participants can view joined events"
  ON public.events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.event_participants ep
      WHERE ep.event_id = events.id
        AND ep.user_id = auth.uid()
        AND ep.registration_status = 'confirmed'
    )
  );

-- ----------------------------------------------------------------------------
-- Event Invitations
-- ----------------------------------------------------------------------------
CREATE POLICY "Organizers can view and manage event invitations"
  ON public.event_invitations FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_invitations.event_id
        AND e.organizer_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- Event Participants
-- ----------------------------------------------------------------------------
CREATE POLICY "Participants can view their own membership"
  ON public.event_participants FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Organizers can view participants in their events"
  ON public.event_participants FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_participants.event_id
        AND e.organizer_id = auth.uid()
    )
  );

-- ----------------------------------------------------------------------------
-- Assignments
-- CRITICAL: NO broad SELECT policy on assignments.
-- Participants CANNOT query assignments directly.
-- All assignment reads/writes go through Fastify backend (service_role)
-- or the narrowly scoped SECURITY DEFINER RPC below.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_assignment(p_event_id UUID)
RETURNS TABLE (
  event_id UUID,
  child_user_id UUID,
  child_username TEXT,
  child_display_name TEXT,
  child_avatar_url TEXT,
  published_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    a.event_id,
    p.id,
    p.username,
    p.display_name,
    p.avatar_url,
    a.published_at
  FROM public.assignments a
  JOIN public.profiles p ON p.id = a.child_user_id
  WHERE a.event_id = p_event_id
    AND a.santa_user_id = auth.uid()
    AND a.published_at IS NOT NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- Tasks
-- ----------------------------------------------------------------------------
CREATE POLICY "Santas and Children can view their own tasks"
  ON public.tasks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = tasks.assignment_id
        AND a.published_at IS NOT NULL
        AND (
          a.santa_user_id = auth.uid()
          OR (a.child_user_id = auth.uid() AND tasks.status <> 'draft')
        )
    )
  );

-- ----------------------------------------------------------------------------
-- Conversations & Messages
-- ----------------------------------------------------------------------------
CREATE POLICY "Authorized assignment participants can view conversations"
  ON public.conversations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      JOIN public.assignments a ON a.id = t.assignment_id
      WHERE t.id = conversations.task_id
        AND a.published_at IS NOT NULL
        AND (a.santa_user_id = auth.uid() OR a.child_user_id = auth.uid())
    )
  );

-- Note: Direct client SELECT on messages is intentionally omitted so that
-- author_user_id can never be queried directly by participants.
-- Messages are served exclusively through the sanitized Fastify API.

-- ----------------------------------------------------------------------------
-- Notifications
-- ----------------------------------------------------------------------------
CREATE POLICY "Users can view their own notifications"
  ON public.notifications FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can mark their own notifications as read"
  ON public.notifications FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- Audit Logs (Organizers can view audit logs for their own events)
-- ----------------------------------------------------------------------------
CREATE POLICY "Organizers can view audit logs for their events"
  ON public.audit_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = audit_logs.event_id
        AND e.organizer_id = auth.uid()
    )
  );
