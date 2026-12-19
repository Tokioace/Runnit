-- Generated rollback-only rematch rehearsal. No test-specific grants.
DO $preserved$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regclass('pg_temp.rematch_before') IS NULL
 OR (SELECT evidence FROM rematch_snapshot) IS DISTINCT FROM (SELECT evidence FROM rematch_before)
 OR (SELECT latest FROM runnit_private.rival_opponents(auth.uid())
     WHERE peer=current_setting('test.peer')::uuid) IS DISTINCT FROM
    (SELECT r.created_at FROM public.duel_results r JOIN public.duels d ON d.id=r.duel_id
     WHERE d.target_distance_m=50 AND r.user_id=auth.uid())
 OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private')
 THEN RAISE EXCEPTION 'Upgrading private rematches changed existing data or race contracts'; END IF;
END
$preserved$;

SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $rematch$
DECLARE
 a uuid:=auth.uid(); b uuid:=current_setting('test.peer')::uuid;
 session_a text:=current_setting('test.session'); session_b text:=current_setting('test.peer_session');
 history uuid:=current_setting('test.history')::uuid; training uuid:=current_setting('test.training')::uuid;
 plan_id uuid:=gen_random_uuid(); nonce uuid:=gen_random_uuid(); version uuid; rev uuid;
 slot_ms bigint:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint+300000;
 paired jsonb; event_id uuid;
BEGIN
 IF (SELECT jsonb_array_length(results) FROM public.get_duel_history_pairs(ARRAY[history])) IS DISTINCT FROM 2
 OR runnit_session_private.can_enter_duel() IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Original history or training lock unavailable after upgrade'; END IF;
 -- A valid session belonging to the other runner cannot authorize the request.
 PERFORM set_config('test.session',session_b,true);
 BEGIN
  PERFORM public.rival_contacts(a,'request',b,NULL);
  RAISE EXCEPTION 'Foreign session authorized a rematch';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.session',session_a,true);
 version:=(public.rival_contacts(a,'request',b,NULL)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session',session_b,true);
 version:=(public.rival_contacts(b,'accept',a,version)#>>'{contacts,0,version}')::uuid;
 IF version IS NULL OR public.rival_duel_plans(b,'propose',a,version,plan_id,NULL,75,ARRAY[slot_ms],NULL)
    ->>'ok' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Contact unavailable or retired distance accepted'; END IF;
 rev:=(public.rival_duel_plans(b,'propose',a,version,plan_id,NULL,60,ARRAY[slot_ms],NULL)
       #>>'{plan,revision}')::uuid;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session',session_a,true);
 rev:=(public.rival_duel_plans(a,'accept',b,version,plan_id,rev,NULL,NULL,slot_ms)
       #>>'{plan,revision}')::uuid;
 IF rev IS NULL OR public.rival_duel_start(a,'arrive',b,version,plan_id,rev,nonce,1)
    ->>'state' IS DISTINCT FROM 'denied'
 THEN RAISE EXCEPTION 'Rematch did not respect existing route training'; END IF;
 IF public.route_training_slot(a,'release',training,1)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Original runner lost control of existing training slot'; END IF;
 PERFORM set_config('request.headers','{}',true);
 IF public.rival_duel_start(a,'arrive',b,version,plan_id,rev,nonce,1)->>'state' IS DISTINCT FROM 'denied'
 THEN RAISE EXCEPTION 'Legacy client admitted to an unsupported sprint'; END IF;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
 IF public.rival_duel_start(a,'arrive',b,version,plan_id,rev,nonce,1)->>'state' IS DISTINCT FROM 'waiting'
 THEN RAISE EXCEPTION 'Freed slot did not admit first runner'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session',session_b,true);
 paired:=public.rival_duel_start(b,'arrive',a,version,plan_id,rev,gen_random_uuid(),1);
 event_id:=(paired->>'duel_id')::uuid;
 IF event_id IS NULL OR paired->>'state' IS DISTINCT FROM 'matched'
 OR public.route_training_slot(b,'claim',gen_random_uuid(),1)->>'ok' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Rematch did not claim host slot'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session',session_a,true);
 IF public.rival_duel_start(a,'arrive',b,version,plan_id,rev,nonce,1) IS DISTINCT FROM paired
 OR public.route_training_slot(a,'claim',gen_random_uuid(),2)->>'ok' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Replay or challenger slot mismatch'; END IF;
 PERFORM set_config('request.headers','{}',true);
 IF EXISTS(SELECT FROM public.duels WHERE id=event_id) OR runnit_session_private.can_enter_duel() IS DISTINCT FROM false
 OR (SELECT jsonb_array_length(results) FROM public.get_duel_history_pairs(ARRAY[history])) IS DISTINCT FROM 2
 THEN RAISE EXCEPTION 'Legacy history, visibility or race exclusion changed'; END IF;
END
$rematch$;
RESET ROLE;

DO $pair$
DECLARE prior jsonb:=(SELECT evidence FROM rematch_before);
BEGIN
 IF (SELECT count(*) FROM public.duels)<>3
 OR NOT EXISTS(SELECT FROM public.duels WHERE status='matched' AND target_distance_m=60
    AND host_user_id=current_setting('test.peer')::uuid AND challenger_user_id=auth.uid()
    AND location IS NULL AND start_at IS NULL AND host_ready IS FALSE AND challenger_ready IS FALSE)
 OR (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) FROM public.duels d WHERE d.status='completed') IS DISTINCT FROM prior->'duels'
 OR (SELECT evidence->'accounts' FROM rematch_snapshot) IS DISTINCT FROM prior->'accounts'
 OR (SELECT evidence->'results' FROM rematch_snapshot) IS DISTINCT FROM prior->'results'
 THEN RAISE EXCEPTION 'Expected exactly one private lobby with intact history and accounts'; END IF;
END
$pair$;
