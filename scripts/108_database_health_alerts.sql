-- Requires 103 and 107. Reuse the serialized collector and its owner-only delivery path.
BEGIN;
SET LOCAL lock_timeout='1s';
SET LOCAL statement_timeout='5s';

CREATE SCHEMA movrr_health;
REVOKE ALL ON SCHEMA movrr_health FROM PUBLIC, anon, authenticated, service_role;
CREATE VIEW movrr_health.sample WITH (security_invoker=true) AS
WITH recent AS MATERIALIZED (
  SELECT jobid, start_time, status
  FROM cron.job_run_details ORDER BY runid DESC LIMIT 512
), expected(jobname, cadence, grace) AS (
  VALUES
    ('movrr-ride-settlement-v3', '* * * * *', interval '5 minutes'),
    ('movrr-ride-settlement-monitor-v3', '* * * * *', interval '5 minutes'),
    ('movrr-expire-community-rides', '* * * * *', interval '5 minutes'),
    ('movrr_shop_recovery', '*/5 * * * *', interval '15 minutes'),
    ('movrr_close_expired_campaign_signups', '*/15 * * * *', interval '35 minutes'),
    ('movrr_activate_due_campaigns', '*/15 * * * *', interval '35 minutes'),
    ('movrr_complete_past_campaigns', '*/15 * * * *', interval '35 minutes')
), health AS (
  SELECT j.jobid, j.jobname,
         count(*) FILTER (WHERE r.status = 'failed'
                           AND r.start_time > now() - interval '1 hour') AS failures,
         max(r.start_time) FILTER (WHERE r.status = 'succeeded') AS last_ok,
         j.schedule
  FROM cron.job j LEFT JOIN recent r USING (jobid)
  WHERE j.active GROUP BY j.jobid, j.jobname, j.schedule
), sample AS (
SELECT now() AS sampled_at, d.stats_reset AS db_reset, w.stats_reset AS wal_reset,
       d.temp_files, d.temp_bytes, d.blks_read, d.blks_hit, d.deadlocks,
       w.wal_bytes, w.wal_buffers_full,
       (SELECT count(*) FROM pg_stat_activity
        WHERE state='active' AND wait_event_type='IO') AS io_waiters,
       (SELECT coalesce(sum(failures),0) FROM health) AS recent_failures,
       ARRAY(SELECT e.jobname FROM expected e LEFT JOIN health h ON h.jobname=e.jobname
             WHERE h.last_ok IS NULL OR h.schedule <> e.cadence OR h.last_ok < now()-e.grace
             ORDER BY e.jobname) AS unhealthy_jobs,
       (SELECT count(*) FROM health WHERE schedule='* * * * *'
        AND (last_ok IS NULL OR last_ok < now() - interval '5 minutes')) AS stale_minute_jobs,
       (SELECT count(*) FROM cron.job WHERE active AND jobname IN
        ('cleanup_admin_access_logs_job','cleanup_admin_access_logs_hourly')) AS obsolete_jobs,
       (SELECT created FROM net._http_response ORDER BY created LIMIT 1) AS oldest_response,
       pg_total_relation_size('net._http_response') AS response_bytes,
       pg_total_relation_size('cron.job_run_details') AS cron_bytes
FROM pg_stat_database d CROSS JOIN pg_stat_wal w
WHERE d.datname=current_database()
)
SELECT sample.*,
       recent_failures > 0 OR stale_minute_jobs > 0 OR obsolete_jobs > 0
         OR cardinality(unhealthy_jobs) > 0 AS check_scheduler,
       coalesce(oldest_response < sampled_at - interval '7 hours', false) AS check_http_retention
FROM sample;

-- A single rolling baseline, no history or raw payloads.
CREATE TABLE movrr_health.baseline (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  checked_at timestamptz NOT NULL,
  last_ok timestamptz,
  reset_at timestamptz,
  temp_bytes bigint,
  deadlocks bigint,
  late_cleanup boolean NOT NULL DEFAULT false,
  high_spill boolean NOT NULL DEFAULT false
);
INSERT INTO movrr_health.baseline (checked_at) VALUES ('-infinity');
REVOKE ALL ON ALL TABLES IN SCHEMA movrr_health FROM PUBLIC, anon, authenticated, service_role;

-- Called under ride_ops_control's row lock. Missing keys preserve existing incidents.
CREATE FUNCTION movrr_health.collect() RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='300ms' AS $$
DECLARE
  b movrr_health.baseline;
  s movrr_health.sample;
  comparable boolean;
  spill boolean;
  result jsonb;
BEGIN
  SELECT * INTO STRICT b FROM movrr_health.baseline FOR UPDATE;
  IF b.checked_at > now()-interval '5 minutes' THEN RETURN '{}'::jsonb; END IF;
  UPDATE movrr_health.baseline SET checked_at=now() WHERE singleton;
  BEGIN
    SELECT * INTO STRICT s FROM movrr_health.sample;
    comparable := b.last_ok IS NOT NULL AND b.last_ok >= now()-interval '12 minutes'
      AND b.reset_at IS NOT DISTINCT FROM s.db_reset AND s.temp_bytes >= b.temp_bytes;
    -- At least 64 MiB per five minutes in two consecutive windows.
    spill := comparable AND s.temp_bytes-b.temp_bytes >=
      67108864 * extract(epoch FROM (now()-b.last_ok)) / 300;
    result := jsonb_build_object(
      'databaseProbe',0,
      'databaseScheduler',s.check_scheduler::int,
      'databaseRetention',(s.check_http_retention AND b.late_cleanup
          AND b.last_ok >= now()-interval '12 minutes')::int);
    IF comparable THEN
      result := result || jsonb_build_object('databaseSpill',(spill AND b.high_spill)::int,
        'databaseDeadlocks',greatest(0,s.deadlocks-b.deadlocks));
    END IF;
    UPDATE movrr_health.baseline SET last_ok=now(),reset_at=s.db_reset,
      temp_bytes=s.temp_bytes,deadlocks=s.deadlocks,late_cleanup=s.check_http_retention,high_spill=spill WHERE singleton;
    RETURN result;
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('databaseProbe',1);
  END;
END $$;
REVOKE ALL ON FUNCTION movrr_health.collect() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION movrr_health.label(condition_key text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT CASE condition_key
    WHEN 'databaseProbe' THEN 'Health check failed'
    WHEN 'databaseScheduler' THEN 'Scheduled jobs need attention'
    WHEN 'databaseRetention' THEN 'HTTP response cleanup overdue'
    WHEN 'databaseSpill' THEN 'Sustained temporary disk writes'
    WHEN 'databaseDeadlocks' THEN 'Deadlocks detected'
  END
$$;
REVOKE ALL ON FUNCTION movrr_health.label(text) FROM PUBLIC, anon, authenticated, service_role;

-- Never run the new collector under a changed incident contract.
DO $patch$
DECLARE
  monitor text := pg_get_functiondef('public.monitor_ride_operations_v3()'::regprocedure);
  queue_fn text := pg_get_functiondef('public.ride_ops_queue(uuid,text)'::regprocedure);
BEGIN
  IF (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid='public.monitor_ride_operations_v3()'::regprocedure)
      <> 'b806e6bcba357c72d8dbac6e6b14d5a5'
    OR (SELECT md5(replace(prosrc,chr(13),'')) FROM pg_proc WHERE oid='public.ride_ops_queue(uuid,text)'::regprocedure)
      <> '2130bb6d7140e6f03ad5141b8f248633' THEN
    RAISE EXCEPTION 'Unexpected monitor definition';
  END IF;
  monitor := replace(monitor,'health:=public.ride_settlement_health_v3()', 'health:=movrr_health.collect()||public.ride_settlement_health_v3()');
  monitor := replace(monitor,'''watchdogFailed'') LOOP',
    '''watchdogFailed'',''databaseProbe'',''databaseScheduler'',''databaseRetention'',''databaseSpill'',''databaseDeadlocks'') LOOP');
  monitor := replace(monitor, $old$'Ride settlement: '||item.key,'Aggregate operational condition. Investigate using authorized ride settlement tools. Financial recovery requires separate independent approval.'$old$,
    $new$CASE WHEN item.key LIKE 'database%' THEN 'Database: '||movrr_health.label(item.key) ELSE 'Ride settlement: '||item.key END,
    CASE WHEN item.key LIKE 'database%' THEN 'Check the MOVRR capacity report and database I/O runbook. Confirm recovery before closing.'
    ELSE 'Aggregate operational condition. Investigate using authorized ride settlement tools. Financial recovery requires separate independent approval.' END$new$);
  queue_fn := replace(queue_fn,$old$'title',CASE WHEN p_phase=$old$,
    $new$'title',CASE WHEN a.condition LIKE 'database%' THEN CASE WHEN p_phase='escalation' THEN 'Database incident: acknowledgement overdue' ELSE 'Database requires attention' END WHEN p_phase=$new$);
  queue_fn := replace(queue_fn,$old$'message',a.condition||': '||a.observed_count::text||'. Review the incident; acknowledgement does not authorize financial recovery.'$old$,
    $new$'message',CASE WHEN a.condition LIKE 'database%' THEN movrr_health.label(a.condition)||'. Review the incident in Admin.'
    ELSE a.condition||': '||a.observed_count::text||'. Review the incident; acknowledgement does not authorize financial recovery.' END$new$);
  queue_fn := replace(queue_fn,'''category'',''ride_settlement_operations''',
    '''category'',CASE WHEN a.condition LIKE ''database%'' THEN ''database_operations'' ELSE ''ride_settlement_operations'' END');
  IF position('movrr_health.collect()' in monitor)=0 OR position('databaseSpill' in monitor)=0
     OR position('movrr_health.label' in monitor)=0 OR position('database_operations' in queue_fn)=0
     OR position('Database requires attention' in queue_fn)=0 OR position('movrr_health.label' in queue_fn)=0 THEN
    RAISE EXCEPTION 'Missing integration anchor';
  END IF;
  EXECUTE queue_fn;
  EXECUTE monitor;
END $patch$;
ALTER TABLE public.ride_ops_alert DROP CONSTRAINT ride_ops_alert_condition_check,
  ADD CONSTRAINT ride_ops_alert_condition_check CHECK(condition IN
    ('delayed','overdueReviews','retryExhausted','historicalHolds','evidenceAbsent','workerDiagnostics',
     'workerMissing','workerFailed','watchdogMissing','watchdogFailed',
     'databaseProbe','databaseScheduler','databaseRetention','databaseSpill','databaseDeadlocks'));
COMMIT;
