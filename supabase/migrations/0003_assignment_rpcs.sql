-- ============================================================================
-- MySanta Transactional RPCs (0003_assignment_rpcs.sql)
-- ============================================================================

-- Atomic replacement & publication of assignments for an event
CREATE OR REPLACE FUNCTION public.publish_event_assignments(
  p_event_id UUID,
  p_actor_user_id UUID
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_participant_count INTEGER;
  v_assignment_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_participant_count
  FROM public.event_participants
  WHERE event_id = p_event_id AND registration_status = 'confirmed';

  SELECT COUNT(*) INTO v_assignment_count
  FROM public.assignments
  WHERE event_id = p_event_id;

  IF v_participant_count < 2 THEN
    RAISE EXCEPTION 'At least 2 confirmed participants are required to publish assignments';
  END IF;

  IF v_assignment_count <> v_participant_count THEN
    RAISE EXCEPTION 'Incomplete assignment mappings (% of %)', v_assignment_count, v_participant_count;
  END IF;

  UPDATE public.assignments
  SET published_at = COALESCE(published_at, v_now)
  WHERE event_id = p_event_id;

  UPDATE public.events
  SET mappings_published_at = v_now,
      status = 'mapping_published'
  WHERE id = p_event_id;

  INSERT INTO public.audit_logs (event_id, actor_user_id, action, metadata)
  VALUES (
    p_event_id,
    p_actor_user_id,
    'assignments.published',
    jsonb_build_object('participant_count', v_participant_count, 'published_at', v_now)
  );

  RETURN v_now;
END;
$$;
