# Cycling challenges · release and operations

## Current boundary

Migration 111 starts with access off. Payouts, Founding Rider and Community Ride eligibility are independent switches and all default to false. No operation changes the shop release state. A forecast is an internal estimate in euro cents and does not set a conversion rate. Only approved operators with rewards.manage can save or publish drafts. Preview costs at 100% completion and redemption before approving a points budget.

## Test before release

Use an empty disposable PostgreSQL instance only for the fixture. Run scripts/tests/cycling-setup.sql, scripts/111_challenges.sql scripts/tests/cycling-check.sql and scripts/tests/cycling-community.sql in order with stop-on-error. The fixture mocks notification insertion and scheduling. Never run the fixture against Supabase. Run Admin type checks and tests and the mobile test, lint and TypeScript suites for each branch.

On staging, use the actual Admin and Supabase permissions, notification service and mobile clients. Compare two rider accounts, staff and unauthenticated access. Race two joins for the last slot. Verify sign-out, offline retry, quiet hours, pause and resume, a rejected ride, delayed settlement, one confirmed finish and a repeated settlement. Check a single ledger entry, wallet delta, badge, summary and notification destination on iOS and Android. Load-test evaluation at projected volumes and inspect query plans before a public rollout.

## Controlled release

1. Review the existing notification function and take its definition as rollback evidence. The migration extends its bonus branch. Schedule installation with a short lock timeout because the ledger index needs a write lock. Apply 111 before deploying the endpoint. Verify the shop stays disabled and the challenge catalogue returns an empty list.
2. An authorized database operator can add a designated test rider to cycling.testers and set cycling.control.rollout to internal. Leave awards, founding and community off. Publish only test drafts with zero points. Even zero-point completions create real badges. Use dedicated accounts. Check cron.job_run_details, cycling.failures, cycling.audit and the participant and completion totals in Admin. Compare challenge ledger IDs against reward_transactions. Investigate SQLSTATE codes before replaying failures.
3. Publish dates are UTC. Riders see Amsterdam time. Rides must start within the window and finish by the deadline. The server counts days and weekends from the Amsterdam start date. Automatic enrollment reserves a slot on the first eligible settlement. Opt-in requires a server join before starting. Pausing suspends enrollment and evaluation. On resume eligible rides from the pause can count. A seven-day grace period allows settlement delays. Review unresolved failures before archiving. A completed edition awards once, with one trophy per design. A correction offsets the ledger without deleting completion history.
4. Keep tester editions separate from public editions. Cancel and archive test drafts before changing rollout. Approve economics, capacity, customer terms, time windows and incident ownership before enabling awards. Never infer Community Ride completion from participation. Enable community only after a controlled verification of the linking flow. See below. For the founder cohort, review eligible signups, launch cutoff and exclusions before running cycling.freeze_founders. The snapshot includes verified matching riders registered by snapshot time. Historical verified settlements qualify. No automatic retroactive grants are approved.
5. For an incident, set rollout to off and awards to false, stop the scheduled job if necessary and let running transactions finish. Retain the audit, evidence and ledger. Restore the previous notification definition only after checking for intervening changes. No destructive rollback. Any financial correction requires a reviewed reason, original ledger verification and an authorized operator using cycling.reverse_award. Review inappropriate badges separately.

## Verification record · 2026-12-17

The migration and duplicate enrollment passed in a rollback-only transaction on the target schema. The isolated fixture exercised award idempotency, disabled gates, approval after review, distinct riding days, corrections, capacity and account isolation. The Samsung check used sample data and restored the original MOVRR Test binary. It did not issue real awards. These checks do not certify live delivery, production load or an outdoor ride.


## Community Ride acceptance

The community switch starts off. For an internal test, use an approved ride with a valid meeting point and a distance of 1–500 km. Join in Community Rides, open Together We Ride under Campaigns, then link that ride before recording. Only the authenticated rider's own eligible rides appear. Changes to time, distance, location or membership require linking again.

The default window is 15 minutes early to 30 minutes late in absolute time. Require at least one accepted sequenced GPS sample with accuracy of 50 m or better within 150 m of the meeting point in the first ten minutes. Finish after scheduled departure within 24 hours, covering at least 80% of the listed distance according to server metrics. A successful backend v3 settlement and a completed, approved group are both required. Do not mark groups completed prematurely. The evaluator retries on its normal schedule while the campaign is eligible. A rider can claim a group once and each session can be used once across Community Ride challenges. Normal ride earnings remain separate.

These checks establish a matching ride, not continuous proximity to other cyclists. The app supplies only event and group IDs. The server keeps meeting details private and reads existing GPS evidence without collecting a second trace. Missing or expired evidence cannot be replaced by a client assertion. Before enabling rewards, test delayed completion within evidence retention and check consent, concurrency, clock skew and realistic location accuracy on both platforms.
