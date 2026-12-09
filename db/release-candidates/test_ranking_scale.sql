-- Disposable CI only, inside the existing scaled history/discovery transaction.
-- Measure current public RPCs; no ranking formula, eligibility or runtime change.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM public.duels WHERE status='completed')<>5250
 OR (SELECT count(*) FROM public.duel_results)<>10500
 OR (SELECT count(*) FROM auth.users)<>1203
 OR EXISTS(SELECT 1 FROM public.runner_ranking_regions)
 THEN RAISE EXCEPTION 'Expected scaled disposable discovery fixture'; END IF;
END
$guard$;
-- Reuse 120 existing synthetic discovery accounts, rather than provisioning
-- more accounts. Add 60 distinct completed pairs to cross the 100-player cap.
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT md5('ranking-load-'||n)::uuid,
 md5('discovery-host-'||(2*n-1))::uuid,md5('discovery-host-'||(2*n))::uuid,
 ST_GeogFromText('SRID=4326;POINT(0 0)'),1,50,'completed',
 now()-n*interval '1 minute'-interval '2 hours',
 now()-n*interval '1 minute'-interval '1 hour',
 now()-n*interval '1 minute'-interval '119 minutes',
 now()-n*interval '1 minute'-interval '118 minutes',true,true
 FROM generate_series(1,60) g(n);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,steps_count,step_length_m_avg,
 max_speed_mps,max_accel_mps2,distance_m,metrics_json,created_at)
 SELECT d.id,p.actor,6000+p.offset_ms,25,2,9,4,50,
 '{"verification":"unverified","motionCoverage":0.9,"motionSamples":300}'::jsonb,
 d.start_at+interval '20 seconds'+p.offset_ms*interval '1 millisecond'
 FROM generate_series(1,60) g(n)
 JOIN public.duels d ON d.id=md5('ranking-load-'||n)::uuid
 CROSS JOIN LATERAL (VALUES (d.host_user_id,0),(d.challenger_user_id,500)) p(actor,offset_ms);
-- All eligible participants except one opt in. The opted-out runner is the
-- only member of a separate country, so an empty result is a privacy control.
UPDATE public.users u SET leaderboard_opt_in=(u.id<>md5('discovery-host-120')::uuid)
 WHERE EXISTS(SELECT 1 FROM public.duel_results r WHERE r.user_id=u.id);
INSERT INTO public.runner_ranking_regions(user_id,country_code,city_id,city_name)
 SELECT u.id,
 CASE WHEN u.id=md5('discovery-host-120')::uuid THEN 'GR' ELSE 'DE' END,
 CASE WHEN u.id=md5('discovery-host-120')::uuid THEN 'osm:R:2' ELSE 'osm:R:1' END,
 CASE WHEN u.id=md5('discovery-host-120')::uuid THEN 'Private fixture' ELSE 'Scale fixture' END
 FROM public.users u WHERE EXISTS(SELECT 1 FROM public.duel_results r WHERE r.user_id=u.id);
DO $seed$
BEGIN
 IF (SELECT count(*) FROM runnit_private.beta_eligible_duels())<>5310
 OR (SELECT count(*) FROM public.duel_results)<>10620
 OR (SELECT count(*) FROM public.users WHERE leaderboard_opt_in)<>122
 OR (SELECT count(*) FROM public.runner_ranking_regions)<>123
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.duels'::regclass
 AND tgname='runnit_duel_lifecycle_guard' AND tgenabled='O')
 THEN RAISE EXCEPTION 'Incomplete ranking scale fixture'; END IF;
END
$seed$;
ANALYZE public.duels;
ANALYZE public.duel_results;
ANALYZE public.users;
ANALYZE public.runner_ranking_regions;
SELECT set_config('test.actor','',true);
SELECT set_config('test.session','',true);
SET LOCAL ROLE anon;
-- Outer RPC plans include actual execution/buffers, not internal join plans.
-- Compare the same RPC at two output limits; do not assert timing thresholds.
\echo [ranking-scale] global Elo top 10
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.list_beta_runnit_elo(10);
\echo [ranking-scale] global Elo top 100
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.list_beta_runnit_elo(100);
\echo [ranking-scale] regional city Elo top 10
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.list_beta_runnit_regional_elo(10,'city','DE','osm:R:1');
\echo [ranking-scale] global records top 100
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.list_beta_runnit_records('wins',50,100);
\echo [ranking-scale] regional city records top 10
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.list_beta_runnit_regional_records('wins',50,10,'city','DE','osm:R:1');
\echo [ranking-scale] legacy ladder top 100
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.list_beta_duel_leaderboard(NULL,100);
DO $caps$
BEGIN
 IF (SELECT count(*) FROM public.list_beta_runnit_elo(100))<>100
 OR (SELECT count(*) FROM public.list_beta_duel_leaderboard(NULL,100))<>100
 OR (SELECT count(*) FROM public.list_beta_runnit_records('wins',50,100))<>100
 OR (SELECT count(*) FROM public.list_beta_runnit_regional_elo(10,'city','DE','osm:R:1'))<>10
 OR (SELECT count(*) FROM public.list_beta_runnit_regional_records('wins',50,10,'city','DE','osm:R:1'))<>10
 OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(10,'country','GR'))
 OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_records('wins',50,10,'country','GR'))
 OR EXISTS(
  (SELECT * FROM public.list_beta_runnit_elo(10)
   EXCEPT SELECT * FROM public.list_beta_runnit_regional_elo(10,'city','DE','osm:R:1'))
  UNION ALL
  (SELECT * FROM public.list_beta_runnit_regional_elo(10,'city','DE','osm:R:1')
   EXCEPT SELECT * FROM public.list_beta_runnit_elo(10))
 )
 OR EXISTS(
  (SELECT * FROM public.list_beta_runnit_records('wins',50,10)
   EXCEPT SELECT * FROM public.list_beta_runnit_regional_records('wins',50,10,'city','DE','osm:R:1'))
  UNION ALL
  (SELECT * FROM public.list_beta_runnit_regional_records('wins',50,10,'city','DE','osm:R:1')
   EXCEPT SELECT * FROM public.list_beta_runnit_records('wins',50,10))
 )
 THEN RAISE EXCEPTION 'Ranking cap, global/regional parity or opt-out contract failed'; END IF;
END
$caps$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000052',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000052',true);
DO $self$
BEGIN
 IF (SELECT count(*) FROM public.list_beta_runnit_elo(10))<>11
 OR NOT EXISTS(SELECT 1 FROM public.list_beta_runnit_elo(10) WHERE user_id=auth.uid() AND rank_position>10)
 OR (SELECT count(*) FROM public.list_beta_runnit_regional_elo(10,'city','DE','osm:R:1'))<>11
 OR NOT EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(10,'city','DE','osm:R:1') WHERE user_id=auth.uid() AND rank_position>10)
 OR (SELECT count(*) FROM public.list_beta_runnit_regional_records('wins',50,10,'city','DE','osm:R:1'))<>11
 OR NOT EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_records('wins',50,10,'city','DE','osm:R:1') WHERE user_id=auth.uid() AND rank_position>10)
 THEN RAISE EXCEPTION 'Own rank outside top ten lost'; END IF;
END
$self$;
RESET ROLE;
\echo [ranking-scale-summary] 5310 eligible duels, 123 participants, 122 opted in; output caps, own rank, regional parity and opt-out verified
