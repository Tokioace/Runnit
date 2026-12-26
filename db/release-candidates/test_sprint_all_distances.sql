-- Only the independent recovery fixture. The opt-ins below never persist.
\set ON_ERROR_STOP on
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users)<>2 OR (SELECT count(*) FROM public.duels)<>4
 OR (SELECT count(*) FROM public.duel_results)<>8
 OR EXISTS(SELECT FROM public.users WHERE leaderboard_opt_in IS NOT FALSE)
 THEN RAISE EXCEPTION 'Missing private three-distance recovery fixture'; END IF;
END
$guard$;
SET LOCAL SESSION AUTHORIZATION authenticator;
SET LOCAL ROLE authenticated;
\ir test_sprint_profile_rows.sql
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $all_distances$
DECLARE
 a constant uuid:='00000000-0000-4000-8000-000000000071';
 b constant uuid:='00000000-0000-4000-8000-000000000072';
 actor uuid;
 ids uuid[];
 batch jsonb;
 board jsonb;
 expected record;
BEGIN
 FOREACH actor IN ARRAY ARRAY[a,b] LOOP
  PERFORM set_config('test.actor',actor::text,true),
          set_config('test.session',CASE WHEN actor=a THEN '10000000-0000-4000-8000-000000000071'
                                        ELSE '10000000-0000-4000-8000-000000000072' END,true);
  IF auth.uid() IS DISTINCT FROM actor OR runnit_session_private.has_live_session() IS NOT TRUE
     OR session_user<>'authenticator' OR current_user<>'authenticated'
  THEN RAISE EXCEPTION 'Unexpected gateway session'; END IF;
  SELECT array_agg(id ORDER BY target_distance_m) INTO ids
    FROM public.duels WHERE status='completed' AND host_user_id=a AND challenger_user_id=b
      AND target_distance_m IN (50,60,100);
  IF cardinality(ids) IS DISTINCT FROM 3
     OR (SELECT count(*) FROM public.duel_results WHERE duel_id=ANY(ids))<>3
  THEN RAISE EXCEPTION 'Wrong completed sprint count or direct access'; END IF;
  SELECT jsonb_object_agg(h.duel_id,h.results) INTO batch FROM public.get_duel_history_pairs(ids) h;
  FOR expected IN SELECT * FROM (VALUES (1,50,7510,7500),(2,60,9001,9002),(3,100,14010,14020))
   v(idx,m,ms_a,ms_b) LOOP
   IF NOT EXISTS(SELECT FROM public.duel_results r JOIN public.duels d ON d.id=r.duel_id
     WHERE r.duel_id=ids[expected.idx] AND d.target_distance_m=expected.m AND r.user_id=actor
       AND r.time_ms=CASE WHEN actor=a THEN expected.ms_a ELSE expected.ms_b END)
     OR jsonb_array_length(batch->(ids[expected.idx]::text)) IS DISTINCT FROM 2
     OR ((batch->(ids[expected.idx]::text)) @> jsonb_build_array(
       jsonb_build_object('user_id',a,'time_ms',expected.ms_a),
       jsonb_build_object('user_id',b,'time_ms',expected.ms_b))) IS NOT TRUE
   THEN RAISE EXCEPTION 'Wrong paired history after restart over % m',expected.m; END IF;
  END LOOP;
  IF actor=a AND EXISTS(SELECT FROM public.list_beta_duel_leaderboard(NULL,100))
  THEN RAISE EXCEPTION 'Private finish visible before opt-in'; END IF;
  UPDATE public.users SET leaderboard_opt_in=true WHERE id=actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing account for ranking opt-in'; END IF;
 END LOOP;

 -- The archived 951 result must contribute neither a win nor a start.
 FOR expected IN SELECT * FROM (VALUES
   (50,jsonb_build_array(jsonb_build_array(b,7500,1,1),jsonb_build_array(a,7510,1,0))),
   (60,jsonb_build_array(jsonb_build_array(a,9001,1,1),jsonb_build_array(b,9002,1,0))),
   (100,jsonb_build_array(jsonb_build_array(a,14010,1,1),jsonb_build_array(b,14020,1,0))),
   (NULL,jsonb_build_array(jsonb_build_array(a,NULL,3,2),jsonb_build_array(b,NULL,3,1)))
 ) v(m,rows_expected) LOOP
  SELECT jsonb_agg(jsonb_build_array(user_id,best_time_ms,races_count,wins_count) ORDER BY rank_position)
    INTO board FROM public.list_beta_duel_leaderboard(expected.m,100);
  IF board IS DISTINCT FROM expected.rows_expected
  THEN RAISE EXCEPTION 'Unexpected ranking after mixed finishes for %',expected.m; END IF;
 END LOOP;
END
$all_distances$;
ROLLBACK;
