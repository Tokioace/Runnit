-- Disposable CI only, inside the existing owner-history fixture transaction.
-- Verify the future keyset contract without increasing runtime read limits.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051')<>250
 THEN RAISE EXCEPTION 'Expected scaled owner history fixture'; END IF;
END
$guard$;
SAVEPOINT history_cursor_experiment;
-- Create a tie precisely at the 150/151 boundary, preserving the row IDs.
WITH boundary AS (
 SELECT duel_id,created_at FROM public.duel_results
 WHERE user_id='00000000-0000-4000-8000-000000000051'
 ORDER BY created_at DESC,duel_id DESC OFFSET 149 LIMIT 2
)
UPDATE public.duel_results r SET created_at=(SELECT max(created_at) FROM boundary)
WHERE r.user_id='00000000-0000-4000-8000-000000000051'
 AND r.duel_id IN (SELECT duel_id FROM boundary);
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $pages$
DECLARE
 first_ids uuid[]; second_ids uuid[]; all_ids uuid[];
 cursor_at timestamptz; cursor_id uuid;
BEGIN
 SELECT array_agg(duel_id ORDER BY created_at DESC,duel_id DESC) INTO all_ids
 FROM public.duel_results WHERE user_id=auth.uid();
 SELECT array_agg(duel_id ORDER BY created_at DESC,duel_id DESC) INTO first_ids
 FROM (SELECT duel_id,created_at FROM public.duel_results WHERE user_id=auth.uid()
 ORDER BY created_at DESC,duel_id DESC LIMIT 150) p;
 SELECT created_at,duel_id INTO cursor_at,cursor_id FROM public.duel_results
 WHERE user_id=auth.uid() AND duel_id=first_ids[150];
 SELECT array_agg(duel_id ORDER BY created_at DESC,duel_id DESC) INTO second_ids
 FROM (SELECT duel_id,created_at FROM public.duel_results WHERE user_id=auth.uid()
 AND (created_at<cursor_at OR (created_at=cursor_at AND duel_id<cursor_id))
 ORDER BY created_at DESC,duel_id DESC LIMIT 150) p;
 IF cardinality(first_ids) IS DISTINCT FROM 150 OR cardinality(second_ids) IS DISTINCT FROM 100
 OR (first_ids||second_ids) IS DISTINCT FROM all_ids
 OR NOT EXISTS(SELECT 1 FROM public.duel_results WHERE user_id=auth.uid()
 AND duel_id=second_ids[1] AND created_at=cursor_at)
 OR EXISTS(SELECT 1 FROM public.duel_results WHERE user_id=auth.uid()
 AND (created_at,duel_id)<(SELECT created_at,duel_id FROM public.duel_results
 WHERE user_id=auth.uid() AND duel_id=second_ids[100]))
 THEN RAISE EXCEPTION 'History cursor lost or duplicated rows, or boundary did not tie'; END IF;
 PERFORM set_config('test.history_cursor_at',cursor_at::text,true);
 PERFORM set_config('test.history_cursor_id',cursor_id::text,true);
END
$pages$;
\echo [history-cursor] first page, stable order
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json
 FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051'
 ORDER BY created_at DESC,duel_id DESC LIMIT 150;
\echo [history-cursor] second page, PostgREST-compatible OR cursor
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json
 FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051'
 AND (created_at<current_setting('test.history_cursor_at')::timestamptz OR
 (created_at=current_setting('test.history_cursor_at')::timestamptz AND duel_id<current_setting('test.history_cursor_id')::uuid))
 ORDER BY created_at DESC,duel_id DESC LIMIT 150;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000053',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
DO $outsider$
BEGIN
 IF EXISTS(SELECT 1 FROM public.duel_results
 WHERE user_id='00000000-0000-4000-8000-000000000051'
 AND (created_at,duel_id)<(current_setting('test.history_cursor_at')::timestamptz,current_setting('test.history_cursor_id')::uuid))
 THEN RAISE EXCEPTION 'Cursor exposed another owner'; END IF;
END
$outsider$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
DO $session$
BEGIN
 IF EXISTS(SELECT 1 FROM public.duel_results WHERE user_id=auth.uid())
 THEN RAISE EXCEPTION 'Cursor fixture exposed mismatched session'; END IF;
END
$session$;
RESET ROLE;
ROLLBACK TO SAVEPOINT history_cursor_experiment;
RELEASE SAVEPOINT history_cursor_experiment;
\echo [history-cursor-summary] 150+100 rows, tied boundary, exact order, end-of-list and RLS verified; original timestamps restored
