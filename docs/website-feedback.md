# Website and mobile feedback

The public site and Admin must use the same Supabase project. Deploy the database first, Admin second and the website last. The mobile app and Loops are independent.

## Before enabling

- Run scripts/109_website_feedback.sql once on staging. It installs new private tables and server functions and refreshes the generated employee capability map. Run node scripts/generate-employee-rbac-authority.cjs --check when changing grants. Never replay employee provisioning to add a permission.
- Run scripts/tests/website-feedback.sql only in an empty disposable fixture with a support_lead in admin_users. Its checks roll back. Rehearse the migration against a staging copy with existing roles before production.
- Admin uses its existing Supabase service role, RESEND_API_KEY and verified SYSTEM_EMAIL. Confirm that hello@movrr.nl is monitored. Only super admins, operations managers and support leads receive feedback.manage by default.
- The website server needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Keep the key server-only. Production assumes Vercel's trusted client IP header. Local development uses a single shared test bucket. Use a disposable database for testing.
- Check both locales and a submission with no email. Check an opted-in reply with a designated test inbox. Verify an unauthorised account cannot open the inbox or invoke its actions. Confirm the recipient never enters marketing lists.
- Support owns feedback. Check pg_cron job movrr-website-feedback-retention hourly at minute 23. It removes tickets, contact details, notes and reply records 12 months after submission, or after 30 days for spam. Linked duplicates are closed when the original expires. This does not purge mailboxes or backups. Treat free text as personal data. Avoid copying account, payment or route details into notes.

## Operation

The website allows five valid submissions per 15-minute window per keyed network identifier. Exact repeats in the window count against that limit but only create one ticket. Expired buckets reset on reuse and are purged hourly. No raw address is stored in the feedback tables for rate limiting.

The dashboard searches message text or a complete ticket ID. Duplicate suggestions match normalised text only. Review before linking. Monthly statistics use UTC and exclude duplicate and spam tickets. Unrated submissions count toward response volume only.

Only a reviewer can initiate an email. The recipient comes from the original ticket. Notes are never included. The first reply reserves the content before contacting Resend. If delivery is uncertain, check Resend using the recipient and time. Only the original sender can retry unchanged content within 23 hours, using the same idempotency key. After that, reconcile manually. Provider acceptance does not prove delivery.

For rollback, revert public traffic to the previous website first, then Admin. Preserve the feedback tables and audit history. If necessary revoke service_role execution on submit_website_feedback to suspend intake. Reverting the employee grants requires checking for subsequent permission changes first.

## Signed-in rider feedback

Apply scripts/110_mobile_feedback.sql after the website schema and before the
Admin release. Rehearse by wrapping the migration body and scripts/tests/mobile-feedback.sql
in one transaction with a final rollback on a staging database. Never run the
fixture by itself. Use a short lock timeout. Deploy Admin before offering the mobile form.

POST /api/v1/riders/me/feedback requires a valid rider bearer session. The endpoint
derives the account from the session. A rider can request email follow-up using
their confirmed account email. This does not opt them into marketing. Only the
message, topic, optional rating, entry point and language are sent by default.
The rider must explicitly select an image and opt in separately for device details.
Screenshots are decoded and re-encoded as JPEG without metadata. Treat their
contents as sensitive. The normal ticket expiry cascades to the private attachment
and diagnostics. The inbox never selects the linked rider ID.

The service limits attempts before decoding images. The database serializes
submissions per rider, accepts five new attempts in 15 minutes and deduplicates
retries by request ID. The same text within that window keeps the original ticket.
Mark a genuine contribution planned or resolved to award Feedback Hero once.
No points are credited. Spam, duplicates and website feedback cannot trigger an
award. Automatic retention closures do not count as staff review.

For a staged smoke test, verify a no-reply ticket and an opted-in ticket on both
platforms, check screenshot access with a feedback reviewer, then review the
badge after refreshing achievements. Verify account deletion and the retention
job in staging before release. To pause intake, revoke service_role execution on
submit_mobile_feedback. To suspend awards, deactivate the feedback_hero badge
definition. Preserve existing awards and inbox history.
