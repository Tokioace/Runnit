-- Disposable plan experiment, never installed in the release bundle.
-- Reuse exact eligibility predicates and share already joined pair data.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM runnit_private.beta_eligible_duels())<>5310
 OR (SELECT count(*) FROM public.duel_results)<>10620
 OR to_regprocedure('runnit_private.beta_eligible_pairs()') IS NOT NULL
 OR to_regprocedure('runnit_private.beta_eligible_performances()') IS NOT NULL
 THEN RAISE EXCEPTION 'Expected ranking scale fixture'; END IF;
END
$guard$;
SELECT md5(concat(pg_get_functiondef('runnit_private.beta_eligible_duels()'::regprocedure),
 pg_get_functiondef('runnit_private.replay_beta_elo()'::regprocedure),
 pg_get_functiondef('runnit_private.beta_record_scores(integer)'::regprocedure),
 pg_get_functiondef('public.list_beta_duel_leaderboard(integer,integer)'::regprocedure))) AS eligibility_definition_before \gset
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
 'legacy',(SELECT jsonb_agg(to_jsonb(r) ORDER BY rank_position) FROM public.list_beta_duel_leaderboard(NULL,100) r),
 'legacy_distances',(SELECT jsonb_agg(jsonb_build_object('distance',d.distance,'row',to_jsonb(r)) ORDER BY d.distance,r.rank_position)
   FROM (VALUES (50),(75),(100)) d(distance)
   CROSS JOIN LATERAL public.list_beta_duel_leaderboard(d.distance,100) r)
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
 original text;
 needle text;
 candidate text;
 body text;
BEGIN
 -- Reuse the exact existing eligibility predicate, changing only its projection.
 -- No alternate plausibility rules or assumption that there can be no third result.
 SELECT prosrc INTO STRICT body FROM pg_proc WHERE oid='runnit_private.beta_eligible_duels()'::regprocedure;
 needle:='SELECT d.id FROM public.duels d';
 candidate:='SELECT d.id,d.host_user_id,d.challenger_user_id,d.created_at,d.target_distance_m,
 a.time_ms,b.time_ms,a.created_at,b.created_at,a.max_speed_mps,b.max_speed_mps,
 a.max_accel_mps2,b.max_accel_mps2 FROM public.duels d';
 IF length(body)-length(replace(body,needle,''))<>length(needle)
 THEN RAISE EXCEPTION 'Exact eligibility projection not found once'; END IF;
 EXECUTE format($ddl$CREATE FUNCTION runnit_private.beta_eligible_pairs()
 RETURNS TABLE(duel_id uuid,host_id uuid,guest_id uuid,played_at timestamptz,race_distance integer,
 host_time integer,guest_time integer,host_created timestamptz,guest_created timestamptz,
 host_speed double precision,guest_speed double precision,host_accel double precision,guest_accel double precision)
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='pg_catalog' AS %L$ddl$,
 replace(body,needle,candidate));
END
$experiment$;
REVOKE ALL ON FUNCTION runnit_private.beta_eligible_pairs() FROM PUBLIC,anon,authenticated;
-- Retain the existing ID-only contract, now projected from the same pair source.
CREATE OR REPLACE FUNCTION runnit_private.beta_eligible_duels()
RETURNS TABLE(duel_id uuid) LANGUAGE sql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $ids$ SELECT p.duel_id FROM runnit_private.beta_eligible_pairs() p; $ids$;
-- Both record consumers reuse the same per-participant projection and win rule.
CREATE FUNCTION runnit_private.beta_eligible_performances()
RETURNS TABLE(duel_id uuid,played_at timestamptz,race_distance integer,player_id uuid,
 time_ms integer,max_speed_mps double precision,max_accel_mps2 double precision,win integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $rows$
 SELECT p.duel_id,p.played_at,p.race_distance,r.player_id,r.time_ms,r.speed,r.accel,
 CASE WHEN r.time_ms<r.other_time THEN 1 ELSE 0 END
 FROM runnit_private.beta_eligible_pairs() p
 CROSS JOIN LATERAL (VALUES
 (p.host_id,p.host_time,p.guest_time,p.host_speed,p.host_accel),
 (p.guest_id,p.guest_time,p.host_time,p.guest_speed,p.guest_accel)
 ) r(player_id,time_ms,other_time,speed,accel);
$rows$;
REVOKE ALL ON FUNCTION runnit_private.beta_eligible_performances() FROM PUBLIC,anon,authenticated;
DO $consumers$
DECLARE original text; needle text; candidate text;
BEGIN
 original:=pg_get_functiondef('runnit_private.replay_beta_elo()'::regprocedure);
 needle:=$old$    SELECT d.host_user_id AS host_id,d.challenger_user_id AS guest_id,a.time_ms AS host_time,b.time_ms AS guest_time
    FROM public.duels d
    JOIN public.duel_results a ON a.duel_id=d.id AND a.user_id=d.host_user_id
    JOIN public.duel_results b ON b.duel_id=d.id AND b.user_id=d.challenger_user_id
    JOIN public.users uh ON uh.id=d.host_user_id
    JOIN public.users ug ON ug.id=d.challenger_user_id
    JOIN runnit_private.beta_eligible_duels() eligible ON eligible.duel_id=d.id
    ORDER BY greatest(a.created_at,b.created_at),d.id
$old$;
 candidate:=$new$    SELECT e.host_id,e.guest_id,e.host_time,e.guest_time
    FROM runnit_private.beta_eligible_pairs() e
    JOIN public.users uh ON uh.id=e.host_id
    JOIN public.users ug ON ug.id=e.guest_id
    ORDER BY greatest(e.host_created,e.guest_created),e.duel_id
$new$;
 IF length(original)-length(replace(original,needle,''))<>length(needle)
 THEN RAISE EXCEPTION 'Exact source block not found once: runnit_private.replay_beta_elo()'; END IF;
 EXECUTE replace(original,needle,candidate);

 original:=pg_get_functiondef('runnit_private.beta_record_scores(integer)'::regprocedure);
 needle:=$old$  WITH race_rows AS (
    SELECT d.id AS duel_id,
           d.created_at AS played_at,
           d.target_distance_m AS race_distance,
           own.user_id AS player_id,
           own.time_ms,
           own.max_speed_mps,
           own.max_accel_mps2,
           CASE WHEN own.time_ms < rival.time_ms THEN 1 ELSE 0 END AS win
    FROM public.duels d
    JOIN public.duel_results own
      ON own.duel_id = d.id
      AND own.user_id IN (d.host_user_id, d.challenger_user_id)
    JOIN public.duel_results rival
      ON rival.duel_id = d.id AND rival.user_id <> own.user_id
      AND rival.user_id IN (d.host_user_id, d.challenger_user_id)
    JOIN runnit_private.beta_eligible_duels() eligible ON eligible.duel_id=d.id
  ),
$old$;
 candidate:=$new$  WITH race_rows AS (
    SELECT * FROM runnit_private.beta_eligible_performances()
  ),
$new$;
 IF length(original)-length(replace(original,needle,''))<>length(needle)
 THEN RAISE EXCEPTION 'Exact source block not found once: runnit_private.beta_record_scores(integer)'; END IF;
 EXECUTE replace(original,needle,candidate);

 original:=pg_get_functiondef('public.list_beta_duel_leaderboard(integer,integer)'::regprocedure);
 needle:=$old$  WITH paired AS (
    SELECT d.id FROM runnit_private.beta_eligible_duels() eligible
    JOIN public.duels d ON d.id=eligible.duel_id
    WHERE p_target_distance_m IS NULL OR d.target_distance_m=p_target_distance_m
  ),
  performances AS (
    SELECT own.user_id,own.duel_id,own.time_ms,
           CASE WHEN own.time_ms<other.time_ms THEN 1 ELSE 0 END AS win
    FROM paired p
    JOIN public.duel_results own ON own.duel_id=p.id
    JOIN public.duel_results other ON other.duel_id=p.id AND other.user_id<>own.user_id
  ),
$old$;
 candidate:=$new$  WITH performances AS (
    SELECT p.player_id AS user_id,p.duel_id,p.time_ms,p.win
    FROM runnit_private.beta_eligible_performances() p
    WHERE p_target_distance_m IS NULL OR p.race_distance=p_target_distance_m
  ),
$new$;
 IF length(original)-length(replace(original,needle,''))<>length(needle)
 THEN RAISE EXCEPTION 'Exact source block not found once: public.list_beta_duel_leaderboard(integer,integer)'; END IF;
 EXECUTE replace(original,needle,candidate);

 IF EXISTS(SELECT 1 FROM (VALUES
 ('runnit_private.beta_eligible_pairs()'),('runnit_private.beta_eligible_performances()'),
 ('runnit_private.beta_eligible_duels()'),('runnit_private.replay_beta_elo()'),
 ('runnit_private.beta_record_scores(integer)')) f(signature)
 WHERE has_function_privilege('anon',f.signature,'EXECUTE')
 OR has_function_privilege('authenticated',f.signature,'EXECUTE'))
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 THEN RAISE EXCEPTION 'Private ranking ACL changed'; END IF;
 IF (SELECT count(*) FROM runnit_private.beta_eligible_pairs())<>5310
 OR (SELECT count(*) FROM runnit_private.beta_eligible_performances())<>10620
 THEN RAISE EXCEPTION 'Pair projection cardinality changed'; END IF;
END
$consumers$;
\echo [eligibility-candidate] shared pair projection body, owner (ranking definer context)
SELECT 'EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON) '||prosrc
 FROM pg_proc WHERE oid='runnit_private.beta_eligible_pairs()'::regprocedure \gexec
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
SELECT (md5(concat(pg_get_functiondef('runnit_private.beta_eligible_duels()'::regprocedure),
 pg_get_functiondef('runnit_private.replay_beta_elo()'::regprocedure),
 pg_get_functiondef('runnit_private.beta_record_scores(integer)'::regprocedure),
 pg_get_functiondef('public.list_beta_duel_leaderboard(integer,integer)'::regprocedure)))=:'eligibility_definition_before'
 AND to_regprocedure('runnit_private.beta_eligible_pairs()') IS NULL
 AND to_regprocedure('runnit_private.beta_eligible_performances()') IS NULL
 AND (SELECT count(*) FROM public.duel_results)=10620
 AND to_regclass('pg_temp.ranking_eligibility_before') IS NULL) AS eligibility_experiment_restored \gset
\if :eligibility_experiment_restored
\else
 \echo Eligibility experiment rollback failed
 SELECT 1/0;
\endif
\echo [pair-projection-summary] private/public parity, invalid pairs, ACL and all original definitions restored
