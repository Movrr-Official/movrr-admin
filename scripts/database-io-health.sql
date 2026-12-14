-- Requires migration 108. Operator only, no raw payloads or query text.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '2s';
SET LOCAL lock_timeout = '500ms';
SELECT * FROM movrr_health.sample;
SELECT checked_at, last_ok, late_cleanup, high_spill FROM movrr_health.baseline;
COMMIT;
