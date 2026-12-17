-- Only synthetic history columns needed by the two client decoders.
-- Pipe directly to the check. No real credentials, uploads or JSON artifacts.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL test.runner=:'runner';
SET LOCAL test.client=:'client';
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR current_setting('test.runner') NOT IN ('71','72') OR current_setting('test.client') NOT IN ('legacy','current')
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM public.duels)<>2
 OR (SELECT count(*) FROM public.duel_results)<>4 OR (SELECT count(*) FROM public.ghost_run_sessions)<>2
 OR (SELECT count(*) FROM auth.users WHERE email IN ('slot-a@example.invalid','slot-b@example.invalid'))<>2
 THEN RAISE EXCEPTION 'Isolated two-runner fixture required'; END IF;
END
$guard$;
SET LOCAL ROLE authenticated;
DO $login$
BEGIN
 PERFORM set_config('test.actor','00000000-0000-4000-8000-0000000000'||current_setting('test.runner'),true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-0000000000'||current_setting('test.runner'),true);
 PERFORM set_config('request.headers',CASE WHEN current_setting('test.client')='current'
   THEN '{"x-client-info":"runnit/sprint-60-v1"}' ELSE '{"x-client-info":"supabase-js-web/legacy"}' END,true);
END
$login$;
WITH own AS (
 SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at FROM public.duel_results WHERE user_id=auth.uid()
), races AS (
 SELECT id,status,target_distance_m,host_user_id,challenger_user_id,created_at
 FROM public.duels WHERE id IN (SELECT duel_id FROM own)
), training AS (
 SELECT id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m,motion_permission,motion_samples
 FROM public.ghost_run_sessions WHERE user_id=auth.uid()
)
SELECT jsonb_build_object('id',auth.uid(),'client',current_setting('test.client'),
 'asOf',ceil(extract(epoch FROM statement_timestamp())*1000),
 'results',(SELECT jsonb_agg(o) FROM own o),'duels',(SELECT jsonb_agg(d) FROM races d),
 'ghosts',coalesce((SELECT jsonb_agg(t) FROM training t),'[]'::jsonb),
 'pairs',CASE WHEN current_setting('test.client')='legacy' THEN
   (SELECT jsonb_object_agg(d.id,(SELECT jsonb_agg(jsonb_build_object('user_id',r.user_id,'time_ms',r.time_ms))
       FROM public.get_duel_results(d.id) r)) FROM races d)
 ELSE
   (SELECT jsonb_object_agg(p.duel_id,p.results)
     FROM public.get_duel_history_pairs(ARRAY(SELECT id FROM races)) p)
 END);
ROLLBACK;
