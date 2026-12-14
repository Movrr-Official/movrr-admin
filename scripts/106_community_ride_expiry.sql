-- Run as the table owner. Unstarted rides expire without implying completion.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

ALTER TABLE public.community_ride DROP CONSTRAINT community_ride_status_values,
  ADD CONSTRAINT community_ride_status_values CHECK (status IN ('upcoming','active','completed','cancelled','expired'));

-- Preserve the installed account, safety and capacity checks. Stop on schema drift.
DO $migration$
DECLARE
  definition text;
  original text;
BEGIN
  IF session_user <> 'postgres' OR current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Run as the cron owner';
  END IF;
  original := pg_get_functiondef('public.join_community_ride(uuid,uuid)'::regprocedure);
  definition := replace(original, 'SELECT id, status, max_participants, is_public',
    'SELECT id, status, max_participants, is_public, scheduled_at');
  IF definition = original THEN RAISE EXCEPTION 'Unexpected join projection'; END IF;
  original := definition;
  definition := replace(original, $old$IF v_ride.status NOT IN ('upcoming', 'active') THEN$old$,
    $new$IF v_ride.scheduled_at <= clock_timestamp() OR v_ride.status NOT IN ('upcoming', 'active') THEN$new$);
  IF definition = original THEN RAISE EXCEPTION 'Unexpected join checks'; END IF;
  EXECUTE definition;

  original := pg_get_functiondef('public.enforce_community_ride_status_transition()'::regprocedure);
  definition := replace(original, $old$IF OLD.status = NEW.status THEN$old$,
    $new$IF OLD.status = 'upcoming' AND NEW.status = 'expired'
       AND OLD.scheduled_at <= statement_timestamp() AND NEW.scheduled_at = OLD.scheduled_at
       AND session_user = 'postgres' THEN RETURN NEW; END IF;
  IF OLD.status = 'upcoming' AND NEW.status = 'active' AND OLD.scheduled_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'community_ride_registration_closed';
  END IF;
  IF OLD.status = NEW.status THEN$new$);
  IF definition = original THEN RAISE EXCEPTION 'Unexpected transition checks'; END IF;
  EXECUTE definition;

  -- Direct database owner jobs have no application identity. Grant only the
  -- single terminal transition, with no edits to organiser or ride contents.
  original := replace(pg_get_functiondef('public.enforce_community_rider_authorization()'::regprocedure), chr(13), '');
  definition := replace(original, 'ELSIF NOT trusted_staff THEN' || chr(10) || '   -- Existing organizers',
    $new$ELSIF session_user = 'postgres' AND OLD.status = 'upcoming' AND NEW.status = 'expired'
   AND OLD.scheduled_at <= statement_timestamp()
   AND (to_jsonb(OLD) - 'status') = (to_jsonb(NEW) - 'status') THEN
   RETURN NEW;
 ELSIF NOT trusted_staff THEN
   -- Existing organizers$new$);
  IF definition = original THEN RAISE EXCEPTION 'Unexpected organizer checks'; END IF;
  EXECUTE definition;
END
$migration$;

CREATE FUNCTION public.expire_due_community_rides() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE affected integer;
BEGIN
  WITH due AS (
    SELECT id FROM public.community_ride
    WHERE status = 'upcoming' AND scheduled_at <= statement_timestamp()
    ORDER BY scheduled_at, id LIMIT 250 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.community_ride AS r SET status = 'expired'
  FROM due WHERE r.id = due.id AND r.status = 'upcoming';
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END $$;
REVOKE ALL ON FUNCTION public.expire_due_community_rides() FROM PUBLIC, anon, authenticated, service_role;
SELECT public.expire_due_community_rides();
SELECT cron.schedule('movrr-expire-community-rides','* * * * *','SELECT public.expire_due_community_rides()');
COMMIT;
