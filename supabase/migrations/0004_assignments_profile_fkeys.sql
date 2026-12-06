-- ============================================================================
-- Add explicit profile foreign keys on assignments for PostgREST joins
-- (0004_assignments_profile_fkeys.sql)
-- ============================================================================

ALTER TABLE public.assignments
  ADD CONSTRAINT assignments_santa_user_id_fkey
    FOREIGN KEY (santa_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD CONSTRAINT assignments_child_user_id_fkey
    FOREIGN KEY (child_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
