-- Disposable plan experiment, never installed in the release bundle.
-- Reuse the exact current function and replace only its correlated count.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM runnit_private.beta_eligible_duels())<>5310
 OR (SELECT count(*) FROM public.duel_results)<>10620
 THEN RAISE EXCEPTION 'Expected ranking scale fixture'; END IF;
END
$guard$;
SELECT md5(pg_get_functiondef('runnit_private.beta_eligible_duels()'::regprocedure)) AS eligibility_definition_before \gset
SAVEPOINT ranking_eligibility_experiment;
-- Negative controls use existing synthetic accounts. Only the lifecycle
-- insert trigger is disabled for historical seed timestamps.
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT md5('ranking-ineligible-'||n)::uuid,
 md5('discovery-host-121')::uuid,md5('discovery-host-122')::uuid,
 ST_GeogFromText('SRID=4326;POINT(0 0)'),1,50,'completed',
 now()-interval '2 hours',now()-interval '1 hour',now()-interval '119 minutes',
 now()-interval '118 minutes',true,true
 FROM generate_series(1,3) g(n);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
-- 1: missing rival; 2: implausibly fast host; 3: extra outsider result.
INSERT INTO public.duel_results(duel_id,user_id,time_ms,steps_count,step_length_m_avg,
 max_speed_mps,max_accel_mps2,distance_m,metrics_json,created_at)
 SELECT d.id,md5('discovery-host-'||p.actor)::uuid,p.ms,25,2,9,4,50,
 '{}'::jsonb,d.start_at+interval '20 seconds'
 FROM (VALUES (1,121,6000),(2,121,1000),(2,122,6500),
              (3,121,6000),(3,122,6500),(3,123,7000)) p(n,actor,ms)
 JOIN public.duels d ON d.id=md5('ranking-ineligible-'||p.n)::uuid;
DO $negative$
BEGIN
 IF (SELECT count(*) FROM public.duel_results)<>10626
 OR (SELECT count(*) FROM runnit_private.beta_eligible_duels())<>5310
 OR EXISTS(SELECT 1 FROM runnit_private.beta_eligible_duels()
   WHERE duel_id IN (SELECT md5('ranking-ineligible-'||n)::uuid FROM generate_series(1,3) g(n)))
 THEN RAISE EXCEPTION 'Invalid baseline negative controls'; END IF;
END
$negative$;
ANALYZE public.duels;
ANALYZE public.duel_results;
-- View is private to the disposable owner; it is only a comparison harness.
-- Capture all private eligible IDs, ratings/counters, six record aggregates
-- for all three distances, and the actual public ranking projections.
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000052',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000052',true);
CREATE TEMP VIEW ranking_eligibility_snapshot AS
SELECT jsonb_build_object(
 'eligible',(SELECT jsonb_agg(duel_id ORDER BY duel_id) FROM runnit_private.beta_eligible_duels()),
 'elo',(SELECT jsonb_agg(to_jsonb(r) ORDER BY player_id) FROM runnit_private.replay_beta_elo() r),
 'scores',(SELECT jsonb_agg(jsonb_build_object('distance',d.distance,'score',to_jsonb(s)) ORDER BY d.distance,s.player_id)
   FROM (VALUES (50),(75),(100)) d(distance)
   CROSS JOIN LATERAL runnit_private.beta_record_scores(d.distance) s),
 'global_elo',(SELECT jsonb_agg(to_jsonb(r) ORDER BY rank_position) FROM public.list_beta_runnit_elo(10) r),
 'city_elo',(SELECT jsonb_agg(to_jsonb(r) ORDER BY rank_position) FROM public.list_beta_runnit_regional_elo(10,'city','DE','osm:R:1') r),
 'global_records',(SELECT jsonb_agg(to_jsonb(r) ORDER BY rank_position) FROM public.list_beta_runnit_records('wins',50,100) r),
 'city_records',(SELECT jsonb_agg(to_jsonb(r) ORDER BY rank_position) FROM public.list_beta_runnit_regional_records('wins',50,10,'city','DE','osm:R:1') r),
 'legacy',(SELECT jsonb_agg(to_jsonb(r) ORDER BY rank_position) FROM public.list_beta_duel_leaderboard(NULL,100) r)
) AS snapshot;
CREATE TEMP TABLE ranking_eligibility_before AS SELECT snapshot FROM ranking_eligibility_snapshot;
\echo [eligibility-baseline] exact private SQL body, owner (ranking definer context)
SELECT 'EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) '||prosrc
 FROM pg_proc WHERE oid='runnit_private.beta_eligible_duels()'::regprocedure \gexec
SELECT set_config('test.actor','',true);
SELECT set_config('test.session','',true);
SET LOCAL ROLE anon;
\echo [eligibility-baseline] Elo
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) SELECT * FROM public.list_beta_runnit_elo(10);
\echo [eligibility-baseline] records
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) SELECT * FROM public.list_beta_runnit_records('wins',50,100);
\echo [eligibility-baseline] legacy
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) SELECT * FROM public.list_beta_duel_leaderboard(NULL,100);
RESET ROLE;
DO $experiment$
DECLARE
 original text:=pg_get_functiondef('runnit_private.beta_eligible_duels()'::regprocedure);
 needle text:='(SELECT count(*) FROM public.duel_results x WHERE x.duel_id=d.id)=2';
 candidate text:='d.id IN (SELECT x.duel_id FROM public.duel_results x GROUP BY x.duel_id HAVING count(*)=2)';
BEGIN
 -- Refuse drift or multiple replacements; do not clone any eligibility rules.
 IF length(original)-length(replace(original,needle,''))<>length(needle)
 THEN RAISE EXCEPTION 'Exact correlated count not found once; review plan experiment'; END IF;
 EXECUTE replace(original,needle,candidate);
 IF has_function_privilege('anon','runnit_private.beta_eligible_duels()','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.beta_eligible_duels()','EXECUTE')
 THEN RAISE EXCEPTION 'Private ranking ACL changed'; END IF;
END
$experiment$;
\echo [eligibility-candidate] exact private SQL body, owner (ranking definer context)
SELECT 'EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) '||prosrc
 FROM pg_proc WHERE oid='runnit_private.beta_eligible_duels()'::regprocedure \gexec
SET LOCAL ROLE anon;
\echo [eligibility-candidate] Elo
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) SELECT * FROM public.list_beta_runnit_elo(10);
\echo [eligibility-candidate] records
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) SELECT * FROM public.list_beta_runnit_records('wins',50,100);
\echo [eligibility-candidate] legacy
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) SELECT * FROM public.list_beta_duel_leaderboard(NULL,100);
DO $public$
BEGIN
 IF (SELECT count(*) FROM public.list_beta_runnit_elo(10))<>10
 OR (SELECT count(*) FROM public.list_beta_runnit_records('wins',50,100))<>100
 OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(10,'country','GR'))
 OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_records('wins',50,10,'country','GR'))
 THEN RAISE EXCEPTION 'Candidate changed guest limits or privacy'; END IF;
END
$public$;
RESET ROLE;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000052',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000052',true);
DO $parity$
BEGIN
 IF (SELECT snapshot FROM ranking_eligibility_snapshot)
 IS DISTINCT FROM (SELECT snapshot FROM ranking_eligibility_before)
 THEN RAISE EXCEPTION 'Candidate changed eligibility, rating, metrics or visible ranking'; END IF;
 IF (SELECT count(*) FROM runnit_private.beta_eligible_duels())<>5310
 OR EXISTS(SELECT 1 FROM runnit_private.beta_eligible_duels()
 WHERE duel_id IN (SELECT md5('ranking-ineligible-'||n)::uuid FROM generate_series(1,3) g(n)))
 THEN RAISE EXCEPTION 'Candidate admitted invalid pair'; END IF;
END
$parity$;
ROLLBACK TO SAVEPOINT ranking_eligibility_experiment;
RELEASE SAVEPOINT ranking_eligibility_experiment;
SELECT (md5(pg_get_functiondef('runnit_private.beta_eligible_duels()'::regprocedure))=:'eligibility_definition_before'
 AND (SELECT count(*) FROM public.duel_results)=10620
 AND to_regclass('pg_temp.ranking_eligibility_before') IS NULL) AS eligibility_experiment_restored \gset
\if :eligibility_experiment_restored
\else
 \echo Eligibility experiment rollback failed
 SELECT 1/0;
\endif
\echo [eligibility-plan-summary] private and public output parity, invalid pairs, ACL and original definition restored
