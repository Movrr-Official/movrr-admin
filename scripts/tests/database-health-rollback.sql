-- Rehearsal only. Run inside the 108 transaction before COMMIT, then ROLLBACK.
DO $test$
DECLARE sample jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='movrr_health' AND xmin::text=pg_current_xact_id()::text)
    THEN RAISE EXCEPTION 'requires uncommitted migration 108'; END IF;
  IF has_schema_privilege('authenticated','movrr_health','USAGE') OR
     has_schema_privilege('anon','movrr_health','USAGE') OR
     has_function_privilege('service_role','movrr_health.collect()','EXECUTE') THEN
    RAISE EXCEPTION 'collector exposed';
  END IF;
  sample := movrr_health.collect();
  IF sample->>'databaseProbe' IS DISTINCT FROM '0' OR movrr_health.collect() <> '{}'::jsonb THEN
    RAISE EXCEPTION 'initial sample or throttle failed';
  END IF;
  UPDATE movrr_health.baseline SET checked_at=now()-interval '6 minutes',
    last_ok=now()-interval '6 minutes',temp_bytes=temp_bytes-100000000,high_spill=false WHERE singleton;
  IF movrr_health.collect()->>'databaseSpill' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'single spike'; END IF;
  UPDATE movrr_health.baseline SET checked_at=now()-interval '6 minutes',
    last_ok=now()-interval '6 minutes',temp_bytes=temp_bytes-100000000 WHERE singleton;
  IF movrr_health.collect()->>'databaseSpill' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'repeat spike'; END IF;

-- Replace only the uncommitted probe. No changes to cron jobs or real counters.
EXECUTE $fixture$CREATE OR REPLACE FUNCTION movrr_health.collect() RETURNS jsonb
LANGUAGE sql SET search_path='' AS $$ SELECT '{"databaseScheduler":1}'::jsonb $$ $fixture$;
  PERFORM public.monitor_ride_operations_v3();
  PERFORM public.monitor_ride_operations_v3();
  IF (SELECT count(*) FROM public.ride_ops_alert a JOIN public.ride_ops_delivery d ON d.alert_id=a.id
    JOIN public.notifications n ON n.metadata->>'send_operation'=d.operation::text
    WHERE a.condition='databaseScheduler' AND a.active AND n.user_id=a.owner_id
    AND n.metadata->>'category'='database_operations' AND n.title='Database requires attention'
    AND d.phase='initial' AND d.delivered_at IS NOT NULL) <> 1 THEN
    RAISE EXCEPTION 'delivery or deduplication failed';
  END IF;
EXECUTE $fixture$CREATE OR REPLACE FUNCTION movrr_health.collect() RETURNS jsonb
LANGUAGE sql SET search_path='' AS $$ SELECT '{"databaseScheduler":0}'::jsonb $$ $fixture$;
  PERFORM public.monitor_ride_operations_v3();
  IF EXISTS(SELECT 1 FROM public.ride_ops_alert WHERE condition='databaseScheduler' AND active)
    THEN RAISE EXCEPTION 'failed to clear'; END IF;
END $test$;
ROLLBACK;
