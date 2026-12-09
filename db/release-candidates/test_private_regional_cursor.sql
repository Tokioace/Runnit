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
-- Compare an explicitly bounded single-statement projection to the current
-- unordered LIMIT 500 and the already rehearsed UUID cursor order.
-- Only this disposable schema exists within the surrounding savepoint.
RESET ROLE;
CREATE SCHEMA runnit_test_regional_snapshot;
REVOKE ALL ON SCHEMA runnit_test_regional_snapshot FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA runnit_test_regional_snapshot TO authenticated;
CREATE FUNCTION runnit_test_regional_snapshot.read_snapshot(cutoff timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $snapshot$
DECLARE rows_json jsonb; overflow boolean;
BEGIN
 IF NOT runnit_session_private.has_live_session() THEN
  RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
 END IF;
 IF cutoff IS NULL THEN RAISE EXCEPTION 'Missing regional cutoff' USING ERRCODE='22023'; END IF;
 -- Aggregate the bounded projection once; derive overflow from its length.
 -- Remove only the final sentinel (zero-based index 500), not a JSON key
 -- on each of 500 rows. No window, count aggregate or second population read.
 SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]'::jsonb)
 INTO rows_json FROM (
  SELECT id,location,expires_at FROM public.duels
  WHERE status='open' AND expires_at>cutoff ORDER BY id LIMIT 501
 ) p;
 overflow:=jsonb_array_length(rows_json)>500;
 IF overflow THEN rows_json:=rows_json-500; END IF;
 RETURN jsonb_build_object('rows',rows_json,'truncated',overflow);
END
$snapshot$;
REVOKE ALL ON FUNCTION runnit_test_regional_snapshot.read_snapshot(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION runnit_test_regional_snapshot.read_snapshot(timestamptz) TO authenticated;
DO $acl$
BEGIN
 IF has_schema_privilege('anon','runnit_test_regional_snapshot','USAGE')
 OR has_function_privilege('anon','runnit_test_regional_snapshot.read_snapshot(timestamptz)','EXECUTE')
 THEN RAISE EXCEPTION 'Regional snapshot anonymously accessible'; END IF;
END
$acl$;
SET LOCAL ROLE authenticated;
DO $bounded$
DECLARE snap jsonb; expected jsonb; baseline jsonb; cutoff_at timestamptz;
 expected_count integer; started timestamptz; unordered_ms double precision;
 ordered_ms double precision; bounded_ms double precision; rep integer;
 window_snap jsonb; direct_rows jsonb; window_ms double precision; direct_ms double precision;
BEGIN
 -- Unique expiry times in this existing fixture create exact 499/500/501
 -- boundary populations without modifying lifecycle status or adding rows.
 FOR expected_count IN SELECT unnest(ARRAY[0,499,500,501,995]) LOOP
  IF expected_count=995 THEN cutoff_at:=now();
  ELSE
   SELECT expires_at INTO STRICT cutoff_at FROM public.duels
   WHERE status='open' AND expires_at>now() ORDER BY expires_at DESC
   OFFSET expected_count LIMIT 1;
  END IF;
  IF (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>cutoff_at)<>expected_count
  THEN RAISE EXCEPTION 'Regional boundary fixture mismatch'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]'::jsonb) INTO expected
  FROM (SELECT id,location,expires_at FROM public.duels
   WHERE status='open' AND expires_at>cutoff_at ORDER BY id LIMIT 500) p;
  snap:=runnit_test_regional_snapshot.read_snapshot(cutoff_at);
  IF snap->'rows' IS DISTINCT FROM expected OR (snap->>'truncated')::boolean IS DISTINCT FROM (expected_count>500)
   OR jsonb_array_length(snap->'rows')<>least(expected_count,500)
   OR snap IS DISTINCT FROM runnit_test_regional_snapshot.read_snapshot(cutoff_at)
  THEN RAISE EXCEPTION 'Regional bounded snapshot mismatch at %',expected_count; END IF;
  RAISE NOTICE '[regional-bounded-boundary] available=% returned=% truncated=%',expected_count,least(expected_count,500),snap->>'truncated';
 END LOOP;
 -- All measurements include JSON assembly. These are isolated SQL samples,
 -- not network, map render or device latency measurements.
 FOR rep IN 1..3 LOOP
  started:=clock_timestamp();
  SELECT jsonb_agg(to_jsonb(p)) INTO baseline FROM (
   SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now() LIMIT 500
  ) p;
  unordered_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  started:=clock_timestamp();
  SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) INTO expected FROM (
   SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now() ORDER BY id LIMIT 500
  ) p;
  ordered_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  -- Alternate candidate/reference order to reduce systematic warm-cache bias.
  IF rep%2=0 THEN
   started:=clock_timestamp();
   snap:=runnit_test_regional_snapshot.read_snapshot(now());
   bounded_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  END IF;
  -- Prior #875 algorithm retained only as an independent benchmark reference.
  -- Apply the same explicit live-session guard; compare equal JSON envelopes.
  started:=clock_timestamp();
  IF NOT runnit_session_private.has_live_session() THEN
   RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;
  WITH bounded AS MATERIALIZED (
   SELECT id,location,expires_at FROM public.duels
   WHERE status='open' AND expires_at>now() ORDER BY id LIMIT 501
  ), numbered AS (
   SELECT b.*,row_number() OVER (ORDER BY id) AS n FROM bounded b
  )
  SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(q)-'n' ORDER BY q.id)
   FILTER (WHERE q.n<=500),'[]'::jsonb),'truncated',count(*)>500)
  INTO window_snap FROM numbered q;
  window_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  -- Direct 501-row projection is a possible REST alternative, but it only
  -- proves overflow if the hosted row cap allows all 501 returned rows.
  started:=clock_timestamp();
  SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) INTO direct_rows FROM (
   SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now() ORDER BY id LIMIT 501
  ) p;
  direct_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  IF rep%2=1 THEN
   started:=clock_timestamp();
   snap:=runnit_test_regional_snapshot.read_snapshot(now());
   bounded_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  END IF;
  IF jsonb_array_length(baseline)<>500 OR snap->'rows' IS DISTINCT FROM expected
   OR snap->'truncated' IS DISTINCT FROM 'true'::jsonb
   OR snap IS DISTINCT FROM window_snap
   OR jsonb_array_length(direct_rows)<>501
   OR (direct_rows-500) IS DISTINCT FROM snap->'rows'
  THEN RAISE EXCEPTION 'Regional timed projection mismatch'; END IF;
  RAISE NOTICE '[regional-bounded-load] %',jsonb_build_object('sample',rep,'unordered_ms',unordered_ms,
   'ordered_ms',ordered_ms,'bounded_ms',bounded_ms,'unordered_bytes',octet_length(baseline::text),
   'ordered_bytes',octet_length(expected::text),'bounded_bytes',octet_length(snap::text));
  RAISE NOTICE '[regional-aggregate-ab] %',jsonb_build_object('sample',rep,'window_ms',window_ms,
   'aggregate_ms',bounded_ms,'direct501_ms',direct_ms,'envelope_bytes',octet_length(snap::text),
   'direct501_bytes',octet_length(direct_rows::text));
 END LOOP;
 PERFORM set_config('test.regional_bounded_expected',snap::text,true);
END
$bounded$;
\echo [regional-bounded-plan] deterministic projection with one overflow sentinel
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now() ORDER BY id LIMIT 501;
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
 IF runnit_test_regional_snapshot.read_snapshot(now()) IS DISTINCT FROM current_setting('test.regional_bounded_expected')::jsonb
 THEN RAISE EXCEPTION 'Regional snapshot differs between live accounts'; END IF;
END
$foreign$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
DO $session$
BEGIN
 IF EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 OR EXISTS(SELECT 1 FROM public.duels WHERE status='open' AND expires_at>now())
 THEN RAISE EXCEPTION 'Mismatched session exposed cursor data'; END IF;
 BEGIN
  PERFORM runnit_test_regional_snapshot.read_snapshot(now());
  RAISE EXCEPTION 'Mismatched session accepted regional snapshot';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END
$session$;
RESET ROLE;
-- Larger open-event population: test a partial ordered index against the
-- existing primary-key and expiry-index plans. Never install outside CI.
SAVEPOINT regional_index_scale;
DO $index_guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>now())<>995
 OR to_regclass('public.runnit_test_duels_open_id_idx') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.duels'::regclass
  AND tgname='runnit_duel_lifecycle_guard' AND tgenabled='O')
 THEN RAISE EXCEPTION 'Unexpected regional scale fixture'; END IF;
END
$index_guard$;
-- Reuse the discovery fixture's unique-host and timestamp technique.
INSERT INTO auth.users(id,email,raw_user_meta_data)
 SELECT md5('regional-scale-host-'||n)::uuid,'regional-scale-host-'||n||'@example.invalid',
 jsonb_build_object('display_name','Regional scale fixture '||n)
 FROM generate_series(1,4000) g(n);
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,location,max_distance_km,target_distance_m,status,created_at,expires_at)
 SELECT md5('regional-scale-duel-'||n)::uuid,md5('regional-scale-host-'||n)::uuid,
 ST_MakePoint(2+(n%40)*0.1,0)::geography,1,50,'open',
 now()-interval '10 minutes',now()+interval '50 minutes'
 FROM generate_series(1,4000) g(n);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
ANALYZE public.duels;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $scale_before$
DECLARE snap jsonb; started timestamptz; elapsed double precision; rep integer;
BEGIN
 IF (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>now())<>4995
 THEN RAISE EXCEPTION 'Regional scale population mismatch'; END IF;
 FOR rep IN 1..3 LOOP
  started:=clock_timestamp();
  snap:=runnit_test_regional_snapshot.read_snapshot(now());
  elapsed:=1000*extract(epoch FROM clock_timestamp()-started);
  IF jsonb_array_length(snap->'rows')<>500 OR snap->'truncated' IS DISTINCT FROM 'true'::jsonb
  THEN RAISE EXCEPTION 'Regional scale baseline mismatch'; END IF;
  RAISE NOTICE '[regional-index-scale] baseline sample=% ms=% bytes=%',rep,elapsed,octet_length(snap::text);
 END LOOP;
 PERFORM set_config('test.regional_scale_before',snap::text,true);
END
$scale_before$;
\echo [regional-index-scale-baseline-plan]
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now() ORDER BY id LIMIT 501;
RESET ROLE;
-- Candidate overlaps the PK's key but only indexes open rows; measure
-- before deciding whether the extra write/storage cost is justified.
CREATE INDEX runnit_test_duels_open_id_idx ON public.duels (id) WHERE status='open';
SELECT pg_relation_size('public.runnit_test_duels_open_id_idx') AS regional_candidate_bytes;
ANALYZE public.duels;
SET LOCAL ROLE authenticated;
DO $scale_after$
DECLARE snap jsonb; started timestamptz; elapsed double precision; rep integer;
BEGIN
 FOR rep IN 1..3 LOOP
  started:=clock_timestamp();
  snap:=runnit_test_regional_snapshot.read_snapshot(now());
  elapsed:=1000*extract(epoch FROM clock_timestamp()-started);
  IF snap IS DISTINCT FROM current_setting('test.regional_scale_before')::jsonb
  THEN RAISE EXCEPTION 'Regional index changed snapshot'; END IF;
  RAISE NOTICE '[regional-index-scale] candidate sample=% ms=% bytes=%',rep,elapsed,octet_length(snap::text);
 END LOOP;
END
$scale_after$;
\echo [regional-index-scale-candidate-plan]
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now() ORDER BY id LIMIT 501;
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
DO $scale_denied$
BEGIN
 IF EXISTS(SELECT 1 FROM public.duels WHERE status='open' AND expires_at>now())
 THEN RAISE EXCEPTION 'Regional index changed session RLS'; END IF;
 BEGIN
  PERFORM runnit_test_regional_snapshot.read_snapshot(now());
  RAISE EXCEPTION 'Regional indexed snapshot accepted mismatched session';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END
$scale_denied$;
RESET ROLE;
ROLLBACK TO SAVEPOINT regional_index_scale;
RELEASE SAVEPOINT regional_index_scale;
DO $scale_restored$
BEGIN
 IF to_regclass('public.runnit_test_duels_open_id_idx') IS NOT NULL
 OR (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>now())<>995
 OR EXISTS(SELECT 1 FROM auth.users WHERE id=md5('regional-scale-host-1')::uuid)
 THEN RAISE EXCEPTION 'Regional scale fixture rollback failed'; END IF;
END
$scale_restored$;
\echo [regional-index-scale] 4995 active events, exact snapshot parity, RLS and rollback verified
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
 IF to_regnamespace('runnit_test_regional_snapshot') IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 OR (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>now())<>995
 THEN RAISE EXCEPTION 'Private/regional cursor rollback failed'; END IF;
END
$restored$;
\echo [private-regional-cursor-summary] Ghost 150+100, finished 200+40, archive 150+100, regional 500+495, legacy/optional schema, RLS and rollback verified
