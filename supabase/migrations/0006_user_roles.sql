-- ============================================================================
-- Add account role ('participant' | 'organizer') to profiles
-- (0006_user_roles.sql)
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'participant'
  CHECK (role IN ('participant', 'organizer'));
