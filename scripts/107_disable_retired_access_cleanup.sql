-- Migration 022 retired admin_access_logs. Keep job definitions and execution history.
BEGIN;
SET LOCAL lock_timeout = '1s';
SET LOCAL statement_timeout = '4s';
DO $retire$
DECLARE
  j record;
BEGIN
  IF to_regclass('public.admin_access_logs') IS NOT NULL THEN
    RAISE EXCEPTION 'Stop: admin_access_logs exists';
  END IF;
  FOR j IN SELECT * FROM cron.job
    WHERE jobname IN ('cleanup_admin_access_logs_job','cleanup_admin_access_logs_hourly')

  LOOP
    IF j.database <> current_database() OR j.username <> current_user
       OR j.schedule <> '0 * * * *' OR j.command <> 'SELECT public.cleanup_admin_access_logs();' THEN
      RAISE EXCEPTION 'Unexpected cleanup job definition: %', j.jobname;
    END IF;
    IF j.active THEN
      PERFORM cron.alter_job(j.jobid, active := false);
      IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobid=j.jobid AND NOT active AND jobname=j.jobname AND command=j.command AND schedule=j.schedule AND username=j.username AND database=j.database) THEN
        RAISE EXCEPTION 'Job was not disabled: %', j.jobid;
      END IF;
    END IF;
  END LOOP;
END $retire$;
COMMIT;
