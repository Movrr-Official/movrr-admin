-- Apply to new preferences only. Existing miles choices must survive.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.user_preferences ALTER COLUMN distance_unit SET DEFAULT 'kilometers';
COMMIT;
