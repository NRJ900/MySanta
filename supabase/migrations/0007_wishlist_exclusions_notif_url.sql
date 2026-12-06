-- ============================================================================
-- Add gift_preferences on profiles, action_url on notifications,
-- and event_exclusions table for automatic draw rules
-- (0007_wishlist_exclusions_notif_url.sql)
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gift_preferences TEXT;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS action_url TEXT;

CREATE TABLE IF NOT EXISTS public.event_exclusions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  santa_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  excluded_child_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_exclusion_different_users CHECK (santa_user_id <> excluded_child_user_id),
  CONSTRAINT uq_event_exclusion UNIQUE (event_id, santa_user_id, excluded_child_user_id)
);

ALTER TABLE public.event_exclusions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Organizers can manage event exclusions"
  ON public.event_exclusions FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_exclusions.event_id
        AND e.organizer_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_exclusions.event_id
        AND e.organizer_id = auth.uid()
    )
  );
