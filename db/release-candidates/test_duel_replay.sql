-- Disposable PostGIS only. Run in full-schema after test_rival_contacts.sql.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.duels)
 OR EXISTS(SELECT FROM public.duel_results) OR EXISTS(SELECT FROM public.archived_personal_duel_times)
 THEN RAISE EXCEPTION 'Fresh isolated schema required'; END IF;
END
$guard$;
\ir rival_contacts.sql
\ir duel_replay.sql

DO $acl$
DECLARE role_name text; tbl regclass;
 rpc regprocedure:='public.duel_replay(uuid,uuid,text,jsonb)'::regprocedure;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['runnit_private.duel_replays'::regclass,'runnit_private.duel_replay_sweep'::regclass] LOOP
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=tbl)
  OR EXISTS(SELECT FROM pg_policy WHERE polrelid=tbl)
  OR EXISTS(SELECT FROM pg_publication_tables WHERE tablename IN ('duel_replays','duel_replay_sweep'))
  THEN RAISE EXCEPTION 'Replay data exposed'; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_table_privilege(role_name,tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR has_function_privilege(role_name,'runnit_private.cleanup_duel_replays(integer)','EXECUTE')
   OR has_function_privilege(role_name,'runnit_private.stop_duel_replays()','EXECUTE')
   OR has_function_privilege(role_name,'runnit_private.valid_duel_replay(jsonb,integer,integer)','EXECUTE')
   OR has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
   THEN RAISE EXCEPTION 'Unexpected replay privilege for %',role_name; END IF;
  END LOOP;
 END LOOP;
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND prosecdef AND 'search_path=pg_catalog'=ANY(proconfig))
 THEN RAISE EXCEPTION 'Unpinned RPC'; END IF;
END
$acl$;

-- Exactly the local SprintGhost point bound. One more valid intermediate
-- sample must fail even when all relative times and positions are legal.
DO $bounds$
DECLARE body jsonb;
BEGIN
 SELECT jsonb_build_object('timeMs',3001,'points',jsonb_agg(jsonb_build_object(
  'ms',i,'m',CASE WHEN i=3001 THEN 50 ELSE 0 END) ORDER BY i)) INTO body FROM generate_series(0,3001) AS i;
 IF NOT runnit_private.valid_duel_replay(body,50,3001) THEN RAISE EXCEPTION 'Maximum trace denied'; END IF;
 SELECT jsonb_build_object('timeMs',3002,'points',jsonb_agg(jsonb_build_object(
  'ms',i,'m',CASE WHEN i=3002 THEN 50 ELSE 0 END) ORDER BY i)) INTO body FROM generate_series(0,3002) AS i;
 IF runnit_private.valid_duel_replay(body,50,3002) THEN RAISE EXCEPTION 'Oversize trace accepted'; END IF;
END
$bounds$;

INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000091','replay-a@example.invalid','{"display_name":"NeonPilot"}'),
 ('00000000-0000-4000-8000-000000000092','replay-b@example.invalid','{"display_name":"BlueRush"}'),
 ('00000000-0000-4000-8000-000000000093','replay-c@example.invalid','{"display_name":"Outsider"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000091',NULL),
 ('10000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000092',NULL),
 ('10000000-0000-4000-8000-000000000093','00000000-0000-4000-8000-000000000093',NULL),
 ('10000000-0000-4000-8000-000000000094','00000000-0000-4000-8000-000000000091',NULL);
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT ('20000000-0000-4000-8000-0000000000'||v.suffix)::uuid,
 '00000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000092',
 'SRID=4326;POINT(0 0)',1,v.distance,v.status,now()-interval '24 minutes',now()+interval '36 minutes',
 now()-interval '23 minutes',now()-v.age,true,true
 FROM (VALUES (91,100,'completed',interval '50 seconds'),(92,60,'completed',interval '3 minutes'),
 (93,50,'completed',interval '4 minutes'),(94,75,'completed',interval '5 minutes'),
 (95,100,'completed',interval '6 minutes'),(96,100,'abandoned',interval '7 minutes'),
 (97,100,'completed',interval '12 minutes'),(98,100,'completed',interval '8 minutes'),
 (99,100,'completed',interval '9 minutes')) v(suffix,distance,status,age);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,distance_m,created_at)
 SELECT d.id,v.runner,v.ms,d.target_distance_m+1,d.start_at+v.ms*interval '1 millisecond'
 FROM public.duels d CROSS JOIN LATERAL (VALUES (d.host_user_id,10000),(d.challenger_user_id,11000)) v(runner,ms)
 WHERE d.id<>'20000000-0000-4000-8000-000000000095' OR v.runner=d.host_user_id;

SET LOCAL test.a='00000000-0000-4000-8000-000000000091';
SET LOCAL test.b='00000000-0000-4000-8000-000000000092';
SET LOCAL test.d='20000000-0000-4000-8000-000000000091';
SET LOCAL test.closed='{"state":"closed","mine":null,"peer":null}';
SET LOCAL test.available='{"state":"available","mine":null,"peer":null}';
SET LOCAL test.waiting='{"state":"waiting","mine":null,"peer":null}';
SET LOCAL test.look='[1,2,5,6,5,2,8,7,6,7,5,5]';
SET LOCAL test.ready='{"state":"ready","mine":null,"peer":null}';
SET LOCAL test.run_a='{"timeMs":10000,"points":[{"ms":0,"m":0},{"ms":2500,"m":23.5},{"ms":5000,"m":48},{"ms":7500,"m":75},{"ms":10000,"m":100}]}';
SET LOCAL test.run_b='{"timeMs":11000,"points":[{"ms":0,"m":0},{"ms":3000,"m":25},{"ms":5500,"m":50},{"ms":8200,"m":76},{"ms":11000,"m":100}]}';

SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $preflight$
DECLARE a uuid:=auth.uid(); d uuid:=current_setting('test.d')::uuid; closed jsonb:=current_setting('test.closed')::jsonb;
BEGIN
 IF public.duel_replay(a,d,'status',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'take',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'share',current_setting('test.run_a')::jsonb) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'look_support',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'share_look',current_setting('test.run_a')::jsonb||
     jsonb_build_object('look',current_setting('test.look')::jsonb)) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Stored data without a cleanup worker'; END IF;
 BEGIN
  PERFORM public.duel_replay(current_setting('test.b')::uuid,d,'status',NULL);
  RAISE EXCEPTION 'Impersonation allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 BEGIN
  PERFORM public.duel_replay(a,d,'status',NULL);
  RAISE EXCEPTION 'Wrong session accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$preflight$;
RESET ROLE;
SELECT runnit_private.cleanup_duel_replays();
-- A successful first sweep is not a permanent permission to store traces.
-- A stale or impossible future receipt must block the very same valid request.
SAVEPOINT worker_outage;
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
UPDATE runnit_private.duel_replay_sweep SET last_ok=clock_timestamp()-interval '121 seconds';
SET LOCAL ROLE authenticated;
DO $stale_worker$
BEGIN
 IF public.duel_replay(auth.uid(),current_setting('test.d')::uuid,'status',NULL)
    IS DISTINCT FROM current_setting('test.closed')::jsonb
 OR public.duel_replay(auth.uid(),current_setting('test.d')::uuid,'share',current_setting('test.run_a')::jsonb)
    IS DISTINCT FROM current_setting('test.closed')::jsonb
 THEN RAISE EXCEPTION 'Stale worker allowed new traces'; END IF;
END
$stale_worker$;
RESET ROLE;
UPDATE runnit_private.duel_replay_sweep SET last_ok=clock_timestamp()+interval '1 hour';
SET LOCAL ROLE authenticated;
DO $future_worker$
BEGIN
 IF public.duel_replay(auth.uid(),current_setting('test.d')::uuid,'status',NULL)
    IS DISTINCT FROM current_setting('test.closed')::jsonb
 OR public.duel_replay(auth.uid(),current_setting('test.d')::uuid,'share',current_setting('test.run_a')::jsonb)
    IS DISTINCT FROM current_setting('test.closed')::jsonb
 THEN RAISE EXCEPTION 'Future worker receipt allowed new traces'; END IF;
END
$future_worker$;
RESET ROLE;
DO $no_storage$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.duel_replays) THEN RAISE EXCEPTION 'Worker outage retained traces'; END IF;
 IF runnit_private.cleanup_duel_replays()<>0 THEN RAISE EXCEPTION 'Unexpected sweep backlog'; END IF;
END
$no_storage$;
SET LOCAL ROLE authenticated;
DO $restored_worker$
BEGIN
 IF public.duel_replay(auth.uid(),current_setting('test.d')::uuid,'status',NULL)
    IS DISTINCT FROM current_setting('test.available')::jsonb
 THEN RAISE EXCEPTION 'Healthy worker failed to restore the consent offer'; END IF;
 IF public.duel_replay(auth.uid(),current_setting('test.d')::uuid,'share',current_setting('test.run_a')::jsonb)
    IS DISTINCT FROM current_setting('test.waiting')::jsonb
 THEN RAISE EXCEPTION 'Healthy worker failed to restore sharing'; END IF;
END
$restored_worker$;
-- Stop cleanup after one runner has consented. The other runner must
-- not be invited to send data. The first runner must still be able to
-- confirm and withdraw the pending consent without a working scheduler.
RESET ROLE;
UPDATE runnit_private.duel_replay_sweep SET last_ok=clock_timestamp()-interval '121 seconds';
SET LOCAL ROLE authenticated;
DO $partial_outage$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; d uuid:=current_setting('test.d')::uuid;
 closed jsonb:=current_setting('test.closed')::jsonb;
BEGIN
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 IF public.duel_replay(b,d,'status',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(b,d,'take',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(b,d,'share',current_setting('test.run_b')::jsonb) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'One-sided consent invited an upload during a cleanup outage'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 IF public.duel_replay(a,d,'status',NULL) IS DISTINCT FROM current_setting('test.waiting')::jsonb
 THEN RAISE EXCEPTION 'Waiting runner lost sight of pending consent'; END IF;
 IF public.duel_replay(a,d,'revoke',NULL) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Consent unavailable for withdrawal during a cleanup outage'; END IF;
END
$partial_outage$;
RESET ROLE;
DO $cleared$
BEGIN
 IF NOT EXISTS(SELECT FROM runnit_private.duel_replays WHERE duel_id=current_setting('test.d')::uuid
   AND run_lo IS NULL AND run_hi IS NULL AND tag_lo IS NULL AND tag_hi IS NULL)
 THEN RAISE EXCEPTION 'Revocation must leave only an empty receipt'; END IF;
END
$cleared$;
ROLLBACK TO SAVEPOINT worker_outage;
RELEASE SAVEPOINT worker_outage;
SET LOCAL ROLE authenticated;
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $invalid$
DECLARE a uuid:=auth.uid(); d uuid:=current_setting('test.d')::uuid;
 closed jsonb:=current_setting('test.closed')::jsonb; body jsonb:=current_setting('test.run_a')::jsonb;
 bad jsonb; suffix integer;
BEGIN
 FOREACH suffix IN ARRAY ARRAY[92,94,95,96,97] LOOP
  IF public.duel_replay(a,('20000000-0000-4000-8000-0000000000'||suffix)::uuid,'status',NULL)
   IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Unsupported, historical or incomplete pair %',suffix; END IF;
 END LOOP;
 IF public.duel_replay(a,'20000000-0000-4000-8000-000000000097','look_support',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(a,'20000000-0000-4000-8000-000000000097','share_look',
    body||jsonb_build_object('look',current_setting('test.look')::jsonb)) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Expired look exchange opened'; END IF;
 IF public.duel_replay(a,d,'take',body) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'share',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'unknown',NULL) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Invalid action accepted'; END IF;
 FOREACH bad IN ARRAY ARRAY[
  'null'::jsonb,'[]'::jsonb,'{}'::jsonb,body||'{"latitude":0}'::jsonb,
  body||'{"timeMs":10001}'::jsonb,body||'{"points":[{"ms":0,"m":0},{"ms":10000,"m":100}]}'::jsonb,
  jsonb_set(body,'{points,1,longitude}','12'),jsonb_set(body,'{points,1,ms}','"2500"'),
  jsonb_set(body,'{points,1,ms}','2500.5'),jsonb_set(body,'{points,1,ms}','3001'),
  jsonb_set(body,'{points,2,ms}','2500'),jsonb_set(body,'{points,2,m}','100'),
  jsonb_set(body,'{points,2,m}','-0.1'),jsonb_set(body,'{points,0,m}','1'),
  jsonb_set(body,'{points,4,m}','101'),jsonb_set(body,'{points,4,ms}','9999'),
  jsonb_set(body,'{points,1}','null'),jsonb_set(body,'{points,1,m}','null'),
  current_setting('test.run_b')::jsonb
 ] LOOP
  IF public.duel_replay(a,d,'share',bad) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Invalid trace accepted'; END IF;
 END LOOP;
 IF public.duel_replay(a,d,'status',NULL) IS DISTINCT FROM current_setting('test.available')::jsonb
 THEN RAISE EXCEPTION 'Malformed request wrote state'; END IF;
END
$invalid$;

-- A look cannot be added by accident, hidden in a normal share or changed
-- after a lost response. Both users decide separately in this one duel.
SAVEPOINT look_pair;
DO $look_pair$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; d uuid:=current_setting('test.d')::uuid;
 ra jsonb:=current_setting('test.run_a')::jsonb; rb jsonb:=current_setting('test.run_b')::jsonb;
 hi jsonb:=current_setting('test.look')::jsonb; bad jsonb; res jsonb;
 styled_a jsonb:=ra||jsonb_build_object('look',hi);
 styled_b jsonb:=rb||'{"look":[0,0,0,0,0,0,0,0,0,0,0,0]}'::jsonb;
 waiting jsonb:=current_setting('test.waiting')::jsonb; ready jsonb:=current_setting('test.ready')::jsonb;
 closed jsonb:=current_setting('test.closed')::jsonb; available jsonb:=current_setting('test.available')::jsonb;
BEGIN
 IF public.duel_replay(a,d,'look_support',NULL) IS DISTINCT FROM available
 OR public.duel_replay(a,d,'look_support',styled_a) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'take_look',styled_a) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'share',styled_a) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'share_look',ra) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'share_look',styled_a||'{"image":"x"}'::jsonb) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Invalid look action or payload accepted'; END IF;
 FOREACH bad IN ARRAY ARRAY['null'::jsonb,'{}'::jsonb,hi-11,hi||'[0]'::jsonb,
    jsonb_set(hi,'{1}','-1'),jsonb_set(hi,'{1}','0.5'),jsonb_set(hi,'{1}','"1"'),
    jsonb_set(hi,'{1}','true'),jsonb_set(hi,'{1}','null'),jsonb_set(hi,'{1}','{"id":1}')] LOOP
  IF public.duel_replay(a,d,'share_look',jsonb_set(styled_a,'{look}',bad)) IS DISTINCT FROM closed
  THEN RAISE EXCEPTION 'Malformed replay look accepted'; END IF;
 END LOOP;
 FOR n IN 0..11 LOOP
  bad:=jsonb_set(styled_a,ARRAY['look',n::text],to_jsonb((hi->>n)::integer+1));
  IF public.duel_replay(a,d,'share_look',bad) IS DISTINCT FROM closed
  THEN RAISE EXCEPTION 'Creator index % accepted out of bounds',n; END IF;
 END LOOP;
 IF public.duel_replay(a,d,'status',NULL) IS DISTINCT FROM available THEN RAISE EXCEPTION 'Implicit share'; END IF;
 IF public.duel_replay(a,d,'share_look',styled_a) IS DISTINCT FROM waiting THEN RAISE EXCEPTION 'First look'; END IF;
 IF public.duel_replay(a,d,'share_look',styled_a) IS DISTINCT FROM waiting
 OR public.duel_replay(a,d,'share_look',jsonb_set(styled_a,'{look,0}','0')) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'share',ra) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'take_look',NULL) IS DISTINCT FROM waiting
 THEN RAISE EXCEPTION 'First look consent changed'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 IF public.duel_replay(b,d,'take_look',NULL) IS DISTINCT FROM available
 THEN RAISE EXCEPTION 'One-sided look disclosure'; END IF;
 IF public.duel_replay(b,d,'share_look',styled_b) IS DISTINCT FROM ready THEN RAISE EXCEPTION 'Second look'; END IF;
 IF public.duel_replay(b,d,'status',NULL) IS DISTINCT FROM ready
 OR public.duel_replay(b,d,'look_support',NULL) IS DISTINCT FROM available
 OR (public.duel_replay(b,d,'take',NULL)-'remainingMs') IS DISTINCT FROM
    jsonb_build_object('state','ready','mine',rb,'peer',ra)
 THEN RAISE EXCEPTION 'Look disclosed over legacy channel'; END IF;
 res:=public.duel_replay(b,d,'take_look',NULL);
 IF (res-'remainingMs') IS DISTINCT FROM jsonb_build_object('state','ready','mine',styled_b,'peer',styled_a)
 OR ((res->>'remainingMs')::integer BETWEEN 1 AND 561000) IS NOT TRUE
 THEN RAISE EXCEPTION 'Wrong look pair or deadline'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000093',true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000093',true);
 IF public.duel_replay(auth.uid(),d,'take_look',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(auth.uid(),d,'look_support',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(auth.uid(),d,'share_look',styled_a) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Third party reached a look'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000094',true);
 IF public.duel_replay(a,d,'take_look',NULL) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Replaced login'; END IF;
 IF public.duel_replay(a,d,'revoke',NULL) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Look withdrawal'; END IF;
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 IF public.duel_replay(a,d,'share_look',styled_a) IS DISTINCT FROM closed
 OR public.duel_replay(a,d,'take_look',NULL) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Revived look'; END IF;
END
$look_pair$;
RESET ROLE;
DO $cleared_looks$
BEGIN
 IF NOT EXISTS(SELECT FROM runnit_private.duel_replays WHERE duel_id=current_setting('test.d')::uuid
   AND run_lo IS NULL AND run_hi IS NULL AND tag_lo IS NULL AND tag_hi IS NULL)
 THEN RAISE EXCEPTION 'Look withdrawal retained data'; END IF;
END
$cleared_looks$;
ROLLBACK TO SAVEPOINT look_pair;
RELEASE SAVEPOINT look_pair;

-- Two independent decisions with no contact row. The first response is
-- treated as lost. A read recovers it, never substituting a new trace.
DO $pair$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; d uuid:=current_setting('test.d')::uuid;
 ra jsonb:=current_setting('test.run_a')::jsonb; rb jsonb:=current_setting('test.run_b')::jsonb;
 waiting jsonb:=current_setting('test.waiting')::jsonb; ready jsonb:=current_setting('test.ready')::jsonb;
 closed jsonb:=current_setting('test.closed')::jsonb; expected jsonb; response jsonb;
 -- Duel 91 began 50 seconds before transaction start. B finished 11 seconds later.
 deadline timestamptz:=now()-interval '39 seconds'+interval '10 minutes';
 before_take timestamptz; remaining integer; previous integer:=600000;
BEGIN
 IF public.duel_replay(a,d,'share',ra) IS DISTINCT FROM waiting THEN RAISE EXCEPTION 'First consent'; END IF;
 IF public.duel_replay(a,d,'status',NULL) IS DISTINCT FROM waiting
 OR public.duel_replay(a,d,'share',ra) IS DISTINCT FROM waiting
 OR public.duel_replay(a,d,'take',NULL) IS DISTINCT FROM waiting
 OR public.duel_replay(a,d,'share',jsonb_set(ra,'{points,1,m}','24')) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Incomplete consent or replay overwritten'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 IF public.duel_replay(b,d,'take',NULL) IS DISTINCT FROM current_setting('test.available')::jsonb
 THEN RAISE EXCEPTION 'One-sided disclosure'; END IF;
 IF public.duel_replay(b,d,'share',rb) IS DISTINCT FROM ready THEN RAISE EXCEPTION 'Second consent'; END IF;
 expected:=jsonb_build_object('state','ready','mine',rb,'peer',ra);
 FOR attempt IN 1..2 LOOP
  IF public.duel_replay(b,d,'status',NULL) IS DISTINCT FROM ready
  OR public.duel_replay(b,d,'share',rb) IS DISTINCT FROM ready
  THEN RAISE EXCEPTION 'Status or repeated consent disclosed replay data'; END IF;
  before_take:=clock_timestamp();
  response:=public.duel_replay(b,d,'take',NULL);
  remaining:=(response->>'remainingMs')::integer;
  IF remaining IS NULL OR remaining NOT BETWEEN 1 AND previous
  OR response IS DISTINCT FROM (expected||jsonb_build_object('remainingMs',remaining))
  OR remaining NOT BETWEEN floor(extract(epoch FROM (deadline-clock_timestamp()))*1000)
                        AND floor(extract(epoch FROM (deadline-before_take))*1000)
  THEN RAISE EXCEPTION 'Repeated take changed the pair or its original deadline'; END IF;
  previous:=remaining;
 END LOOP;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000093',true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000093',true);
 IF public.duel_replay(auth.uid(),d,'take',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(auth.uid(),d,'revoke',NULL) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Third party could access the exchange'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000094',true);
 IF public.duel_replay(a,d,'take',NULL) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Replaced session read'; END IF;
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 response:=public.duel_replay(a,d,'take',NULL);
 remaining:=(response->>'remainingMs')::integer;
 IF remaining IS NULL OR remaining NOT BETWEEN 1 AND previous
 OR response IS DISTINCT FROM jsonb_build_object('state','ready','mine',ra,'peer',rb,'remainingMs',remaining)
 THEN RAISE EXCEPTION 'First runner did not get original pair'; END IF;
END
$pair$;
RESET ROLE;

-- The earlier session expiry caps both perspectives without changing the
-- retention deadline. Exercise either side as the owner of that session.
SAVEPOINT session_limit;
UPDATE auth.sessions SET not_after=now()+interval '3 minutes'
 WHERE id='10000000-0000-4000-8000-000000000091';
UPDATE auth.sessions SET not_after=now()+interval '5 minutes'
 WHERE id='10000000-0000-4000-8000-000000000092';
SET LOCAL ROLE authenticated;
DO $limited$
DECLARE d uuid:=current_setting('test.d')::uuid; response jsonb;
 deadline timestamptz:=now()+interval '3 minutes'; before_take timestamptz; remaining integer;
BEGIN
 FOR attempt IN 1..2 LOOP
  IF attempt=2 THEN
   PERFORM set_config('test.actor',current_setting('test.b'),true);
   PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
  END IF;
  before_take:=clock_timestamp();
  response:=public.duel_replay(auth.uid(),d,'take',NULL);
  remaining:=(response->>'remainingMs')::integer;
  IF response->>'state' IS DISTINCT FROM 'ready' OR remaining IS NULL OR remaining<1
  OR remaining NOT BETWEEN floor(extract(epoch FROM (deadline-clock_timestamp()))*1000)
                        AND floor(extract(epoch FROM (deadline-before_take))*1000)
  THEN RAISE EXCEPTION 'Take ignored the earlier session expiry'; END IF;
 END LOOP;
END
$limited$;
RESET ROLE;
DO $expiry$
BEGIN
 IF (SELECT expires_at FROM runnit_private.duel_replays WHERE duel_id=current_setting('test.d')::uuid)
    IS DISTINCT FROM (SELECT max(created_at)+interval '10 minutes' FROM public.duel_results
                      WHERE duel_id=current_setting('test.d')::uuid)
 THEN RAISE EXCEPTION 'Consent or take changed the stored expiry'; END IF;
END
$expiry$;
-- B remains signed in. A's session can have at most a fraction of a
-- millisecond left when the RPC runs, so no pair may be disclosed.
UPDATE auth.sessions SET not_after=clock_timestamp()+interval '500 microseconds'
 WHERE id='10000000-0000-4000-8000-000000000091';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $too_late$
BEGIN
 IF public.duel_replay(auth.uid(),current_setting('test.d')::uuid,'take',NULL)
    IS DISTINCT FROM current_setting('test.closed')::jsonb
 THEN RAISE EXCEPTION 'Replay disclosed without a full remaining millisecond'; END IF;
END
$too_late$;
RESET ROLE;
ROLLBACK TO session_limit;

SET LOCAL ROLE authenticated;
DO $revoke$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; d uuid:=current_setting('test.d')::uuid;
 ra jsonb:=current_setting('test.run_a')::jsonb; closed jsonb:=current_setting('test.closed')::jsonb;
BEGIN
 IF public.duel_replay(a,d,'revoke',NULL) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Revocation'; END IF;
 IF public.duel_replay(a,d,'share',ra) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Late upload revived consent'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 IF public.duel_replay(b,d,'take',NULL) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Peer read after revoke'; END IF;
END
$revoke$;
RESET ROLE;
DO $erase$
BEGIN
 IF (SELECT count(*) FROM runnit_private.duel_replays)<>1
 OR EXISTS(SELECT FROM runnit_private.duel_replays WHERE run_lo IS NOT NULL OR run_hi IS NOT NULL
          OR tag_lo IS NOT NULL OR tag_hi IS NOT NULL)
 OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 THEN RAISE EXCEPTION 'Revocation retained samples, or sharing created a contact'; END IF;
END
$erase$;

SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $modern$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; d uuid; m integer; body jsonb;
 waiting jsonb:=current_setting('test.waiting')::jsonb; closed jsonb:=current_setting('test.closed')::jsonb;
BEGIN
 -- A plateau and a reversal are valid. A confirming fix may overshoot.
 FOREACH m IN ARRAY ARRAY[60,50] LOOP
  d:=CASE WHEN m=60 THEN '20000000-0000-4000-8000-000000000092'::uuid
                    ELSE '20000000-0000-4000-8000-000000000093'::uuid END;
  body:='{"timeMs":10000,"points":[{"ms":0,"m":0},{"ms":2500,"m":18},{"ms":5000,"m":18},{"ms":7500,"m":16},{"ms":10000,"m":50}]}';
  body:=jsonb_set(body,'{points,4,m}',to_jsonb(m));
  -- Carry a pending 50 m look through the account deletion and stop tests.
  IF m=50 THEN body:=body||jsonb_build_object('look',current_setting('test.look')::jsonb); END IF;
  IF public.duel_replay(a,d,CASE WHEN m=50 THEN 'share_look' ELSE 'share' END,body) IS DISTINCT FROM waiting
  THEN RAISE EXCEPTION 'Valid trace rejected for %',m; END IF;
  IF m=60 THEN PERFORM set_config('test.run_a60',body::text,true); END IF;
 END LOOP;
 d:='20000000-0000-4000-8000-000000000098';
 IF public.duel_replay(a,d,'revoke',NULL) IS DISTINCT FROM closed THEN RAISE EXCEPTION 'Early revoke'; END IF;
 IF public.duel_replay(a,d,'share',current_setting('test.run_a')::jsonb) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Out-of-order consent'; END IF;
 d:='20000000-0000-4000-8000-000000000099';
 IF public.duel_replay(a,d,'share_look',current_setting('test.run_a')::jsonb||
    jsonb_build_object('look',current_setting('test.look')::jsonb)) IS DISTINCT FROM waiting
 THEN RAISE EXCEPTION 'Expected waiting session'; END IF;
END
$modern$;

-- Keep A's waiting trace for the contact-block test below. Simulate 951
-- by dropping only the capability header, keeping both live logins intact.
SAVEPOINT mixed_replay;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $mixed_replay$
DECLARE d uuid:='20000000-0000-4000-8000-000000000092';
 modern text:=current_setting('request.headers');
 ra jsonb:=current_setting('test.run_a60')::jsonb;
 rb jsonb:='{"timeMs":11000,"points":[{"ms":0,"m":0},{"ms":3000,"m":15},{"ms":5500,"m":30},{"ms":8200,"m":45},{"ms":11000,"m":60}]}';
 ready jsonb:=current_setting('test.ready')::jsonb; closed jsonb:=current_setting('test.closed')::jsonb;
 response jsonb; remaining integer; previous integer:=600000;
BEGIN
 PERFORM set_config('request.headers','{}',true);
 IF public.duel_replay(auth.uid(),d,'share',rb) IS DISTINCT FROM closed
 OR public.duel_replay(auth.uid(),d,'look_support',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(auth.uid(),d,'share_look',rb||jsonb_build_object('look',current_setting('test.look')::jsonb))
    IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Headerless 60 m consent accepted'; END IF;
 PERFORM set_config('request.headers',modern,true);
 IF public.duel_replay(auth.uid(),d,'take',NULL) IS DISTINCT FROM current_setting('test.available')::jsonb
 THEN RAISE EXCEPTION 'Rejected consent changed the 60 m exchange'; END IF;
 IF public.duel_replay(auth.uid(),d,'share',rb) IS DISTINCT FROM ready
 THEN RAISE EXCEPTION 'Second 60 m consent failed'; END IF;
 FOR perspective IN 1..2 LOOP
  IF perspective=2 THEN
   PERFORM set_config('test.actor',current_setting('test.a'),true);
   PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
  END IF;
  response:=public.duel_replay(auth.uid(),d,'take',NULL);
  remaining:=(response->>'remainingMs')::integer;
  IF remaining IS NULL OR remaining NOT BETWEEN 1 AND previous
  OR response IS DISTINCT FROM jsonb_build_object('state','ready','remainingMs',remaining,
     'mine',CASE WHEN perspective=1 THEN rb ELSE ra END,'peer',CASE WHEN perspective=1 THEN ra ELSE rb END)
  THEN RAISE EXCEPTION 'Incorrect 60 m replay for perspective %',perspective; END IF;
  previous:=remaining;
 END LOOP;
 PERFORM set_config('request.headers','{}',true);
 IF public.duel_replay(auth.uid(),d,'status',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(auth.uid(),d,'take',NULL) IS DISTINCT FROM closed
 OR public.duel_replay(auth.uid(),d,'share',ra) IS DISTINCT FROM closed
 OR public.duel_replay(auth.uid(),d,'take_look',NULL) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Headerless request accessed the 60 m pair'; END IF;
 PERFORM set_config('request.headers',modern,true);
 IF public.duel_replay(auth.uid(),d,'status',NULL) IS DISTINCT FROM ready
 THEN RAISE EXCEPTION 'Missing header invalidated 60 m consent'; END IF;
 PERFORM set_config('request.headers','{}',true);
 IF public.duel_replay(auth.uid(),d,'revoke',NULL) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Headerless revocation disclosed data'; END IF;
 PERFORM set_config('request.headers',modern,true);
 IF public.duel_replay(auth.uid(),d,'share',ra) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION '60 m consent revived after headerless revocation'; END IF;
 PERFORM set_config('test.actor',current_setting('test.b'),true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 IF public.duel_replay(auth.uid(),d,'take',NULL) IS DISTINCT FROM closed
 THEN RAISE EXCEPTION 'Peer retrieved 60 m replay after headerless revocation'; END IF;
END
$mixed_replay$;
RESET ROLE;
DO $mixed_erasure$
BEGIN
 IF NOT EXISTS(SELECT FROM runnit_private.duel_replays WHERE duel_id='20000000-0000-4000-8000-000000000092'
    AND run_lo IS NULL AND run_hi IS NULL AND tag_lo IS NULL AND tag_hi IS NULL)
 THEN RAISE EXCEPTION 'Headerless 60 m revocation did not leave a cleared receipt'; END IF;
END
$mixed_erasure$;
ROLLBACK TO SAVEPOINT mixed_replay;
RELEASE SAVEPOINT mixed_replay;
RESET ROLE;
-- A deleted 60 m duel must not erase the other four replay receipts,
-- either profile or the unrelated 50 m result pair. Synthetic rows only.
SAVEPOINT erase_duel;
DO $erase_duel$
DECLARE
 target constant uuid:='20000000-0000-4000-8000-000000000092';
 other constant uuid:='20000000-0000-4000-8000-000000000093';
 untouched jsonb;
BEGIN
 SELECT jsonb_agg(r ORDER BY r.duel_id) INTO untouched FROM runnit_private.duel_replays r
 WHERE r.duel_id<>target;
 IF jsonb_array_length(untouched) IS DISTINCT FROM 4
 OR NOT EXISTS(SELECT FROM runnit_private.duel_replays WHERE duel_id=target AND run_lo IS NOT NULL)
 THEN RAISE EXCEPTION 'Missing replay cascade fixture'; END IF;
 DELETE FROM public.duels WHERE id=target;
 IF NOT FOUND OR EXISTS(SELECT FROM runnit_private.duel_replays WHERE duel_id=target)
 OR (SELECT jsonb_agg(r ORDER BY r.duel_id) FROM runnit_private.duel_replays r) IS DISTINCT FROM untouched
 OR (SELECT count(*) FROM public.users WHERE id IN (current_setting('test.a')::uuid,current_setting('test.b')::uuid))<>2
 OR (SELECT count(*) FROM public.duel_results WHERE duel_id=other)<>2
 THEN RAISE EXCEPTION 'Incorrect replay cascade for one duel'; END IF;
END
$erase_duel$;
ROLLBACK TO erase_duel;
RELEASE SAVEPOINT erase_duel;
\echo [replay-cascade] one 60 m replay removed, four other receipts, two profiles and both 50 m results preserved
SAVEPOINT erase_profile;
DELETE FROM auth.users WHERE id=current_setting('test.b')::uuid;
DO $erasure$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.duel_replays) THEN RAISE EXCEPTION 'Deleted account retained replay'; END IF;
END
$erasure$;
ROLLBACK TO erase_profile;
-- Use an auth deletion, not a client flag, to invalidate the first consent.
DELETE FROM auth.sessions WHERE id='10000000-0000-4000-8000-000000000091';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $stale$
BEGIN
 IF public.duel_replay(auth.uid(),'20000000-0000-4000-8000-000000000099','share',current_setting('test.run_b')::jsonb)
 IS DISTINCT FROM current_setting('test.closed')::jsonb
 THEN RAISE EXCEPTION 'Peer authenticated against a revoked session'; END IF;
END
$stale$;
RESET ROLE;
DO $session$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.duel_replays WHERE duel_id='20000000-0000-4000-8000-000000000099'
   AND (run_lo IS NOT NULL OR run_hi IS NOT NULL)) THEN RAISE EXCEPTION 'Stale session data retained'; END IF;
END
$session$;
-- Stop before any contact request. Both pending traces must be purged by
-- the trigger, without depending on another RPC, even after an unblock.
SET LOCAL ROLE authenticated;
DO $block$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid(); v uuid;
BEGIN
 v:=(public.rival_contacts(b,'block',a,NULL)#>>'{contacts,0,version}')::uuid;
 IF v IS NULL THEN RAISE EXCEPTION 'Stop not applied'; END IF;
 IF public.rival_contacts(b,'unblock',a,v)->>'ok' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Unblock'; END IF;
END
$block$;
RESET ROLE;
DO $purged$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.duel_replays WHERE run_lo IS NOT NULL OR run_hi IS NOT NULL
           OR tag_lo IS NOT NULL OR tag_hi IS NOT NULL)
 THEN RAISE EXCEPTION 'Contact stop retained replay'; END IF;
END
$purged$;

-- Simulate old receipts on the isolated DB. No clock override in the RPC.
UPDATE runnit_private.duel_replays SET expires_at=clock_timestamp()-interval '1 second';
-- Keep a recent success to exercise backpressure before the heartbeat ages out.
UPDATE runnit_private.duel_replay_sweep SET last_ok=clock_timestamp()-interval '1 second';
DO $cleanup$
DECLARE last_sweep timestamptz;
BEGIN
 SELECT last_ok INTO STRICT last_sweep FROM runnit_private.duel_replay_sweep;
 BEGIN
  PERFORM runnit_private.cleanup_duel_replays(501);
  RAISE EXCEPTION 'Unbounded cleanup permitted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF runnit_private.cleanup_duel_replays(2)<>2 THEN RAISE EXCEPTION 'Batch limit'; END IF;
 IF EXISTS(SELECT FROM runnit_private.duel_replay_sweep)
 THEN RAISE EXCEPTION 'Partial batch left uploads enabled'; END IF;
 IF runnit_private.cleanup_duel_replays()<>3 THEN RAISE EXCEPTION 'Remaining receipts'; END IF;
 IF NOT EXISTS(SELECT FROM runnit_private.duel_replay_sweep
               WHERE last_ok>last_sweep AND last_ok BETWEEN clock_timestamp()-interval '2 minutes' AND clock_timestamp())
 THEN RAISE EXCEPTION 'Completed sweep lacks current confirmation'; END IF;
 IF EXISTS(SELECT FROM runnit_private.duel_replays)
 OR (SELECT count(*) FROM public.duels)<>9 OR (SELECT count(*) FROM public.duel_results)<>17
 OR EXISTS(SELECT FROM public.duel_results WHERE metrics_json IS NOT NULL)
 THEN RAISE EXCEPTION 'Cleanup failed or changed race evidence'; END IF;
END
$cleanup$;
ROLLBACK;
