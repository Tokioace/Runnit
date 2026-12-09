-- Disposable CI only, after the combined schema rehearsal rolled back.
-- Historical fixture rows, not a bypass exercised through the client.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database() <> 'runnit_schema_test' OR current_user <> 'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR to_regprocedure('public.get_duel_history_pairs(uuid[])') IS NULL
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM auth.sessions)
 OR EXISTS(SELECT 1 FROM public.users) OR EXISTS(SELECT 1 FROM public.duels)
 OR EXISTS(SELECT 1 FROM public.duel_results) THEN
  RAISE EXCEPTION 'Fresh disposable schema rehearsal required';
 END IF;
END
$guard$;
BEGIN;
SET LOCAL statement_timeout = '30s';
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000051','history-host@example.invalid','{"display_name":"HistoryHost"}'),
 ('00000000-0000-4000-8000-000000000052','history-peer@example.invalid','{"display_name":"HistoryPeer"}'),
 ('00000000-0000-4000-8000-000000000053','history-outsider@example.invalid','{"display_name":"HistoryOutsider"}');
INSERT INTO auth.sessions(id,user_id,not_after) VALUES
 ('10000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000051',NULL),
 ('10000000-0000-4000-8000-000000000052','00000000-0000-4000-8000-000000000052',NULL),
 ('10000000-0000-4000-8000-000000000053','00000000-0000-4000-8000-000000000053',NULL);
-- Same historical fixture technique as test_stale_duel_cleanup.sql.
-- Only bypass the insert lifecycle trigger during seed; FK/unique checks stay on.
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT md5('history-load-'||n)::uuid,
 '00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000052',
 ST_GeogFromText('SRID=4326;POINT(0 0)'),1,
 (ARRAY[50,75,100])[1+(n%3)],'completed',
 now()-n*interval '1 day'-interval '2 hours',
 now()-n*interval '1 day'-interval '1 hour',
 now()-n*interval '1 day'-interval '119 minutes',
 now()-n*interval '1 day'-interval '118 minutes',true,true
 FROM generate_series(1,150) AS g(n);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,steps_count,step_length_m_avg,
 max_speed_mps,max_accel_mps2,distance_m,metrics_json,created_at)
 SELECT d.id,p.actor,
 (d.target_distance_m*120 + p.offset_ms + (row_number() OVER (PARTITION BY p.actor ORDER BY d.id))::integer),
 d.target_distance_m/2,2,9,4,d.target_distance_m,
 '{"verification":"unverified","motionCoverage":0.9,"motionSamples":300}'::jsonb,
 d.start_at+interval '20 seconds'+p.offset_ms*interval '1 millisecond'
 FROM public.duels d CROSS JOIN (VALUES
 ('00000000-0000-4000-8000-000000000051'::uuid,0),
 ('00000000-0000-4000-8000-000000000052'::uuid,500)
 ) AS p(actor,offset_ms);
DO $seed$
BEGIN
 IF (SELECT count(*) FROM public.duels WHERE status='completed')<>150
 OR (SELECT count(*) FROM public.duel_results)<>300
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.duels'::regclass
   AND tgname='runnit_duel_lifecycle_guard' AND tgenabled='O') THEN
  RAISE EXCEPTION 'Incomplete history benchmark fixture';
 END IF;
END
$seed$;
-- Setup-only mode is used by the independent-connection CI rehearsal.
-- The same guarded seed and snapshot definition are reused, not copied.
\if :{?snapshot_mvcc_setup}
\ir test_complete_statistics_snapshot.sql
COMMIT;
\else
ANALYZE public.duels;
ANALYZE public.duel_results;
ANALYZE public.users;
ANALYZE auth.sessions;
SELECT set_config('test.history_ids',(SELECT array_agg(id ORDER BY created_at DESC,id)::text FROM public.duels),true);
-- Record existing indexes, not an asserted query-plan choice.
SELECT tablename,indexname,indexdef FROM pg_indexes
 WHERE schemaname='public' AND tablename IN ('duels','duel_results') ORDER BY tablename,indexname;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $benchmark$
DECLARE
 ids uuid[]:=current_setting('test.history_ids')::uuid[];
 d uuid;
 rep integer;
 n integer;
 legacy_rows integer;
 batch_rows integer;
 started timestamptz;
 legacy_ms double precision;
 batch_ms double precision;
 legacy_samples double precision[]:=ARRAY[]::double precision[];
 batch_samples double precision[]:=ARRAY[]::double precision[];
 expected jsonb;
 actual jsonb;
 legacy_bytes bigint:=0;
 batch_bytes bigint;
 pair jsonb;
BEGIN
 -- Compare the projected canonical result RPC against the exact batch output.
 SELECT jsonb_agg(jsonb_build_object('duel_id',q.id,'results',q.results) ORDER BY q.id)
 INTO expected FROM (
  SELECT i.id,COALESCE((SELECT jsonb_agg(jsonb_build_object('user_id',r.user_id,
   'username',r.username,'time_ms',r.time_ms) ORDER BY r.created_at,r.user_id)
   FROM public.get_duel_results(i.id) r),'[]'::jsonb) AS results
  FROM unnest(ids) i(id)
 ) q;
 SELECT jsonb_agg(to_jsonb(b) ORDER BY b.duel_id) INTO actual
 FROM public.get_duel_history_pairs(ids) b;
 IF actual IS DISTINCT FROM expected OR jsonb_array_length(actual) IS DISTINCT FROM 150
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(actual) e(item) WHERE jsonb_array_length(e.item->'results')<>2) THEN
  RAISE EXCEPTION 'Full history batch differs from 150 canonical pair reads';
 END IF;
 -- JSON text size estimates, not HTTP bytes, compression or network timings.
 FOREACH d IN ARRAY ids LOOP
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.created_at,r.user_id),'[]'::jsonb)
   INTO pair FROM public.get_duel_results(d) r;
  legacy_bytes:=legacy_bytes+octet_length(pair::text);
 END LOOP;
 batch_bytes:=octet_length(actual::text);
 IF batch_bytes>=legacy_bytes THEN
  RAISE EXCEPTION 'Projected synthetic batch did not reduce JSON payload';
 END IF;
 -- Warm both paths during the checks above. Alternate the order to reduce
 -- systematic warm-cache bias. Count rows in both paths; no client network.
 FOR rep IN 1..5 LOOP
  IF rep%2=0 THEN
   started:=clock_timestamp();
   SELECT COALESCE(sum(jsonb_array_length(b.results)),0)::integer INTO batch_rows
    FROM public.get_duel_history_pairs(ids) b;
   batch_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  END IF;
  legacy_rows:=0;started:=clock_timestamp();
  FOREACH d IN ARRAY ids LOOP
   SELECT count(*)::integer INTO n FROM public.get_duel_results(d);
   legacy_rows:=legacy_rows+n;
  END LOOP;
  legacy_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  IF rep%2=1 THEN
   started:=clock_timestamp();
   SELECT COALESCE(sum(jsonb_array_length(b.results)),0)::integer INTO batch_rows
    FROM public.get_duel_history_pairs(ids) b;
   batch_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  END IF;
  IF legacy_rows<>300 OR batch_rows<>300 THEN RAISE EXCEPTION 'Incomplete timed read'; END IF;
  legacy_samples:=array_append(legacy_samples,legacy_ms);
  batch_samples:=array_append(batch_samples,batch_ms);
  RAISE NOTICE '[history-batch-benchmark] %',jsonb_build_object(
   'sample',rep,'duels',150,'rows',300,'legacy_sql_ms',legacy_ms,'batch_sql_ms',batch_ms);
 END LOOP;
 RAISE NOTICE '[history-batch-summary] %',jsonb_build_object(
  'duels',150,'rows',300,'samples',5,'legacy_rpc_count',150,'batch_rpc_count',1,
  'legacy_json_text_bytes',legacy_bytes,'batch_json_text_bytes',batch_bytes,
  'legacy_sql_median_ms',(SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x) FROM unnest(legacy_samples) a(x)),
  'batch_sql_median_ms',(SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x) FROM unnest(batch_samples) a(x)));
END
$benchmark$;
-- Actual outer SQL execution plans. The security-definer single RPC and
-- PL/pgSQL batch are opaque Function Scan nodes; do not infer inner plans.
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.get_duel_results((current_setting('test.history_ids')::uuid[])[1]);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.get_duel_history_pairs(current_setting('test.history_ids')::uuid[]);
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000053',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
DO $outsider$
BEGIN
 IF (SELECT count(*) FROM public.get_duel_history_pairs(current_setting('test.history_ids')::uuid[]))<>150
 OR EXISTS(SELECT 1 FROM public.get_duel_history_pairs(current_setting('test.history_ids')::uuid[]) b
    WHERE b.results IS DISTINCT FROM '[]'::jsonb) THEN
  RAISE EXCEPTION 'Outsider batch leaked results or cardinality';
 END IF;
END
$outsider$;
-- The empty batch is deliberately a session check, not an access probe
-- against another user's data. A successful empty list must still authorize.
DO $empty_live$
BEGIN
 IF (SELECT count(*) FROM public.get_duel_history_pairs(ARRAY[]::uuid[]))<>0 THEN
  RAISE EXCEPTION 'Live empty batch must return zero envelopes';
 END IF;
END
$empty_live$;
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $empty_mismatch$
BEGIN
 PERFORM * FROM public.get_duel_history_pairs(ARRAY[]::uuid[]);
 RAISE EXCEPTION 'Mismatched session accepted empty batch';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END
$empty_mismatch$;
SELECT set_config('test.session','10000000-0000-4000-8000-000000000099',true);
DO $empty_missing$
BEGIN
 PERFORM * FROM public.get_duel_history_pairs(ARRAY[]::uuid[]);
 RAISE EXCEPTION 'Missing session accepted empty batch';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END
$empty_missing$;
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
\echo [history-batch-live-session] empty live accepted, mismatched and missing sessions denied
RESET ROLE;
\ir test_complete_statistics_snapshot.sql
SELECT 'public.duel_results_owner_recent_idx'::regclass::oid AS owner_index_oid_before \gset
\ir test_history_owner_index.sql
\ir test_history_cursor.sql
SELECT 'public.duels_active_challenger_idx'::regclass::oid AS challenger_index_oid_before \gset
\ir test_discovery_recovery_indexes.sql
\ir test_private_regional_cursor.sql
\ir test_ranking_scale.sql
\ir test_ranking_eligibility_plan.sql
ROLLBACK;
SELECT ('public.duels_active_challenger_idx'::regclass::oid = :challenger_index_oid_before::oid) AS original_challenger_index_restored \gset
\if :original_challenger_index_restored
\else
  \echo Challenger index benchmark rollback failed
  SELECT 1/0;
\endif
DO $discovery_rollback$
BEGIN
 IF to_regclass('public.runnit_test_duels_open_location_gix') IS NOT NULL
 OR to_regclass('public.runnit_test_duels_active_challenger_idx') IS NOT NULL
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.duels)
 OR EXISTS(SELECT 1 FROM public.runner_ranking_regions) THEN
  RAISE EXCEPTION 'Discovery experiment rollback failed';
 END IF;
END
$discovery_rollback$;
SELECT ('public.duel_results_owner_recent_idx'::regclass::oid = :owner_index_oid_before::oid) AS original_owner_index_restored \gset
\if :original_owner_index_restored
\else
  \echo Owner index benchmark rollback failed
  SELECT 1/0;
\endif
\echo History batch synthetic 150-duel benchmark passed
\endif
