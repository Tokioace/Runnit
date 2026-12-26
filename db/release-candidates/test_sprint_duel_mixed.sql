-- CI only. Separate connection per distance or (60 m phase, client).
-- Use authenticated roles and the PostgREST header contract directly in
-- PostgreSQL. No HTTP delivery, Realtime event or device timing is implied.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL test.phase=:'phase';
SET LOCAL test.client=:'client';
SET LOCAL test.race=:'race';
SET LOCAL test.fingerprint=:'fingerprint';
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR current_setting('request.headers',true) IS NOT NULL
 OR current_setting('test.actor',true) IS NOT NULL OR current_setting('test.session',true) IS NOT NULL
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.duel_results)<>2
 OR (SELECT count(*) FROM public.duels WHERE status='completed' AND target_distance_m=75)<>1
 OR (SELECT count(*) FROM public.duels)<>(CASE WHEN current_setting('test.phase') IN ('50','100') THEN 1 ELSE 2 END)
 THEN RAISE EXCEPTION 'Fresh restored sprint fixture required'; END IF;
END
$guard$;

SET LOCAL ROLE authenticated;
DO $mixed$
DECLARE
 before_ready timestamptz;
 phase text:=current_setting('test.phase');
 client text:=current_setting('test.client');
 race uuid:=nullif(current_setting('test.race'),'')::uuid;
 fingerprint text:=current_setting('test.fingerprint');
 legacy constant text:='{"x-client-info":"supabase-js-web/legacy"}';
 modern constant text:='{"x-client-info":"runnit/sprint-60-v1"}';
 host constant uuid:='00000000-0000-4000-8000-000000000071';
 guest constant uuid:='00000000-0000-4000-8000-000000000072';
 host_session constant text:='10000000-0000-4000-8000-000000000071';
 guest_session constant text:='10000000-0000-4000-8000-000000000072';
 meters integer;
 host_headers text;
 guest_headers text;
 lobby public.duels;
 actor uuid;
BEGIN
 IF current_user<>'authenticated' THEN RAISE EXCEPTION 'Expected runner role'; END IF;
 IF phase IN ('50','100') AND client='mixed' AND race IS NULL AND fingerprint='' THEN
  -- The old client hosts 50 m, then joins 100 m on the other side.
  meters:=phase::integer;
  host_headers:=CASE WHEN meters=50 THEN legacy ELSE modern END;
  guest_headers:=CASE WHEN meters=50 THEN modern ELSE legacy END;
  PERFORM set_config('test.actor',host::text,true),set_config('test.session',host_session,true),
          set_config('request.headers',host_headers,true);
  IF auth.uid() IS DISTINCT FROM host OR runnit_session_private.has_live_session() IS NOT TRUE
  OR runnit_session_private.supports_sprint_60() IS DISTINCT FROM (meters=100)
  THEN RAISE EXCEPTION 'Wrong mixed host session'; END IF;
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,meters,'open') RETURNING id INTO race;
  PERFORM set_config('test.actor',guest::text,true),set_config('test.session',guest_session,true),
          set_config('request.headers',guest_headers,true);
  IF auth.uid() IS DISTINCT FROM guest OR runnit_session_private.has_live_session() IS NOT TRUE
  OR runnit_session_private.supports_sprint_60() IS DISTINCT FROM (meters=50)
  OR NOT EXISTS(SELECT FROM public.get_duels_nearby(0,0,1)
                 WHERE id=race AND host_user_id=host AND target_distance_m=meters AND status='open')
  THEN RAISE EXCEPTION 'Mixed guest cannot find % m lobby',meters; END IF;
  lobby:=public.join_duel(race);
  IF (lobby.id=race AND lobby.status='matched' AND lobby.host_user_id=host
      AND lobby.challenger_user_id=guest AND lobby.target_distance_m=meters
      AND NOT lobby.host_ready AND NOT lobby.challenger_ready AND lobby.start_at IS NULL) IS NOT TRUE
  OR EXISTS(SELECT FROM public.get_duels_nearby(0,0,1) WHERE id=race)
  THEN RAISE EXCEPTION 'Incorrect mixed % m match',meters; END IF;
  lobby:=public.ready_for_duel(race);
  IF (lobby.challenger_ready AND NOT lobby.host_ready AND lobby.start_at IS NULL) IS NOT TRUE
  THEN RAISE EXCEPTION 'Premature mixed % m countdown',meters; END IF;
  PERFORM set_config('test.actor',host::text,true),set_config('test.session',host_session,true),
          set_config('request.headers',host_headers,true);
  before_ready:=clock_timestamp();
  lobby:=public.ready_for_duel(race);
  IF (lobby.id=race AND lobby.status='matched' AND lobby.host_ready AND lobby.challenger_ready
      AND lobby.start_at BETWEEN before_ready+interval '10 seconds' AND clock_timestamp()+interval '10 seconds') IS NOT TRUE
  THEN RAISE EXCEPTION 'Missing mixed % m countdown',meters; END IF;
  PERFORM set_config('test.actor',guest::text,true),set_config('test.session',guest_session,true),
          set_config('request.headers',guest_headers,true);
  IF (SELECT start_at FROM public.duels WHERE id=race AND status='matched'
      AND target_distance_m=meters AND challenger_user_id=auth.uid()) IS DISTINCT FROM lobby.start_at
  OR (public.ready_for_duel(race)).start_at IS DISTINCT FROM lobby.start_at
  THEN RAISE EXCEPTION 'Mixed % m start differs between participants',meters; END IF;
  RETURN;
 END IF;

 IF phase NOT IN ('open','waiting','countdown') OR client NOT IN ('legacy','missing','current')
 OR race IS NULL OR fingerprint !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'Unexpected 60 m probe'; END IF;
 -- Leave the header setting entirely absent in the headerless connection.
 IF client<>'missing' THEN
  PERFORM set_config('request.headers',CASE WHEN client='current' THEN modern ELSE legacy END,true);
 END IF;
 FOREACH actor IN ARRAY ARRAY[guest,host] LOOP
  PERFORM set_config('test.actor',actor::text,true),
          set_config('test.session',CASE WHEN actor=host THEN host_session ELSE guest_session END,true);
  IF auth.uid() IS DISTINCT FROM actor OR runnit_session_private.has_live_session() IS NOT TRUE
  OR runnit_session_private.supports_sprint_60() IS DISTINCT FROM (client='current')
  THEN RAISE EXCEPTION 'Wrong 60 m client state'; END IF;
  IF actor=guest AND (SELECT array_agg(d.target_distance_m) FROM public.get_duels_nearby(0,0,1) d WHERE d.id=race)
      IS DISTINCT FROM (CASE WHEN client='current' AND phase='open' THEN ARRAY[60] ELSE NULL END)
  THEN RAISE EXCEPTION 'Wrong nearby visibility for % in %',client,phase; END IF;
  IF client='current' THEN
   -- Compare the entire row to the host's committed snapshot. The same
   -- read path must recover a match even after a headerless event.
   SELECT * INTO STRICT lobby FROM public.duels d WHERE d.id=race AND d.target_distance_m=60
     AND d.host_user_id=host AND (d.status='open' OR d.challenger_user_id=guest)
     AND encode(sha256(convert_to(to_jsonb(d)::text,'UTF8')),'hex')=fingerprint;
   IF (CASE WHEN phase='open' THEN lobby.status='open' AND lobby.challenger_user_id IS NULL
            AND NOT lobby.host_ready AND NOT lobby.challenger_ready AND lobby.start_at IS NULL
       ELSE lobby.status='matched' AND lobby.challenger_ready AND lobby.host_ready=(phase='countdown')
            AND (lobby.start_at IS NOT NULL)=(phase='countdown') END) IS NOT TRUE
   THEN RAISE EXCEPTION 'Unexpected 60 m state in %',phase; END IF;
  ELSE
   IF EXISTS(SELECT FROM public.duels WHERE id=race)
   THEN RAISE EXCEPTION 'Hidden 60 m match visible for % in %',client,phase; END IF;
   IF phase='open' AND actor=host THEN CONTINUE; END IF;
   BEGIN
    IF phase='open' THEN PERFORM public.join_duel(race);
    ELSE PERFORM public.ready_for_duel(race); END IF;
    RAISE EXCEPTION 'Incompatible 60 m RPC accepted for % in %',client,phase;
   EXCEPTION WHEN check_violation THEN
    IF SQLERRM<>'Update RUNNIT for 60 m' THEN RAISE; END IF;
   END;
  END IF;
 END LOOP;
END
$mixed$;
ROLLBACK;
