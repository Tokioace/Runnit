-- Disposable CI only, reuse the discovery/history fixture and its transaction.
-- No additional runtime query, index, map marker or ranking change.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>now())<>995
 OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 THEN RAISE EXCEPTION 'Expected disposable discovery and owner history fixture'; END IF;
END
$guard$;
SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.ghost_run_sessions'::regclass
 AND attname='max_accel_mps2' AND NOT attisdropped) AS ghost_accel_before \gset
SAVEPOINT private_regional_cursor;
-- Reuse existing authenticated actors. The timestamp groups deliberately cross
-- the 150 and 200 boundaries; 10 of the 250 owner Ghost runs are stopped.
INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,
 elapsed_ms,observed_distance_m,steps_count,gps_accepted,gps_rejected,
 motion_samples,motion_gaps,max_speed_mps,motion_permission,interrupted,created_at)
 SELECT md5('ghost-cursor-'||n)::uuid,
 CASE WHEN n<=250 THEN '00000000-0000-4000-8000-000000000051'::uuid
 ELSE '00000000-0000-4000-8000-000000000053'::uuid END,
 50,CASE WHEN n%25=0 THEN 'stopped' ELSE 'finished' END,
 CASE WHEN n%25=0 THEN NULL::integer ELSE 6000 END,
 CASE WHEN n%25=0 THEN 25 ELSE 50 END,25,15,0,300,0,9,'granted',
 false,now()-(n/13)*interval '1 minute'
 FROM generate_series(1,270) g(n);
INSERT INTO public.archived_personal_duel_times(id,user_id,occurred_at,
 target_distance_m,time_ms,steps_count,distance_m)
 SELECT md5('archive-cursor-'||n)::uuid,
 CASE WHEN n<=250 THEN '00000000-0000-4000-8000-000000000051'::uuid
 ELSE '00000000-0000-4000-8000-000000000053'::uuid END,
 now()-(n/13)*interval '1 minute',50,6000,25,50
 FROM generate_series(1,270) g(n);
ANALYZE public.ghost_run_sessions;
ANALYZE public.archived_personal_duel_times;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
-- Test the same keyset rule against all three private read contracts.
-- Dynamic SQL identifiers come exclusively from these fixed fixture values.
DO $pages$
DECLARE contract record; first_ids uuid[]; second_ids uuid[]; all_ids uuid[];
 cursor_at timestamptz; cursor_id uuid; next_at timestamptz;
BEGIN
 FOR contract IN SELECT * FROM (VALUES
 ('ghost_run_sessions','created_at','',150,250),
 ('ghost_run_sessions','created_at',' AND run_state=''finished''',200,240),
 ('archived_personal_duel_times','occurred_at','',150,250)
 ) c(tab,ts,filter,page_size,total) LOOP
  EXECUTE format('SELECT array_agg(id ORDER BY %1$I DESC,id DESC) FROM public.%2$I WHERE user_id=auth.uid()%3$s',
    contract.ts,contract.tab,contract.filter) INTO all_ids;
  EXECUTE format('SELECT array_agg(id ORDER BY %1$I DESC,id DESC) FROM
    (SELECT id,%1$I FROM public.%2$I WHERE user_id=auth.uid()%3$s ORDER BY %1$I DESC,id DESC LIMIT %4$s) p',
    contract.ts,contract.tab,contract.filter,contract.page_size) INTO first_ids;
  cursor_id:=first_ids[contract.page_size];
  EXECUTE format('SELECT %I FROM public.%I WHERE user_id=auth.uid() AND id=$1',contract.ts,contract.tab)
   INTO cursor_at USING cursor_id;
  EXECUTE format('SELECT array_agg(id ORDER BY %1$I DESC,id DESC) FROM
    (SELECT id,%1$I FROM public.%2$I WHERE user_id=auth.uid()%3$s
     AND (%1$I<$1 OR (%1$I=$1 AND id<$2)) ORDER BY %1$I DESC,id DESC LIMIT %4$s) p',
    contract.ts,contract.tab,contract.filter,contract.page_size) INTO second_ids USING cursor_at,cursor_id;
  EXECUTE format('SELECT %I FROM public.%I WHERE user_id=auth.uid() AND id=$1',contract.ts,contract.tab)
   INTO next_at USING second_ids[1];
  IF cardinality(all_ids) IS DISTINCT FROM contract.total
  OR cardinality(first_ids) IS DISTINCT FROM contract.page_size
  OR cardinality(second_ids) IS DISTINCT FROM contract.total-contract.page_size
  OR (first_ids||second_ids) IS DISTINCT FROM all_ids
  OR next_at IS DISTINCT FROM cursor_at
  THEN RAISE EXCEPTION 'Private cursor parity failed: % %',contract.tab,contract.filter; END IF;
  RAISE NOTICE '[private-cursor] % %: % + % rows, tied timestamp, exact order',
   contract.tab,contract.filter,cardinality(first_ids),cardinality(second_ids);
  IF contract.tab='archived_personal_duel_times' THEN
   PERFORM set_config('test.archive_cursor_at',cursor_at::text,true);
   PERFORM set_config('test.archive_cursor_id',cursor_id::text,true);
  ELSIF contract.page_size=150 THEN
   PERFORM set_config('test.ghost_cursor_at',cursor_at::text,true);
   PERFORM set_config('test.ghost_cursor_id',cursor_id::text,true);
  END IF;
 END LOOP;
END
$pages$;
\echo [ghost-cursor] legacy history projection, second page
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,
 steps_count,motion_permission,motion_samples,max_speed_mps
 FROM public.ghost_run_sessions WHERE user_id=auth.uid()
 AND (created_at<current_setting('test.ghost_cursor_at')::timestamptz OR
 (created_at=current_setting('test.ghost_cursor_at')::timestamptz AND id<current_setting('test.ghost_cursor_id')::uuid))
 ORDER BY created_at DESC,id DESC LIMIT 150;
-- The optional staged column is deliberately not in the combined bundle.
-- Reuse its reviewed candidate only inside this disposable savepoint.
RESET ROLE;
\if :ghost_accel_before
\else
\ir ghost_acceleration_storage.sql
\endif
UPDATE public.ghost_run_sessions SET max_accel_mps2=4;
SET LOCAL ROLE authenticated;
DO $optional$
BEGIN
 IF (SELECT count(*) FROM public.ghost_run_sessions WHERE user_id=auth.uid() AND max_accel_mps2=4)<>250
 THEN RAISE EXCEPTION 'Optional Ghost acceleration visibility changed'; END IF;
END
$optional$;
\echo [ghost-cursor] optional acceleration projection, second page
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,
 steps_count,motion_permission,motion_samples,max_speed_mps,max_accel_mps2
 FROM public.ghost_run_sessions WHERE user_id=auth.uid()
 AND (created_at<current_setting('test.ghost_cursor_at')::timestamptz OR
 (created_at=current_setting('test.ghost_cursor_at')::timestamptz AND id<current_setting('test.ghost_cursor_id')::uuid))
 ORDER BY created_at DESC,id DESC LIMIT 150;
\echo [archive-cursor] actual history projection, second page
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m
 FROM public.archived_personal_duel_times WHERE user_id=auth.uid()
 AND (occurred_at<current_setting('test.archive_cursor_at')::timestamptz OR
 (occurred_at=current_setting('test.archive_cursor_at')::timestamptz AND id<current_setting('test.archive_cursor_id')::uuid))
 ORDER BY occurred_at DESC,id DESC LIMIT 150;
-- Regional events have mutable status/expiry; UUID ordering is a candidate
-- for a bounded scan, not a claim of a consistent cross-request snapshot.
-- Keep the current projection (no participant identity) and one fixed cutoff.
DO $regional$
DECLARE first_ids uuid[]; second_ids uuid[]; all_ids uuid[];
BEGIN
 SELECT array_agg(id ORDER BY id) INTO all_ids
 FROM public.duels WHERE status='open' AND expires_at>now();
 SELECT array_agg(id ORDER BY id) INTO first_ids FROM
 (SELECT id FROM public.duels WHERE status='open' AND expires_at>now() ORDER BY id LIMIT 500) p;
 SELECT array_agg(id ORDER BY id) INTO second_ids FROM
 (SELECT id FROM public.duels WHERE status='open' AND expires_at>now()
  AND id>first_ids[500] ORDER BY id LIMIT 500) p;
 IF cardinality(first_ids) IS DISTINCT FROM 500 OR cardinality(second_ids) IS DISTINCT FROM 495
 OR (first_ids||second_ids) IS DISTINCT FROM all_ids
 OR EXISTS(SELECT 1 FROM public.duels WHERE status='open' AND expires_at>now() AND id>second_ids[495])
 THEN RAISE EXCEPTION 'Regional bounded cursor contract failed'; END IF;
 PERFORM set_config('test.region_cursor_id',first_ids[500]::text,true);
END
$regional$;
\echo [regional-cursor] first page, candidate order
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now()
 ORDER BY id LIMIT 500;
\echo [regional-cursor] second page, fixed cutoff
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now()
 AND id>current_setting('test.region_cursor_id')::uuid ORDER BY id LIMIT 500;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000053',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
DO $foreign$
BEGIN
 IF EXISTS(SELECT 1 FROM public.ghost_run_sessions WHERE user_id='00000000-0000-4000-8000-000000000051')
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times WHERE user_id='00000000-0000-4000-8000-000000000051')
 OR (SELECT count(*) FROM public.ghost_run_sessions)<>20
 OR (SELECT count(*) FROM public.archived_personal_duel_times)<>20
 OR (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>now())<>995
 THEN RAISE EXCEPTION 'Private or regional cursor ownership contract changed'; END IF;
END
$foreign$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
DO $session$
BEGIN
 IF EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 OR EXISTS(SELECT 1 FROM public.duels WHERE status='open' AND expires_at>now())
 THEN RAISE EXCEPTION 'Mismatched session exposed cursor data'; END IF;
END
$session$;
RESET ROLE;
ROLLBACK TO SAVEPOINT private_regional_cursor;
RELEASE SAVEPOINT private_regional_cursor;
SELECT (EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.ghost_run_sessions'::regclass
 AND attname='max_accel_mps2' AND NOT attisdropped) = :'ghost_accel_before'::boolean) AS ghost_schema_restored \gset
\if :ghost_schema_restored
\else
 \echo Ghost optional column rollback failed
 SELECT 1/0;
\endif
DO $restored$
BEGIN
 IF EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 OR (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>now())<>995
 THEN RAISE EXCEPTION 'Private/regional cursor rollback failed'; END IF;
END
$restored$;
\echo [private-regional-cursor-summary] Ghost 150+100, finished 200+40, archive 150+100, regional 500+495, legacy/optional schema, RLS and rollback verified
