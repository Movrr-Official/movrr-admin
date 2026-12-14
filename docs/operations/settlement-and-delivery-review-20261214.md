# Settlement and delivery review, 14 December 2026

## Cancellation reconciliation

The operator confirmed the final cancellation decisions for two historical rides.
One had a verified trace. The closure preserved the verification result and
the original settlement context. Neither had matching reward transactions,
a prior receipt, an active lease or a recovery approval.

The rollback rehearsal produced two zero-point receipts. A second test
changed one expected distance and the entire transaction failed as intended.
After the approved closure, both receipts matched their snapshot and context
digests and the digest for an empty list of reward components. The ledger row
count stayed unchanged and no temporary execution permits remained.

Use the [read-only verification script](verify-reviewed-cancellations-20261214.sql)
in a fresh, authorized operator session. Expect two receipts and two valid
closures. If either count differs, preserve the results for independent review.
Do not replay the one-time closure or manually change a balance.

## Independent review

One completed ride remains held. Two verified traces belong to the same
session. Only one matches its tracking reference. Review them as a single ride.
The original primary calculation matched. The executor changed after the
snapshot and the automatic recovery check rejected that version difference.

Compare caps, bonuses and component amounts with the frozen policy in isolation.
Any recovery still requires a reviewed compatibility change and a separate
proposal and approval. The review did not enable retries or change that hold.

## Notification history

Two failed sends preceded a successful provider receipt for the same device
registration. Preserve the failures as historical attempts. Provider acceptance
does not establish that the rider saw a notification.

An older dispatch had 20 uncertain outcomes with no tickets to query. Keep
the dispatch in review. Do not retry or recategorize those outcomes without
independent delivery evidence. The review sent no notifications.

Keep the original operator script, ride fingerprints, trace details and
individual delivery evidence out of the public repository.
