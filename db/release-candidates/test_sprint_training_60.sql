-- Commit one private run on the synthetic upgraded copy before reconnecting.
\set ON_ERROR_STOP on
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.ghost_run_sessions)<>1
 OR NOT EXISTS(SELECT FROM public.ghost_run_sessions WHERE target_distance_m=75 AND elapsed_ms=12340)
 THEN RAISE EXCEPTION 'Expected synthetic restored training history'; END IF;
END
$guard$;
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
 steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
 VALUES('20000000-0000-4000-8000-000000000060',auth.uid(),60,'finished',9001,60,32,12,0,100,0,'granted');
COMMIT;
