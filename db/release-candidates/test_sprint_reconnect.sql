-- The archive and weekly goal must survive reconnection on either client.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL test.client=:'client';
SET LOCAL ROLE anon;
DO $guest$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_setting('request.headers',true) IS NOT NULL
 OR public.runnit_sprint_capability() IS DISTINCT FROM 'runnit/sprint-60-v1'
 OR public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v5'
 OR public.runnit_replay_capability() IS DISTINCT FROM 'runnit/replay-v2'
 THEN RAISE EXCEPTION 'Anonymous sprint, Street or replay capability unavailable after commit'; END IF;
END
$guest$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $reopen$
DECLARE modern boolean; pair jsonb; runner record; race uuid; own_ms integer; single_pair jsonb;
 expected jsonb:='[{"user_id":"00000000-0000-4000-8000-000000000071","time_ms":12581},
                   {"user_id":"00000000-0000-4000-8000-000000000072","time_ms":12582}]';
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_setting('test.client') NOT IN ('legacy','current')
 OR current_setting('request.headers',true) IS NOT NULL
 THEN RAISE EXCEPTION 'Expected an independent restore client'; END IF;
 IF public.runnit_sprint_capability() IS DISTINCT FROM 'runnit/sprint-60-v1'
 THEN RAISE EXCEPTION 'Authenticated sprint capability unavailable after commit'; END IF;
 modern := current_setting('test.client')='current';
 IF modern THEN
  PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
 ELSE
  PERFORM set_config('request.headers','{"x-client-info":"supabase-js-web/legacy"}',true);
 END IF;
 -- A private Ghost and a retired duel do not unlock a contact.
 IF public.rival_contacts(auth.uid(),'list',NULL,NULL) IS DISTINCT FROM '{"ok":true,"contacts":[]}'::jsonb
 OR public.rival_contacts(auth.uid(),'request','00000000-0000-4000-8000-000000000072',NULL)
      IS DISTINCT FROM '{"ok":false,"contacts":[]}'::jsonb
 THEN RAISE EXCEPTION 'Restored history alone opened a rival connection'; END IF;
 IF NOT EXISTS(SELECT FROM public.ghost_run_sessions WHERE id='20000000-0000-4000-8000-000000000075'
    AND user_id=auth.uid() AND elapsed_ms=12340 AND target_distance_m=75 AND steps_count=36)
 OR NOT EXISTS(SELECT FROM public.runner_stats_preferences WHERE user_id=auth.uid() AND weekly_distance_goal_m=3000)
 OR (SELECT count(*) FROM public.ghost_run_sessions)<>1+modern::int
 OR EXISTS(SELECT FROM public.ghost_run_sessions WHERE id='20000000-0000-4000-8000-000000000060'
    AND user_id=auth.uid() AND target_distance_m=60 AND elapsed_ms=9001 AND steps_count=32) IS DISTINCT FROM modern
 THEN RAISE EXCEPTION 'Incompatible training history after reconnect'; END IF;
 -- Discover the historical ID through the same owner + metadata reads
 -- as useRunnerHistory. An empty peer history alone cannot prove privacy.
 FOR runner IN SELECT * FROM (VALUES
   ('00000000-0000-4000-8000-000000000071','10000000-0000-4000-8000-000000000071',12581),
   ('00000000-0000-4000-8000-000000000072','10000000-0000-4000-8000-000000000072',12582)
 ) AS people(actor,login,ms) LOOP
  PERFORM set_config('test.actor',runner.actor,true);
  PERFORM set_config('test.session',runner.login,true);
  SELECT duel_id,time_ms INTO STRICT race,own_ms FROM public.duel_results WHERE user_id=auth.uid();
  IF auth.uid() IS DISTINCT FROM runner.actor::uuid OR own_ms IS DISTINCT FROM runner.ms
  OR race IS DISTINCT FROM '30000000-0000-4000-8000-000000000075'::uuid
  OR NOT EXISTS(SELECT FROM public.duels WHERE id=race AND status='completed' AND target_distance_m=75
                 AND auth.uid() IN (host_user_id,challenger_user_id))
  THEN RAISE EXCEPTION 'Historical finish or metadata unavailable to the participant'; END IF;
  SELECT results INTO STRICT pair FROM public.get_duel_history_pairs(ARRAY[race]);
  SELECT jsonb_agg(jsonb_build_object('user_id',r.user_id,'time_ms',r.time_ms))
    INTO single_pair FROM public.get_duel_results(race) r;
  IF jsonb_array_length(pair) IS DISTINCT FROM 2 OR NOT pair @> expected
  OR jsonb_array_length(single_pair) IS DISTINCT FROM 2 OR NOT single_pair @> expected
  THEN RAISE EXCEPTION 'Historical duel changed after upgrade'; END IF;
 END LOOP;
 -- The second runner has proven access to the shared race, but not to
 -- the first runner's training sessions or personal goal.
 IF EXISTS(SELECT FROM public.ghost_run_sessions) OR EXISTS(SELECT FROM public.runner_stats_preferences)
 THEN RAISE EXCEPTION 'Private training visible to another runner after upgrade'; END IF;
END
$reopen$;
ROLLBACK;
