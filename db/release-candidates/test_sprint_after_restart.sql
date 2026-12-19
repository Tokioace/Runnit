-- Only the isolated recovery copy. Every proposed write is rolled back.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $fixture$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.duels)<>1 OR (SELECT count(*) FROM public.ghost_run_sessions)<>2
 THEN RAISE EXCEPTION 'Expected restarted synthetic recovery copy'; END IF;
END
$fixture$;
-- On the restored inline 951 RPC a retry confirms the original finish,
-- even though a new race at this distance is forbidden. Compare all rows
-- before rollback so that a returned old value cannot mask a stored edit.
SAVEPOINT archived_retry;
CREATE TEMP TABLE before_retry AS
 SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) AS finishes FROM public.duel_results r;
SET LOCAL ROLE authenticated;
DO $retry$
DECLARE
 race constant uuid:='30000000-0000-4000-8000-000000000075';
 runner record; modern boolean;
 original public.duel_results; receipt public.duel_results;
BEGIN
 FOR runner IN SELECT * FROM (VALUES
   ('00000000-0000-4000-8000-000000000071','10000000-0000-4000-8000-000000000071',12581),
   ('00000000-0000-4000-8000-000000000072','10000000-0000-4000-8000-000000000072',12582)
 ) AS people(actor,login,ms) LOOP
  PERFORM set_config('test.actor',runner.actor,true);
  FOREACH modern IN ARRAY ARRAY[false,true] LOOP
   PERFORM set_config('test.session',runner.login,true);
   PERFORM set_config('request.headers',CASE WHEN modern THEN '{"x-client-info":"runnit/sprint-60-v1"}'
                     ELSE '{"x-client-info":"supabase-js-web/legacy"}' END,true);
   IF runnit_session_private.supports_sprint_60() IS DISTINCT FROM modern
   OR auth.uid() IS DISTINCT FROM runner.actor::uuid
   OR NOT EXISTS(SELECT FROM public.duels WHERE id=race AND status='completed' AND target_distance_m=75)
   THEN RAISE EXCEPTION 'Invalid client or missing archived race after restart'; END IF;
   SELECT * INTO STRICT original FROM public.duel_results WHERE duel_id=race AND user_id=auth.uid();
   receipt:=public.submit_duel_result(race,9000,p_steps_count=>32,p_distance_m=>60.25);
   IF original.time_ms IS DISTINCT FROM runner.ms OR to_jsonb(receipt) IS DISTINCT FROM to_jsonb(original)
   THEN RAISE EXCEPTION 'Retry lost or replaced the original finish'; END IF;

   -- A well-formed session ID missing from Auth models a revoked login.
   -- The old receipt must not bypass validation on either client.
   PERFORM set_config('test.session','10000000-0000-4000-8000-000000000099',true);
   IF runnit_session_private.has_live_session() IS NOT FALSE
   THEN RAISE EXCEPTION 'Expected a revoked session'; END IF;
   BEGIN
    PERFORM public.submit_duel_result(race,runner.ms);
    RAISE EXCEPTION 'Revoked session recovered a finish';
   EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM IS DISTINCT FROM 'Login required' THEN RAISE; END IF;
   END;
  END LOOP;
 END LOOP;
END
$retry$;
RESET ROLE;
DO $unchanged$
BEGIN
 IF (SELECT count(*) FROM public.duel_results)<>2
 OR (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.duel_results r)
     IS DISTINCT FROM (SELECT finishes FROM before_retry)
 THEN RAISE EXCEPTION 'Archived retry changed stored results'; END IF;
END
$unchanged$;
ROLLBACK TO SAVEPOINT archived_retry;
RELEASE SAVEPOINT archived_retry;
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $slots$
DECLARE target integer; run_id uuid; stored_at timestamptz;
BEGIN
 IF runnit_session_private.has_live_session() IS NOT TRUE OR
    runnit_session_private.supports_sprint_60() IS NOT TRUE
 THEN RAISE EXCEPTION 'Invalid session or client on reboot'; END IF;

 -- The same account must still have permission to use every active board.
 FOREACH target IN ARRAY ARRAY[50,60,100] LOOP
  PERFORM public.list_beta_duel_leaderboard(target,100);
  PERFORM public.list_beta_runnit_records('times',target,100);
  PERFORM public.list_beta_runnit_regional_records('times',target,100,'global',NULL,NULL);
 END LOOP;
 BEGIN
  PERFORM public.list_beta_duel_leaderboard(75,100);
  RAISE EXCEPTION 'Retired target reopened in leaderboard';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.list_beta_runnit_records('times',75,100);
  RAISE EXCEPTION 'Retired target reopened in records';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.list_beta_runnit_regional_records('times',75,100,'global',NULL,NULL);
  RAISE EXCEPTION 'Retired target reopened in regional records';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

 BEGIN
  INSERT INTO public.ghost_run_sessions(user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
    steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
   VALUES(auth.uid(),75,'finished',12340,75,36,13,0,300,0,'granted');
  RAISE EXCEPTION 'Retired target reopened in training';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- No existing active lobby should mask a missing distance restriction.
 BEGIN
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,75,'open');
  RAISE EXCEPTION 'Retired target reopened in 1v1';
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END;
 -- Exercise the same complete base payload twice per client. Only
 -- supplying the server timestamp distinguishes the refused write.
 FOREACH target IN ARRAY ARRAY[50,60] LOOP
  PERFORM set_config('request.headers',CASE WHEN target=50 THEN '{"x-client-info":"supabase-js-web/legacy"}'
                    ELSE '{"x-client-info":"runnit/sprint-60-v1"}' END,true);
  IF runnit_session_private.supports_sprint_60() IS DISTINCT FROM (target=60)
  THEN RAISE EXCEPTION 'Unexpected training client'; END IF;
  run_id:=gen_random_uuid();
  BEGIN
   INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
    steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,max_speed_mps,motion_permission,interrupted,source,created_at)
    VALUES(run_id,auth.uid(),target,'finished',9100,target,32,12,0,100,0,8,'granted',false,'ios-web-beta',now()+interval '1 day');
   RAISE EXCEPTION 'Unexpected training write privileges';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
   steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,max_speed_mps,motion_permission,interrupted,source)
   VALUES(run_id,auth.uid(),target,'finished',9100,target,32,12,0,100,0,8,'granted',false,'ios-web-beta')
   RETURNING created_at INTO STRICT stored_at;
  IF stored_at IS DISTINCT FROM now() OR NOT EXISTS(SELECT FROM public.ghost_run_sessions
     WHERE id=run_id AND user_id=auth.uid() AND target_distance_m=target AND created_at=stored_at)
  THEN RAISE EXCEPTION 'Private run or server timestamp missing after restart'; END IF;
 END LOOP;
 INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
  VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,60,'open') RETURNING target_distance_m INTO STRICT target;
 IF target IS DISTINCT FROM 60 THEN RAISE EXCEPTION 'Unexpected new lobby target'; END IF;
END
$slots$;
ROLLBACK;
