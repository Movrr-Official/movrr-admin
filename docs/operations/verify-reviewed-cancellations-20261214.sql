-- Historical postcondition check only. Requires authorized operator access.
-- Return aggregate counts only, including any orphaned receipt in the total.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '10s';
SELECT count(*) AS receipts,
       count(*) FILTER (
         WHERE r.status = 'cancelled'
           AND r.completed_at IS NULL
           AND s.status = 'settled'
           AND s.award_status = 'no_points'
           AND s.settled_at IS NOT NULL
           AND s.rider_id = r.rider_id
           AND e.component_outcomes->>'reason' = 'cancelled'
           AND e.component_outcomes->>'primaryStatus' = 'no_points'
           AND e.component_outcomes->'points' = '0'::jsonb
           AND e.snapshot_digest = b.content_digest
           AND b.content_digest = encode(sha256(convert_to(b.basis::text, 'UTF8')), 'hex')
           AND e.component_outcomes->>'contextDigest' =
               encode(sha256(convert_to(s.context::text, 'UTF8')), 'hex')
           AND e.component_digest = encode(sha256(convert_to('[]', 'UTF8')), 'hex')
           AND NOT EXISTS (
             SELECT 1 FROM public.reward_transactions t
             WHERE t.ride_id::text = e.session_id::text
                OR t.metadata->>'rideSessionId' = e.session_id::text
                OR EXISTS (
                  SELECT 1 FROM public.route_tracking tr
                  WHERE tr.ride_session_id = e.session_id AND tr.id = t.route_tracking_id
                )
           )
       ) AS valid_closures
FROM public.ride_reward_execution_receipt e
LEFT JOIN public.ride_session r ON r.id = e.session_id
LEFT JOIN public.ride_reward_settlement s ON s.ride_session_id = e.session_id
LEFT JOIN public.ride_reward_configuration_snapshot b ON b.ride_session_id = e.session_id
WHERE e.component_outcomes->>'closure' = 'reviewed-cancellations-20261214';
ROLLBACK;
