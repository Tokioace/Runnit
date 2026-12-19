-- Run ONLY in a disposable empty PostgreSQL database using psql.
-- psql -X -v ON_ERROR_STOP=1 -f db/release-candidates/test_duel_result_guard.sql
-- The fixture intentionally uses a simplified schema, not production data.
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('test.actor',true),'')::uuid
$$;
CREATE TABLE public.duels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), host_user_id uuid, challenger_user_id uuid,
  target_distance_m integer DEFAULT 100, start_at timestamptz, status text DEFAULT 'open',
  location text, max_distance_km integer, created_at timestamptz DEFAULT now(),
  expires_at timestamptz DEFAULT (now()+interval '1 hour'), matched_at timestamptz,
  host_ready boolean DEFAULT false, challenger_ready boolean DEFAULT false
);
CREATE TABLE public.duel_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  duel_id uuid, user_id uuid, time_ms integer NOT NULL, steps_count integer,
  step_length_m_avg double precision, max_speed_mps double precision,
  max_accel_mps2 double precision, distance_m double precision, metrics_json jsonb,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.users (id uuid PRIMARY KEY, username text, leaderboard_opt_in boolean DEFAULT false);
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duel_results ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
GRANT INSERT ON public.duels TO authenticated;
CREATE POLICY host_insert ON public.duels FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = host_user_id AND status = 'open');
-- Model historical column ACLs to verify that table-level REVOKE clears
-- the corresponding grants for all named roles. Synthetic, not hosted ACLs.
GRANT INSERT (time_ms), UPDATE (time_ms) ON public.duel_results TO authenticated;
GRANT INSERT (user_id) ON public.duel_results TO PUBLIC;
GRANT UPDATE (metrics_json) ON public.duel_results TO anon;
GRANT UPDATE (start_at) ON public.duels TO authenticated;
GRANT UPDATE (host_ready) ON public.duels TO PUBLIC;
GRANT UPDATE (challenger_ready) ON public.duels TO anon;
\ir duel_result_guard.sql
\ir beta_ranking_guard.sql

INSERT INTO public.duels(id,host_user_id,challenger_user_id,target_distance_m,start_at,status) VALUES
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012',50,statement_timestamp()-interval '20 seconds','matched'),
 ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012',100,statement_timestamp()+interval '20 seconds','matched');
-- Check real role permissions, not just the function owner's privileges.
SET LOCAL ROLE anon;
DO $anon$
BEGIN
  BEGIN
    PERFORM public.submit_duel_result('00000000-0000-4000-8000-000000000001',6000);
    RAISE EXCEPTION 'anonymous caller accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$anon$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $direct$
BEGIN
  BEGIN
    PERFORM runnit_private.submit_duel_result_core('00000000-0000-4000-8000-000000000001',6000,NULL,NULL,NULL,NULL,NULL,NULL);
    RAISE EXCEPTION 'Direct private core call accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.duel_results(time_ms) VALUES (1);
    RAISE EXCEPTION 'direct authenticated insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
  VALUES ('00000000-0000-4000-8000-000000000011','fixture-point',1,50,'open');
  BEGIN
    INSERT INTO public.duels(host_user_id,start_at) VALUES
      ('00000000-0000-4000-8000-000000000011',statement_timestamp()-interval '30 seconds');
    RAISE EXCEPTION 'client supplied start clock accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.duels(host_user_id,host_ready) VALUES
      ('00000000-0000-4000-8000-000000000011',true);
    RAISE EXCEPTION 'client supplied ready flag accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('test.actor','',true);
  BEGIN
    PERFORM public.submit_duel_result('00000000-0000-4000-8000-000000000001',6000);
    RAISE EXCEPTION 'missing identity accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$direct$;
RESET ROLE;
DO $test$
DECLARE
  d uuid := '00000000-0000-4000-8000-000000000001';
  r public.duel_results;
BEGIN
  IF has_function_privilege('anon','public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'anonymous execute is permitted';
  END IF;
  IF has_table_privilege('authenticated','public.duel_results','INSERT,UPDATE,DELETE')
 OR has_any_column_privilege('authenticated','public.duel_results','INSERT,UPDATE')
 OR has_any_column_privilege('anon','public.duel_results','INSERT,UPDATE')
 OR has_any_column_privilege('anon','public.duels','UPDATE')
 OR has_table_privilege('authenticated','public.duels','UPDATE')
 OR NOT has_column_privilege('authenticated','public.duels','status','UPDATE')
 OR EXISTS (SELECT 1 FROM pg_attribute c
   WHERE c.attrelid='public.duels'::regclass AND c.attnum>0 AND NOT c.attisdropped
     AND c.attname<>'status'
     AND has_column_privilege('authenticated',c.attrelid,c.attnum,'UPDATE')) THEN
    RAISE EXCEPTION 'direct result insert is permitted';
  END IF;
  PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000013',true);
  BEGIN
    PERFORM public.submit_duel_result(d,6000);
    RAISE EXCEPTION 'outsider accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
  BEGIN
    PERFORM public.submit_duel_result(d,1);
    RAISE EXCEPTION 'impossible time accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.submit_duel_result(d,1000000);
    RAISE EXCEPTION 'future finish accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.submit_duel_result('00000000-0000-4000-8000-000000000002',8000);
    RAISE EXCEPTION 'prestart finish accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  r := public.submit_duel_result(d,6000,0,100,'NaN'::double precision,'Infinity'::double precision,51,
    '{"samplesUsed":7,"latitude":12.34,"verification":"verified","measurement":"gps-displacement-v1","stepCounterVersion":"live-peak-sprint-v1","avgAccuracyM":3,"motionEvidence":"consistent","motionCoverage":0.9,"motionSamples":400,"motionGapCount":0,"sprintCadenceSpm":220,"motionRaw":[1,2,3]}'::jsonb);
  IF r.time_ms IS DISTINCT FROM 6000 OR r.steps_count IS DISTINCT FROM 0
     OR r.step_length_m_avg IS NOT NULL OR r.max_speed_mps IS NOT NULL OR r.max_accel_mps2 IS NOT NULL
     OR r.metrics_json IS DISTINCT FROM '{"samplesUsed":7,"verification":"unverified","measurement":"gps-displacement-v1","stepCounterVersion":"live-peak-sprint-v1","avgAccuracyM":3,"motionEvidence":"consistent","motionCoverage":0.9,"motionSamples":400,"motionGapCount":0,"sprintCadenceSpm":220}'::jsonb THEN
    RAISE EXCEPTION 'optional diagnostic sanitization failed';
  END IF;
  IF (SELECT status FROM public.duels WHERE id=d) IS DISTINCT FROM 'matched' THEN
    RAISE EXCEPTION 'completed prematurely';
  END IF;
  r := public.submit_duel_result(d,7000);
  IF r.time_ms IS DISTINCT FROM 6000 THEN RAISE EXCEPTION 'retry overwrote result'; END IF;
  PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000012',true);
  r := public.submit_duel_result(d,6500,NULL,NULL,NULL,NULL,NULL,'{"stepCounterVersion":"unknown-version"}'::jsonb);
  IF r.metrics_json ? 'stepCounterVersion' THEN RAISE EXCEPTION 'unknown step counter version accepted'; END IF;
  IF r.time_ms IS DISTINCT FROM 6500 OR
     (SELECT status FROM public.duels WHERE id=d) IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'two-player completion failed';
  END IF;
END
$test$;
-- Invoke the RPC with real authenticated privileges on a separate duel.
INSERT INTO public.duels(id,host_user_id,challenger_user_id,target_distance_m,start_at,status) VALUES
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012',60,statement_timestamp()-interval '30 seconds','matched');
SET LOCAL ROLE authenticated;
DO $role_test$
DECLARE r public.duel_results;
BEGIN
  PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
  r := public.submit_duel_result('00000000-0000-4000-8000-000000000003',9000);
  IF r.time_ms IS DISTINCT FROM 9000 OR r.id IS NULL THEN
    RAISE EXCEPTION 'authenticated RPC failed';
  END IF;
END
$role_test$;
RESET ROLE;

-- Direct authenticated RPC calls must not bypass diagnostic consistency.
DO $motion_consistency$
DECLARE
  host uuid := '00000000-0000-4000-8000-000000000011';
  guest uuid := '00000000-0000-4000-8000-000000000012';
  d uuid; r public.duel_results; evidence jsonb; expected_steps integer;
BEGIN
 FOR evidence IN SELECT value FROM jsonb_array_elements('[
  {"motionSamples":0,"motionCoverage":1,"motionGapCount":0,"motionEvidence":"consistent","sprintCadenceSpm":220},
  {"motionSamples":9,"motionCoverage":1,"motionGapCount":0,"motionEvidence":"consistent","sprintCadenceSpm":220},
  {"motionSamples":100,"motionCoverage":0.69,"motionGapCount":0,"motionEvidence":"uncertain","sprintCadenceSpm":220},
  {"motionSamples":100,"motionCoverage":0.9,"motionGapCount":1,"motionEvidence":"consistent","sprintCadenceSpm":220},
  {"motionSamples":100,"motionCoverage":0.9,"motionGapCount":0,"motionEvidence":"incomplete","sprintCadenceSpm":220}
 ]'::jsonb) LOOP
  INSERT INTO public.duels(host_user_id,challenger_user_id,target_distance_m,start_at,status)
  VALUES(host,guest,50,statement_timestamp()-interval '30 seconds','matched') RETURNING id INTO d;
  PERFORM set_config('test.actor',host::text,true);
  r := public.submit_duel_result(d,6000,25,2,8,4,51,evidence);
  expected_steps := CASE WHEN evidence->'motionSamples' = '0'::jsonb THEN NULL ELSE 25 END;
  IF r.time_ms IS DISTINCT FROM 6000 OR r.steps_count IS DISTINCT FROM expected_steps
     OR r.step_length_m_avg IS NOT NULL OR r.metrics_json->>'motionEvidence' IS DISTINCT FROM 'incomplete'
     OR r.metrics_json ? 'sprintCadenceSpm' OR r.metrics_json->>'verification' IS DISTINCT FROM 'unverified'
     OR r.max_speed_mps IS DISTINCT FROM 8::double precision OR r.distance_m IS DISTINCT FROM 51::double precision
  THEN RAISE EXCEPTION 'Contradictory motion summary survived: %',evidence; END IF;
 END LOOP;
 INSERT INTO public.duels(host_user_id,challenger_user_id,target_distance_m,start_at,status)
 VALUES(host,guest,50,statement_timestamp()-interval '30 seconds','matched') RETURNING id INTO d;
 r := public.submit_duel_result(d,6000,25,2,8,4,51,
   '{"samplesUsed":7.5,"rejectedSamples":"2","staleFixes":1,"motionSamples":3.5,"motionGapCount":{},"motionCoverage":0.9}'::jsonb);
 IF r.time_ms IS DISTINCT FROM 6000 OR r.steps_count IS DISTINCT FROM 25
 OR r.step_length_m_avg IS DISTINCT FROM 2::double precision
 OR r.metrics_json IS DISTINCT FROM '{"staleFixes":1,"motionCoverage":0.9,"verification":"unverified"}'::jsonb
 THEN RAISE EXCEPTION 'Malformed optional counts not safely discarded'; END IF;
 -- Legacy records without motion metadata are not newly disqualified.
 INSERT INTO public.duels(host_user_id,challenger_user_id,target_distance_m,start_at,status)
 VALUES(host,guest,50,statement_timestamp()-interval '30 seconds','matched') RETURNING id INTO d;
 r := public.submit_duel_result(d,6000,25,2);
 IF r.steps_count IS DISTINCT FROM 25 OR r.step_length_m_avg IS DISTINCT FROM 2::double precision
 OR r.metrics_json IS DISTINCT FROM '{"verification":"unverified"}'::jsonb
 THEN RAISE EXCEPTION 'Legacy measurement compatibility broken'; END IF;
END
$motion_consistency$;

-- A stale matched row must not create a new result for a retired
-- target. Retry of an existing result remains owner-scoped and exact.
SAVEPOINT retired_finish;
DO $retired_finish$
DECLARE
 host uuid:='00000000-0000-4000-8000-000000000011';
 guest uuid:='00000000-0000-4000-8000-000000000012';
 race uuid; original uuid; receipt public.duel_results;
BEGIN
 INSERT INTO public.duels(host_user_id,challenger_user_id,target_distance_m,start_at,status)
 VALUES(host,guest,75,statement_timestamp()-interval '30 seconds','matched') RETURNING id INTO race;
 INSERT INTO public.duel_results(duel_id,user_id,time_ms) VALUES(race,host,12340) RETURNING id INTO original;
 PERFORM set_config('test.actor',host::text,true);
 receipt:=public.submit_duel_result(race,11100);
 IF receipt.id IS DISTINCT FROM original OR receipt.time_ms IS DISTINCT FROM 12340
 THEN RAISE EXCEPTION 'Lost original finish'; END IF;
 PERFORM set_config('test.actor',guest::text,true);
 BEGIN
  PERFORM public.submit_duel_result(race,11100);
  RAISE EXCEPTION 'Retired distance accepted a new result';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM<>'Invalid race distance' THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM public.duel_results WHERE duel_id=race)<>1
 OR (SELECT status FROM public.duels WHERE id=race) IS DISTINCT FROM 'matched'
 THEN RAISE EXCEPTION 'Retired race changed on retry'; END IF;
END
$retired_finish$;
ROLLBACK TO SAVEPOINT retired_finish;
RELEASE SAVEPOINT retired_finish;

-- Simulate delayed cleanup with matched rows on both sides of the existing
-- four-hour boundary. Seed inside the same statement for exact cutoff tests.
DO $recovery_deadline$
DECLARE
  boundary timestamptz := statement_timestamp()-interval '4 hours';
  host uuid := '00000000-0000-4000-8000-000000000011';
  guest uuid := '00000000-0000-4000-8000-000000000012';
  before_id uuid := '00000000-0000-4000-8000-000000000031';
  exact_id uuid := '00000000-0000-4000-8000-000000000032';
  late_id uuid := '00000000-0000-4000-8000-000000000033';
  prior_id uuid := '00000000-0000-4000-8000-000000000034';
  d uuid; r public.duel_results; original_id uuid;
BEGIN
 INSERT INTO public.duels(id,host_user_id,challenger_user_id,target_distance_m,start_at,status) VALUES
  (before_id,host,guest,50,boundary+interval '1 millisecond','matched'),
  (exact_id,host,guest,50,boundary,'matched'),
  (late_id,host,guest,50,boundary-interval '1 millisecond','matched'),
  (prior_id,host,guest,50,boundary-interval '1 minute','matched');
 -- Historical first finish predates expiry. Do not lose it if its response
 -- was lost and the athlete repeats the RPC after the deadline.
 INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 VALUES(prior_id,host,6500,boundary+interval '1 minute') RETURNING id INTO original_id;
 PERFORM set_config('test.actor',host::text,true);
 r := public.submit_duel_result(before_id,6000);
 IF r.time_ms IS DISTINCT FROM 6000 THEN RAISE EXCEPTION 'Pre-cutoff finish denied'; END IF;
 FOREACH d IN ARRAY ARRAY[exact_id,late_id] LOOP
  BEGIN
   PERFORM public.submit_duel_result(d,6000);
   RAISE EXCEPTION 'Expired first finish accepted: %',d;
  EXCEPTION WHEN check_violation THEN
   IF SQLERRM <> 'Duel finish recovery window expired' THEN RAISE; END IF;
  END;
 END LOOP;
 r := public.submit_duel_result(prior_id,7000);
 IF r.id IS DISTINCT FROM original_id OR r.time_ms IS DISTINCT FROM 6500 THEN
  RAISE EXCEPTION 'Expired retry did not preserve original finish';
 END IF;
 PERFORM set_config('test.actor',guest::text,true);
 BEGIN
  PERFORM public.submit_duel_result(prior_id,6000);
  RAISE EXCEPTION 'Expired opponent first finish accepted';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM <> 'Duel finish recovery window expired' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM public.duel_results WHERE duel_id IN (exact_id,late_id))
 OR (SELECT count(*) FROM public.duel_results WHERE duel_id=prior_id)<>1
 OR EXISTS(SELECT 1 FROM public.duels WHERE id IN (before_id,exact_id,late_id,prior_id) AND status<>'matched')
 THEN RAISE EXCEPTION 'Expired request mutated result or lifecycle'; END IF;
END
$recovery_deadline$;
-- Exercise the same expiry denial through actual client role privileges.
SET LOCAL ROLE authenticated;
DO $recovery_role$
BEGIN
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
 BEGIN
  PERFORM public.submit_duel_result('00000000-0000-4000-8000-000000000033',6000);
  RAISE EXCEPTION 'Authenticated expired submission accepted';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM <> 'Duel finish recovery window expired' THEN RAISE; END IF;
 END;
 IF (public.submit_duel_result('00000000-0000-4000-8000-000000000034',7000)).time_ms IS DISTINCT FROM 6500 THEN
  RAISE EXCEPTION 'Authenticated expired retry failed';
 END IF;
END
$recovery_role$;
RESET ROLE;

-- Synthetic historical rows deliberately bypass the submission guard as the
-- fixture owner. They represent legacy / imported untrusted records.
INSERT INTO public.users(id,username,leaderboard_opt_in) VALUES
 ('00000000-0000-4000-8000-000000000011','Alpha',true),
 ('00000000-0000-4000-8000-000000000012','Private',false),
 ('00000000-0000-4000-8000-000000000013','Beta',true);
INSERT INTO public.duels(id,host_user_id,challenger_user_id,target_distance_m,start_at,status) VALUES
 ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000013',50,now()-interval '30 seconds','completed'),
 ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000013',50,now()-interval '30 seconds','completed'),
 ('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000013',100,now()-interval '5 seconds','completed'),
 ('00000000-0000-4000-8000-000000000024','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000013',50,NULL,'completed'),
 ('00000000-0000-4000-8000-000000000025','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000013',500,now()-interval '100 seconds','completed'),
 ('00000000-0000-4000-8000-000000000026','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000013',50,now()-interval '30 seconds','completed');
INSERT INTO public.duel_results(duel_id,user_id,time_ms,max_speed_mps,max_accel_mps2,metrics_json) VALUES
 ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000011',5000,9,12,'{"verification":"unverified"}'),
 ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000013',5500,8,10,NULL),
 ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000011',1,1000,1000,'{"verification":"verified"}'),
 ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000013',6000,9,11,NULL),
 ('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000011',9000,9,11,NULL),
 ('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000013',9500,9,11,NULL),
 ('00000000-0000-4000-8000-000000000024','00000000-0000-4000-8000-000000000011',6000,9,11,NULL),
 ('00000000-0000-4000-8000-000000000024','00000000-0000-4000-8000-000000000013',6500,9,11,NULL),
 ('00000000-0000-4000-8000-000000000025','00000000-0000-4000-8000-000000000011',50000,9,11,NULL),
 ('00000000-0000-4000-8000-000000000025','00000000-0000-4000-8000-000000000013',60000,9,11,NULL),
 ('00000000-0000-4000-8000-000000000026','00000000-0000-4000-8000-000000000011',5500,1000,1000,NULL),
 ('00000000-0000-4000-8000-000000000026','00000000-0000-4000-8000-000000000013',5600,'NaN'::double precision,'Infinity'::double precision,NULL);

SET LOCAL ROLE anon;
DO $ranking$
DECLARE r record; metric text;
BEGIN
  IF (SELECT count(*) FROM public.list_beta_duel_leaderboard(NULL,100)) <> 2 THEN
    RAISE EXCEPTION 'opt-in ranking visibility changed';
  END IF;
  SELECT * INTO r FROM public.list_beta_duel_leaderboard(50,100)
    WHERE username='Alpha';
  IF r.best_time_ms IS DISTINCT FROM 5000 OR r.races_count IS DISTINCT FROM 3
     OR r.wins_count IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'ladder allowed invalid pair or discarded valid pair';
  END IF;
  IF EXISTS (SELECT 1 FROM public.list_beta_duel_leaderboard(100,100)) THEN
    RAISE EXCEPTION 'impossible server elapsed time accepted';
  END IF;
  FOREACH metric IN ARRAY ARRAY['times','speed','acceleration','wins','streak','duels'] LOOP
    SELECT * INTO r FROM public.list_beta_runnit_records(metric,50,100)
      WHERE username='Alpha';
    IF r.races_count IS DISTINCT FROM 3 OR r.wins_count IS DISTINCT FROM 3 THEN
      RAISE EXCEPTION 'record category contains invalid duel: %', metric;
    END IF;
    IF r.metric_value IS DISTINCT FROM (CASE metric WHEN 'times' THEN 5000
      WHEN 'speed' THEN 9 WHEN 'acceleration' THEN 12 ELSE 3 END)::double precision THEN
      RAISE EXCEPTION 'unexpected record value for %', metric;
    END IF;
    IF EXISTS (SELECT 1 FROM public.list_beta_runnit_records(metric,50,100) WHERE username='Private') THEN
      RAISE EXCEPTION 'private user leaked';
    END IF;
  END LOOP;
  SELECT * INTO r FROM public.list_beta_runnit_records('speed',50,100) WHERE username='Beta';
  IF r.metric_value IS DISTINCT FROM 8::double precision OR r.races_count IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'bad rival pair or non-finite speed affected ranking';
  END IF;
END
$ranking$;
RESET ROLE;
DO $preservation$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.duel_results WHERE time_ms=1) THEN
    RAISE EXCEPTION 'historical data deleted';
  END IF;
END
$preservation$;
ROLLBACK;
