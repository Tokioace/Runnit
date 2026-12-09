-- CI benchmark of the installed release candidate, inside the existing fixture transaction.
-- Rollback restores the original committed index and removes all synthetic rows.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database() <> 'runnit_schema_test' OR current_user <> 'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM public.duels) <> 150
 OR (SELECT count(*) FROM public.duel_results) <> 300
 OR to_regclass('public.duel_results_owner_recent_idx') IS NULL THEN
  RAISE EXCEPTION 'Expected disposable 150-pair fixture';
 END IF;
 -- Only drop the exact non-constraint index installed by the rehearsal, never an unknown index.
 IF NOT EXISTS (
  SELECT 1 FROM pg_index i
  WHERE i.indexrelid='public.duel_results_owner_recent_idx'::regclass
    AND i.indrelid='public.duel_results'::regclass AND i.indisvalid
    AND NOT i.indisunique AND i.indpred IS NULL
    AND pg_get_indexdef(i.indexrelid) =
      'CREATE INDEX duel_results_owner_recent_idx ON public.duel_results USING btree (user_id, created_at DESC)'
    AND NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conindid=i.indexrelid)
 ) THEN
  RAISE EXCEPTION 'Unexpected owner history index definition';
 END IF;
END
$guard$;
-- Recreate the no-index baseline in this transaction only, then reinstall the same candidate.
DROP INDEX public.duel_results_owner_recent_idx;
-- Extend the same synthetic population: 100 more owner races + 5000
-- races between the other two fixture participants. No new accounts.
-- Existing historical fixture technique: only the lifecycle insert trigger
-- is disabled while seeding, then restored before any reads.
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT md5('history-index-'||n)::uuid,
 CASE WHEN n<=100 THEN '00000000-0000-4000-8000-000000000051'::uuid
      ELSE '00000000-0000-4000-8000-000000000053'::uuid END,
 '00000000-0000-4000-8000-000000000052',
 ST_GeogFromText('SRID=4326;POINT(0 0)'),1,
 (ARRAY[50,75,100])[1+(n%3)],'completed',
 now()-(150+n)*interval '1 day'-interval '2 hours',
 now()-(150+n)*interval '1 day'-interval '1 hour',
 now()-(150+n)*interval '1 day'-interval '119 minutes',
 now()-(150+n)*interval '1 day'-interval '118 minutes',true,true
 FROM generate_series(1,5100) AS g(n);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,steps_count,step_length_m_avg,
 max_speed_mps,max_accel_mps2,distance_m,metrics_json,created_at)
 SELECT d.id,p.actor,d.target_distance_m*120+p.offset_ms,
 d.target_distance_m/2,2,9,4,d.target_distance_m,
 '{"verification":"unverified","motionCoverage":0.9,"motionSamples":300}'::jsonb,
 d.start_at+interval '20 seconds'+p.offset_ms*interval '1 millisecond'
 FROM public.duels d
 CROSS JOIN LATERAL (VALUES (d.host_user_id,0),(d.challenger_user_id,500)) p(actor,offset_ms)
 WHERE NOT EXISTS (SELECT 1 FROM public.duel_results r WHERE r.duel_id=d.id);
DO $seed$
BEGIN
 IF (SELECT count(*) FROM public.duels)<>5250
 OR (SELECT count(*) FROM public.duel_results)<>10500
 OR (SELECT count(*) FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051')<>250
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.duels'::regclass
 AND tgname='runnit_duel_lifecycle_guard' AND tgenabled='O') THEN
  RAISE EXCEPTION 'Incomplete owner-index fixture';
 END IF;
END
$seed$;
ANALYZE public.duel_results;
SELECT tablename,indexname,indexdef FROM pg_indexes
 WHERE schemaname='public' AND tablename IN ('duel_results','ghost_run_sessions','archived_personal_duel_times')
 ORDER BY tablename,indexname;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
-- Same projection/order/limit as useRunnerHistory, not an index-only surrogate.
SELECT set_config('test.owner_history_baseline',(
 SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC)::text FROM (
  SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json
  FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051'
  ORDER BY created_at DESC LIMIT 150
 ) r
),true) IS NOT NULL AS baseline_captured;
DO $baseline$
BEGIN
 IF jsonb_array_length(current_setting('test.owner_history_baseline')::jsonb)<>150
 OR (SELECT count(*) FROM public.duel_results)<>250
 OR EXISTS(SELECT 1 FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000053') THEN
  RAISE EXCEPTION 'Baseline history visibility or limit failed';
 END IF;
END
$baseline$;
\echo [owner-index-baseline] natural planner under authenticated
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json
 FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051'
 ORDER BY created_at DESC LIMIT 150;
RESET ROLE;
-- Reuse the exact reviewed candidate rather than duplicating index DDL.
\ir history_owner_recent_index.sql
SELECT pg_relation_size('public.duel_results_owner_recent_idx'::regclass) AS experiment_index_bytes;
SET LOCAL ROLE authenticated;
\echo [owner-index-candidate] natural planner under authenticated
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json
 FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051'
 ORDER BY created_at DESC LIMIT 150;
DO $compare$
DECLARE actual jsonb;
BEGIN
 SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC) INTO actual FROM (
  SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json
  FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051'
  ORDER BY created_at DESC LIMIT 150
 ) r;
 IF actual IS DISTINCT FROM current_setting('test.owner_history_baseline')::jsonb
 OR (SELECT count(*) FROM public.duel_results)<>250
 OR EXISTS(SELECT 1 FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000053') THEN
  RAISE EXCEPTION 'Candidate changed result order, values or authorization';
 END IF;
END
$compare$;
-- Same role with another valid session cannot read the target user's history.
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000053',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
DO $foreign$
BEGIN
 IF EXISTS(SELECT 1 FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000051')
 OR (SELECT count(*) FROM public.duel_results)<>5000 THEN
  RAISE EXCEPTION 'Cross-account index visibility violation';
 END IF;
END
$foreign$;
-- A mismatched session must continue to deny even the owner's rows.
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
DO $session$
BEGIN
 IF EXISTS(SELECT 1 FROM public.duel_results) THEN
  RAISE EXCEPTION 'Mismatched session exposed indexed rows';
 END IF;
END
$session$;
RESET ROLE;
-- Parent transaction restores the originally installed index and removes all synthetic rows.
\echo [owner-index-summary] 5250 duels, 10500 results, 250 owner results, limit 150, exact equality and RLS passed
