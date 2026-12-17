-- CI only. Reuse the concurrent finishes from test_sprint_duel.sh after
-- the ranking rollback. No replacement results or simulated clock.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL test.race = :'race';
SET LOCAL request.headers = '{"x-client-info":"runnit/sprint-60-v1"}';
DO $replay$
DECLARE
 d constant uuid := current_setting('test.race')::uuid;
 a constant uuid := '00000000-0000-4000-8000-000000000071';
 b constant uuid := '00000000-0000-4000-8000-000000000072';
 login_a constant text := '10000000-0000-4000-8000-000000000071';
 login_b constant text := '10000000-0000-4000-8000-000000000072';
 ra constant jsonb := '{"timeMs":9001,"points":[{"ms":0,"m":0},{"ms":2250,"m":13.5},
   {"ms":4500,"m":29},{"ms":6750,"m":44.5},{"ms":9001,"m":60}]}';
 rb constant jsonb := '{"timeMs":9002,"points":[{"ms":0,"m":0},{"ms":2250,"m":14},
   {"ms":4500,"m":28},{"ms":6750,"m":45},{"ms":9002,"m":60}]}';
 styled_b constant jsonb := rb||'{"look":[1,1,3,5,1,1,2,3,0,7,3,0]}'::jsonb;
 closed constant jsonb := '{"state":"closed","mine":null,"peer":null}';
 available constant jsonb := '{"state":"available","mine":null,"peer":null}';
 waiting constant jsonb := '{"state":"waiting","mine":null,"peer":null}';
 ready constant jsonb := '{"state":"ready","mine":null,"peer":null}';
 evidence jsonb; profiles jsonb;
 deadline timestamptz;
 response jsonb;
 remaining integer;
 previous integer := 600000;
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users WHERE id IN (a,b) AND leaderboard_opt_in IS FALSE)<>2
 OR (SELECT count(*) FROM public.duels)<>2 OR (SELECT count(*) FROM public.duel_results)<>4
 OR NOT EXISTS(SELECT FROM public.duels WHERE id=d AND host_user_id=a AND challenger_user_id=b
               AND target_distance_m=60 AND status='completed')
 OR NOT EXISTS(SELECT FROM public.duel_results WHERE duel_id=d AND user_id=a
               AND time_ms=9001 AND distance_m=61.4::double precision)
 OR NOT EXISTS(SELECT FROM public.duel_results WHERE duel_id=d AND user_id=b
               AND time_ms=9002 AND distance_m=60.3::double precision)
 OR EXISTS(SELECT FROM runnit_private.duel_replays) OR EXISTS(SELECT FROM runnit_private.duel_replay_sweep)
 THEN RAISE EXCEPTION 'Expected fresh replay storage and both restored 60 m finishes'; END IF;
 SELECT jsonb_agg(r ORDER BY duel_id,user_id),max(created_at) FILTER (WHERE duel_id=d)+interval '10 minutes'
   INTO evidence,deadline FROM public.duel_results r;
 SELECT jsonb_agg(u ORDER BY id) INTO profiles FROM public.users u;

 SET LOCAL ROLE authenticated;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session',login_a,true);
 IF public.duel_replay(a,d,'share',ra) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Replay enabled before cleanup'; END IF;
 RESET ROLE;
 IF EXISTS(SELECT FROM runnit_private.duel_replays) THEN RAISE EXCEPTION 'Premature storage'; END IF;
 IF runnit_private.cleanup_duel_replays() IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Unexpected backlog'; END IF;
 SET LOCAL ROLE authenticated;

 -- The peer's valid time differs by only 1 ms. The endpoint must be
 -- exactly 60 m even though the confirming GPS fix passed the line.
 IF public.duel_replay(a,d,'status',NULL) IS DISTINCT FROM available
 OR public.duel_replay(a,d,'share',rb) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'share',jsonb_set(ra,'{points,4,m}','61.4')) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'take',NULL) IS DISTINCT FROM available
 THEN RAISE EXCEPTION 'Incorrect replay offer or finish validation'; END IF;
 IF public.duel_replay(a,d,'share',ra) IS DISTINCT FROM waiting
 THEN RAISE EXCEPTION 'First consent failed'; END IF;
 IF public.duel_replay(a,d,'take',NULL) IS DISTINCT FROM waiting
 THEN RAISE EXCEPTION 'First consent did not stay private'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session',login_b,true);
 IF public.duel_replay(b,d,'take',NULL) IS DISTINCT FROM available
 OR public.duel_replay(b,d,'share',ra) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Peer read a private trace or used the wrong time'; END IF;
 -- Only the second runner opts into a look. Both clients can still
 -- read the two-field legacy response and neither profile may change.
 IF public.duel_replay(b,d,'look_support',NULL) IS DISTINCT FROM available
 OR public.duel_replay(b,d,'take_look',NULL) IS DISTINCT FROM available
 OR public.duel_replay(b,d,'share',styled_b) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Mixed consent contract failed'; END IF;
 IF public.duel_replay(b,d,'share_look',styled_b) IS DISTINCT FROM ready
 THEN RAISE EXCEPTION 'Second consent failed'; END IF;

 FOR perspective IN 1..2 LOOP
  IF perspective=2 THEN
   PERFORM set_config('test.actor',a::text,true);
   PERFORM set_config('test.session',login_a,true);
  END IF;
  IF public.duel_replay(auth.uid(),d,'status',NULL) IS DISTINCT FROM ready
  THEN RAISE EXCEPTION 'Unexpected ready status'; END IF;
  response:=public.duel_replay(auth.uid(),d,'take',NULL);
  remaining:=(response->>'remainingMs')::integer;
  IF remaining IS NULL OR remaining NOT BETWEEN 1 AND previous
  OR response IS DISTINCT FROM jsonb_build_object('state','ready','remainingMs',remaining,
     'mine',CASE WHEN perspective=1 THEN rb ELSE ra END,'peer',CASE WHEN perspective=1 THEN ra ELSE rb END)
  THEN RAISE EXCEPTION 'Unexpected replay for perspective %',perspective; END IF;
  previous:=remaining;
  response:=public.duel_replay(auth.uid(),d,'take_look',NULL);
  remaining:=(response->>'remainingMs')::integer;
  IF remaining IS NULL OR remaining NOT BETWEEN 1 AND previous
  OR response IS DISTINCT FROM jsonb_build_object('state','ready','remainingMs',remaining,
     'mine',CASE WHEN perspective=1 THEN styled_b ELSE ra END,
     'peer',CASE WHEN perspective=1 THEN ra ELSE styled_b END)
  THEN RAISE EXCEPTION 'Mixed opt-in changed the other lane or deadline'; END IF;
  previous:=remaining;
 END LOOP;

 IF public.duel_replay(a,d,'revoke',NULL) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Revocation failed'; END IF;
 IF public.duel_replay(a,d,'take',NULL) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Owner retained access'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session',login_b,true);
 IF public.duel_replay(b,d,'status',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(b,d,'take',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(b,d,'share',rb) IS DISTINCT FROM closed
 OR public.duel_replay(b,d,'take_look',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(b,d,'share_look',styled_b) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Peer could read or reopen a revoked replay'; END IF;
 RESET ROLE;
 IF (SELECT count(*) FROM runnit_private.duel_replays)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.duel_replays WHERE duel_id=d AND expires_at=deadline
               AND run_lo IS NULL AND run_hi IS NULL AND tag_lo IS NULL AND tag_hi IS NULL)
 OR (SELECT jsonb_agg(r ORDER BY duel_id,user_id) FROM public.duel_results r) IS DISTINCT FROM evidence
 OR (SELECT jsonb_agg(u ORDER BY id) FROM public.users u) IS DISTINCT FROM profiles
 THEN RAISE EXCEPTION 'Expected only a cleared receipt and unchanged results'; END IF;
END
$replay$;
ROLLBACK;
