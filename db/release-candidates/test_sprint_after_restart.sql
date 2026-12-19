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
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $slots$
DECLARE target integer;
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
 INSERT INTO public.ghost_run_sessions(user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
    steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
   VALUES(auth.uid(),60,'finished',9100,60,32,12,0,100,0,'granted');
 INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
  VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,60,'open') RETURNING target_distance_m INTO STRICT target;
 IF target IS DISTINCT FROM 60 THEN RAISE EXCEPTION 'Unexpected new lobby target'; END IF;
END
$slots$;
ROLLBACK;
