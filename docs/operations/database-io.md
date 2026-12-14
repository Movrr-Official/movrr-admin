# MOVRR database I/O and compute decision

## Decision on 14 December 2026

Stay on Free Nano for now. The owner will handle the upgrade. Revisit as soon as MOVRR has recurring monthly active riders or before a campaign that could materially increase concurrent rides. Record monthly active riders alongside peak concurrent requests, ride completion latency, memory commitment and the lowest available burst balance. Monthly user count alone cannot predict workload.

Review **earlier** if Supabase repeats its I/O warning, memory commitment remains severe during normal traffic, or response times rise with swap and I/O wait. Investigate timeouts, an exhausted balance or interrupted settlement immediately. Check the dashboard weekly while on Nano, even with no incidents. Absence of alerts does not establish spare capacity.

1. Compare seven days of [capacity](https://supabase.com/dashboard/project/kzdvunpuxaxlphqvmzxw/observability/9a5ff328-619e-418e-9de8-3b1ec602eb1c) with the busiest hourly windows. Investigate new workloads before sizing up.
2. First choice is Pro with **Micro (1 GB RAM)**. At review, Pro starts at USD 25 per month including USD 10 compute credit covering one Micro. Recheck [pricing](https://supabase.com/pricing), other projects in the organization, taxes and usage before purchase. No evidence currently warrants Small or Medium.
3. Before changing compute, verify a recoverable backup, schedule a quiet window for possible downtime and record the current baseline. The owner should verify the organization and project movrrdb, upgrade the plan and confirm [project compute](https://supabase.com/dashboard/project/kzdvunpuxaxlphqvmzxw/settings/compute-and-disk) actually says Micro. An existing Nano can remain after a plan change. See [compute options](https://supabase.com/docs/guides/platform/compute-add-ons).
4. Confirm login, ride history, worker and watchdog heartbeats, scheduled jobs and inbox delivery status after the change. Compare the same peak windows over the following seven days. Escalate persistent pressure before buying further capacity.

## Automated alerts

Migration 108 runs inside the existing serialized monitor invoked by Supabase and the independent watchdog. It samples at most once per five minutes while monitoring is enabled. No additional cron, external credential or paid integration is required. Only the latest baseline is stored. The assigned Founder receives Admin inbox incidents with existing retry, MFA acknowledgement and 15-minute escalation. Recovery clears the condition. Review and close the incident manually.

| Signal | Trigger |
| --- | --- |
| databaseScheduler | Expected job absent, disabled, late or rescheduled, an active job failure in the bounded window, or obsolete cleanup active |
| databaseRetention | Oldest HTTP response exceeds seven hours twice consecutively |
| databaseDeadlocks | New deadlocks across comparable samples |
| databaseSpill | At least 64 MiB of temporary writes per five minutes in two consecutive windows, an initial MOVRR threshold to recalibrate |
| databaseProbe | Collector query error caught inside the sampling block |

A skipped sample preserves alert state. Counter resets and gaps over 12 minutes restart rate comparisons. If the entire monitor times out or Postgres is offline, the database cannot deliver its own alert. Check Cloudflare watchdog failures and Supabase provider warnings separately. [Direct burst balance alerts are unavailable via the Metrics API](https://supabase.com/kb/troubleshooting/exhaust-disk-io). These checks cannot detect swap or burst balance directly.

For manual diagnosis run scripts/database-io-health.sql over a private operator connection. Check that last_ok is recent (normally within six minutes). Keep HTTP content, SQL text, job arguments and credentials out of reports.

For rehearsal on a pre-108 database, replace the final COMMIT of migration 108 with scripts/tests/database-health-rollback.sql in one transaction with stop-on-error. The fixture checks the schema was created by this transaction and ends in ROLLBACK. For emergency isolation, the migration owner can replace only movrr_health.collect() with an invoker function returning empty JSON, preserving existing incidents. Restore its reviewed body from 108 after repair. Never disable the shared monitor or financial safeguards.

Compare consecutive samples with the same reset timestamps. Discard negative deltas. Use elapsed seconds to calculate rates for temporary bytes, WAL bytes (cluster-wide), block reads and cache hits. Block reads can hit the OS cache. These rates cannot measure the remaining burst balance.

## Triage

- Check Supabase Observability → Database → Disk IO Balance, IOPS, throughput, CPU I/O wait, memory and swap. Compare the warning hour with the same hour on previous days. Check for backup windows, deploys and scheduled work. Escalate immediately if latency rises and the balance approaches zero.
- Investigate nonzero obsolete_jobs, stale_minute_jobs or recent_failures. Recent failures count only active jobs in the newest 512 runs and the last hour. A successful cron invocation does not guarantee downstream delivery.
- A response older than seven hours across two samples warrants investigation of pg_net cleanup, configured for six hours. The allocated file can remain large after rows expire. Use the indexed oldest timestamp. Do not scan response payloads, truncate extension tables or rewrite an active table to recover allocated space.
- Review sustained temp or WAL spikes against the preceding seven days. Use Query Performance for the same window and EXPLAIN without ANALYZE first. Avoid polling full pg_stat_statements text. If needed for a single investigation, collect numeric IDs and counters with transaction-local work_mem and strict timeouts.
- Review cron history retention separately. Preserve evidence of failures, settlements and recovery before any deletion. No retention period for audit or financial data is changed by migration 107.
- If the balance repeatedly drains during normal traffic after remediation, compare the measured sustained IOPS and throughput to the current tier before approving more compute.

## Production change on 2026-12-14

Migration 022 retired public.admin_access_logs. Jobs 1 and 4 both failed hourly against that missing table. Migration 107 disables only the two matching definitions. It leaves function definitions, run history, audit_log, user_activity and settlement jobs intact. A rollback rehearsal restored both pre-change active flags.

To reverse this incident change, first verify the retired table and 48-hour retention policy have been deliberately restored. Check command, owner, database and schedule against migration 107. Reactivate only the intended schedule via cron.alter_job(job_id, active := true) in a transaction. The original state had both jobs active and duplicated the same deletion. Do not re-enable deletion against a replacement table without separate approval.

## Health checks and escalation

Check check_scheduler on every sample. The unhealthy_jobs list flags missing, disabled, rescheduled or overdue jobs. Update expected when an approved migration changes a schedule. Escalate a timeout as an unknown sample, never a successful check. Investigate check_http_retention after two consecutive positives. An empty response table has no overdue rows. Migration 108 consumes both flags.

[Production capacity report](https://supabase.com/dashboard/project/kzdvunpuxaxlphqvmzxw/observability/9a5ff328-619e-418e-9de8-3b1ec602eb1c) tracks daily balance, consumption, memory and CPU. Check the [database charts](https://supabase.com/dashboard/project/kzdvunpuxaxlphqvmzxw/observability/database) for short spikes. Balance is unavailable via the Metrics API. Preserve Supabase email warnings. Review daily for seven days after a change, including the busiest traffic window. Check for repeated balance drops, sustained I/O wait, rising swap and latency together. Do not infer paging rate from allocated swap.

On 14 December the Free Nano dashboard showed severe memory commitment, with 519 MB swap at 13:38 Amsterdam time and 473 MB at 17:38. Overview showed 75% average remaining disk I/O balance over 24 hours. An average can mask a short drop. Retained statement statistics showed temporary writes concentrated under postgres. No single application statement was established as the cause. Avoid global work_mem changes. If moving to Micro, verify the project size after the plan change and repeat the same checks before considering further scaling.
