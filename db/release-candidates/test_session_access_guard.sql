-- Fresh transaction on the disposable CI fixture after erasure tests.
BEGIN;
CREATE SCHEMA runnit_session_fixture;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,not_after timestamptz);
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $jwt$
 SELECT jsonb_build_object('session_id',current_setting('test.session',true))
$jwt$;
CREATE TABLE public.ghost_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,city text,time_ms integer);
\ir ../../supabase/migrations/20261117_001_private_ghost_run_sessions.sql
-- Exercise acceleration-before-session order and preserve an inconsistent
-- historical row without permitting another such insert.
\ir ghost_acceleration_storage.sql
INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,
 gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
 SELECT '20000000-0000-4000-8000-000000000012',id,75,'finished',NULL,75,0,0,0,0,0,'unavailable'
 FROM public.users WHERE id='00000000-0000-4000-8000-000000000011';
-- A valid, timed legacy run must remain distinguishable from a new 60 m run.
INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,
 gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
 VALUES ('20000000-0000-4000-8000-000000000075','00000000-0000-4000-8000-000000000011',
         75,'finished',12340,75,36,13,0,300,0,'granted');
CREATE TABLE public.runner_stats_preferences(user_id uuid PRIMARY KEY);
ALTER TABLE public.ghost_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ghost_run_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.runner_stats_preferences ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.users,public.ghost_runs TO authenticated;
GRANT INSERT ON public.ghost_runs TO authenticated, anon, PUBLIC;
CREATE POLICY fixture_profile_read ON public.users FOR SELECT TO authenticated USING(true);
CREATE POLICY fixture_ghost_read ON public.ghost_runs FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY fixture_ghost_insert ON public.ghost_runs FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid());
INSERT INTO auth.users SELECT id FROM public.users;
\ir account_deletion_requests.sql
\ir account_erasure_guard.sql
\ir shared_duel_erasure.sql
-- Model explicit historical function grants as well as default PUBLIC access.
GRANT EXECUTE ON FUNCTION public.guard_duel_cancellation() TO PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.runnit_duel_lifecycle_guard() TO anon, authenticated;
\ir session_access_guard.sql
\ir history_pair_batch.sql
DO $trigger_acl$
BEGIN
 IF NOT has_column_privilege('authenticated','public.ghost_run_sessions','max_accel_mps2','INSERT')
 OR has_column_privilege('authenticated','public.ghost_run_sessions','created_at','INSERT')
 OR NOT EXISTS(SELECT 1 FROM public.ghost_run_sessions WHERE id='20000000-0000-4000-8000-000000000012' AND target_distance_m=75 AND elapsed_ms IS NULL)
 THEN RAISE EXCEPTION 'Ghost prior acceleration ACL or historical preservation failed'; END IF;
 IF has_function_privilege('anon','public.guard_duel_cancellation()','EXECUTE')
 OR has_function_privilege('authenticated','public.guard_duel_cancellation()','EXECUTE')
 OR has_function_privilege('anon','public.runnit_duel_lifecycle_guard()','EXECUTE')
 OR has_function_privilege('authenticated','public.runnit_duel_lifecycle_guard()','EXECUTE') THEN
  RAISE EXCEPTION 'Internal trigger function exposed';
 END IF;
END
$trigger_acl$;
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000011',NULL),
 ('10000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000012',NULL),
 ('10000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000011',now()-interval '1 minute');
INSERT INTO public.ghost_runs(user_id,city,time_ms)
 VALUES ('00000000-0000-4000-8000-000000000011','Fixture',6000);
-- Existing lifecycle fixture has two completed results and one open event.
SELECT set_config('test.completed',(SELECT id::text FROM public.duels WHERE status='completed' LIMIT 1),true);
SELECT set_config('test.open',(SELECT id::text FROM public.duels WHERE status='open' LIMIT 1),true);
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000011',true);
-- Rehearse a rolling upgrade. Keep the 100 m fixture available for the
-- existing revocation checks after this local savepoint.
SAVEPOINT mixed_clients;
SELECT set_config('request.headers','{}',true);
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000012',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000012',true);
SELECT public.join_duel(current_setting('test.open')::uuid);
SELECT public.ready_for_duel(current_setting('test.open')::uuid);
ROLLBACK TO mixed_clients;
-- The other participant is free to host. Remove the existing fixture only
-- inside this savepoint by joining and aborting it via the regular RPCs.
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000012',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000012',true);
SELECT public.join_duel(current_setting('test.open')::uuid);
SELECT public.abort_duel(current_setting('test.open')::uuid);
DO $host$
BEGIN
 BEGIN
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'fixture',1,60,'open');
  RAISE EXCEPTION 'Legacy host created a 60 m duel';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$host$;
SELECT set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'fixture',1,60,'open') RETURNING id AS mixed_id \gset
SELECT set_config('test.mixed',:'mixed_id',true);
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000011',true);
DO $mixed$
DECLARE
 before_ready timestamptz;
 race uuid:=current_setting('test.mixed')::uuid; result public.duels; marker text;
BEGIN
 PERFORM set_config('request.headers','{"x-client-info":"supabase-js-web/legacy"}',true);
 IF EXISTS(SELECT 1 FROM public.duels WHERE id=race) THEN
  RAISE EXCEPTION 'Legacy client discovered 60 m'; END IF;
 BEGIN
  PERFORM public.join_duel(race);
  RAISE EXCEPTION 'Legacy client joined 60 m';
 EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
 PERFORM public.join_duel(race);
 PERFORM set_config('request.headers','{}',true);
 BEGIN
  PERFORM public.ready_for_duel(race);
  RAISE EXCEPTION 'Legacy client readied 60 m';
 EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
 result:=public.ready_for_duel(race);
 IF result.start_at IS NOT NULL OR result.challenger_ready IS NOT TRUE THEN
  RAISE EXCEPTION 'Incorrect first Ready'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000012',true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000012',true);
 before_ready:=clock_timestamp();
 result:=public.ready_for_duel(race);
 IF (result.start_at BETWEEN before_ready+interval '10 seconds' AND clock_timestamp()+interval '10 seconds') IS NOT TRUE THEN
  RAISE EXCEPTION 'Compatible clients missing canonical start'; END IF;
 IF (public.ready_for_duel(race)).start_at IS DISTINCT FROM result.start_at THEN
  RAISE EXCEPTION 'Repeated Ready moved the scheduled start'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.duels WHERE id=race AND start_at=result.start_at) THEN
  RAISE EXCEPTION 'Compatible client cannot recover its own start'; END IF;
 -- During the countdown only a compatible client may reach the core.
 BEGIN
  PERFORM public.submit_duel_result(race,9001,p_distance_m=>60);
  RAISE EXCEPTION 'Early 60 m finish accepted';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM IS DISTINCT FROM 'Duel has not started or is no longer active' THEN RAISE; END IF;
 END;
 FOREACH marker IN ARRAY ARRAY['{"x-client-info":"supabase-js-web/legacy"}','{}'] LOOP
  PERFORM set_config('request.headers',marker,true);
  BEGIN
   PERFORM public.submit_duel_result(race,9001,p_distance_m=>50);
   RAISE EXCEPTION 'Legacy 60 m finish reached the core';
  EXCEPTION WHEN check_violation THEN
   IF SQLERRM IS DISTINCT FROM 'Update RUNNIT for 60 m' THEN RAISE; END IF;
  END;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.duels WHERE id=race) THEN
  RAISE EXCEPTION 'Legacy device can auto-start a 60 m duel'; END IF;
 -- An invisible match is still active, so an older client cannot double-book.
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000011',true);
 IF runnit_session_private.can_enter_duel() THEN
  RAISE EXCEPTION 'Hidden match did not occupy account'; END IF;
 BEGIN
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'fixture',1,50,'open');
  RAISE EXCEPTION 'Concurrent hosting while matched accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$mixed$;
ROLLBACK TO mixed_clients;
RELEASE SAVEPOINT mixed_clients;
SELECT set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
DO $upgrade$
DECLARE distance integer; saved uuid;
BEGIN
 FOREACH distance IN ARRAY ARRAY[50,60,100] LOOP
  saved := gen_random_uuid();
  INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
   steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission,source)
   VALUES(saved,auth.uid(),distance,'finished',distance*150,distance,36,14,0,300,0,'granted','ios-web-beta');
  IF NOT EXISTS(SELECT 1 FROM public.ghost_run_sessions WHERE id=saved AND user_id=auth.uid()
    AND target_distance_m=distance AND elapsed_ms=distance*150 AND run_state='finished')
   THEN RAISE EXCEPTION 'Missing private finish for % m',distance; END IF;
 END LOOP;
 PERFORM set_config('request.headers','{}',true);
 IF EXISTS(SELECT 1 FROM public.ghost_run_sessions WHERE target_distance_m=60)
    OR (SELECT count(*) FROM public.ghost_run_sessions WHERE target_distance_m IN (50,100))<>2 THEN
  RAISE EXCEPTION 'Incompatible history page on a legacy device'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ghost_run_sessions WHERE id='20000000-0000-4000-8000-000000000075'
    AND user_id=auth.uid() AND target_distance_m=75 AND elapsed_ms=12340 AND run_state='finished')
  THEN RAISE EXCEPTION 'Timed legacy run changed or lost'; END IF;
 BEGIN
  INSERT INTO public.ghost_run_sessions(user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
   steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
   VALUES(auth.uid(),75,'finished',12340,75,36,13,0,300,0,'granted');
  RAISE EXCEPTION 'Authenticated legacy distance insert accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$upgrade$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000012',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000012',true);
SELECT set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
DO $switch$
BEGIN
 IF NOT runnit_session_private.has_live_session() OR EXISTS(SELECT 1 FROM public.ghost_run_sessions) THEN
  RAISE EXCEPTION 'Account switch not isolated'; END IF;
END
$switch$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000011',true);
DO $test$
BEGIN
 IF NOT runnit_session_private.has_live_session()
    OR NOT EXISTS(SELECT 1 FROM public.users)
    OR NOT EXISTS(SELECT 1 FROM public.get_top_ghost_runs('Fixture'))
    OR NOT EXISTS(SELECT 1 FROM public.get_duel_results(current_setting('test.completed')::uuid)) THEN
  RAISE EXCEPTION 'valid session denied';
 END IF;
 PERFORM set_config('request.headers','{}',true);
 IF (public.submit_duel_result(current_setting('test.completed')::uuid,7000)).time_ms IS DISTINCT FROM 5500 THEN
  RAISE EXCEPTION 'Retry lost the original host time'; END IF;
 IF (SELECT jsonb_array_length(results) FROM public.get_duel_history_pairs(ARRAY[current_setting('test.completed')::uuid])) IS DISTINCT FROM
    (SELECT count(*)::integer FROM public.get_duel_results(current_setting('test.completed')::uuid)) THEN
  RAISE EXCEPTION 'Valid session history batch mismatch';
 END IF;
 BEGIN
  INSERT INTO public.ghost_runs(user_id,city,time_ms) VALUES(auth.uid(),'Fixture',1);
  RAISE EXCEPTION 'Legacy Ghost insertion allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$test$;
DO $test$
DECLARE claim text;
BEGIN
 FOREACH claim IN ARRAY ARRAY['','bad','10000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000013'] LOOP
  PERFORM set_config('test.session',claim,true);
  IF runnit_session_private.has_live_session() OR EXISTS(SELECT 1 FROM public.users)
     OR EXISTS(SELECT 1 FROM public.get_top_ghost_runs('Fixture')) THEN
   RAISE EXCEPTION 'invalid session accepted';
  END IF;
  BEGIN
   PERFORM public.get_duel_history_pairs(ARRAY[current_setting('test.completed')::uuid]);
   RAISE EXCEPTION 'Invalid session can batch read';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
END
$test$;
RESET ROLE;
-- Session revoked while the token still carries the same claims.
DELETE FROM auth.sessions WHERE id='10000000-0000-4000-8000-000000000011';
SET LOCAL ROLE authenticated;
SELECT set_config('test.session','10000000-0000-4000-8000-000000000011',true);
DO $test$
BEGIN
 IF runnit_session_private.has_live_session() OR EXISTS(SELECT 1 FROM public.users)
    OR EXISTS(SELECT 1 FROM public.duels) OR EXISTS(SELECT 1 FROM public.ghost_runs)
    OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
    OR EXISTS(SELECT 1 FROM public.get_duel_results(current_setting('test.completed')::uuid))
    OR EXISTS(SELECT 1 FROM public.get_top_ghost_runs('Fixture')) THEN
  RAISE EXCEPTION 'revoked session can still read protected data';
 END IF;
 BEGIN
  PERFORM public.get_duel_history_pairs(ARRAY[current_setting('test.completed')::uuid]);
  RAISE EXCEPTION 'Revoked session can batch read';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.account_deletion_requests(user_id) VALUES(auth.uid());
  RAISE EXCEPTION 'revoked session created request';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.join_duel(current_setting('test.open')::uuid);
  RAISE EXCEPTION 'revoked session joined';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.ready_for_duel(current_setting('test.completed')::uuid);
  RAISE EXCEPTION 'revoked session ready';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.abort_duel(current_setting('test.completed')::uuid);
  RAISE EXCEPTION 'revoked session aborted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.submit_duel_result(current_setting('test.completed')::uuid,5500);
  RAISE EXCEPTION 'revoked session retried finish';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$test$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $test$
BEGIN
 IF (SELECT count(*) FROM public.list_beta_duel_leaderboard(50,100))<>2 THEN
  RAISE EXCEPTION 'public opt-in ranking changed';
 END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
