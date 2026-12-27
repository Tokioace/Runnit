-- Disposable PostGIS only, after test_rival_duel_start_race.sh has installed
-- the private start dependencies and removed its rows. No inbox dependency.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM public.archived_personal_duel_times) OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_plans) OR EXISTS(SELECT FROM runnit_private.route_training_slots)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_arrivals) OR EXISTS(SELECT FROM runnit_private.rival_duel_matches)
 THEN RAISE EXCEPTION 'Empty isolated private start fixture required'; END IF;
END
$guard$;
\ir rival_calendar.sql
DO $acl$
DECLARE rpc regprocedure:='public.rival_calendar(uuid)'::regprocedure;
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND proowner='postgres'::regrole
   AND prosecdef AND provolatile='v' AND 'search_path=pg_catalog'=ANY(proconfig))
 OR NOT has_function_privilege('authenticated',rpc,'EXECUTE')
 OR has_function_privilege('anon',rpc,'EXECUTE') OR has_function_privilege('service_role',rpc,'EXECUTE')
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_table_privilege('authenticated','runnit_private.rival_duel_plans','SELECT')
 OR has_table_privilege('authenticated','runnit_private.rival_contacts','SELECT')
 THEN RAISE EXCEPTION 'Unexpected calendar access'; END IF;
END
$acl$;

-- A occupies both sides of the canonical pair order. D has no race history.
SET LOCAL test.a='00000000-0000-4000-8000-000000000072';
SET LOCAL test.b='00000000-0000-4000-8000-000000000071';
SET LOCAL test.c='00000000-0000-4000-8000-000000000073';
SET LOCAL test.d='00000000-0000-4000-8000-000000000074';
INSERT INTO auth.users(id,email,raw_user_meta_data)
 SELECT current_setting('test.'||runner)::uuid,runner||'@example.invalid',
  jsonb_build_object('display_name','Runner'||runner)
 FROM unnest(ARRAY['a','b','c','d']) AS users(runner);
INSERT INTO auth.sessions SELECT ('1'||substr(id::text,2))::uuid,id,NULL FROM auth.users;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(host_user_id,challenger_user_id,max_distance_km,target_distance_m,status,
 created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT current_setting('test.a')::uuid,current_setting('test.'||runner)::uuid,1,50,'completed',
  now()-interval '2 hours',now()-interval '1 hour',now()-interval '119 minutes',now()-interval '118 minutes',true,true
 FROM unnest(ARRAY['b','c']) AS users(runner);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds'
 FROM public.duels d CROSS JOIN LATERAL (VALUES (d.host_user_id,10500),(d.challenger_user_id,11000)) v(runner,ms);

CREATE SCHEMA calendar_fixture;
GRANT USAGE ON SCHEMA calendar_fixture TO authenticated;
CREATE FUNCTION calendar_fixture.login(runner text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $login$
DECLARE account text:=current_setting('test.'||runner);
BEGIN
 PERFORM set_config('test.actor',account,true);
 PERFORM set_config('test.session','1'||substr(account,2),true);
END
$login$;
-- Compare the full response to the caller's own existing list contracts.
-- Never invoke the per-peer list on an expired plan: it would clean it up.
CREATE FUNCTION calendar_fixture.check_entries(runner text,peers text[])
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $check$
DECLARE key_name text; peer uuid; version uuid; plan jsonb; expected jsonb:='[]'; actual jsonb;
BEGIN
 PERFORM calendar_fixture.login(runner);
 actual:=public.rival_calendar(auth.uid());
 FOREACH key_name IN ARRAY peers LOOP
  peer:=current_setting('test.'||key_name)::uuid;
  SELECT (contact->>'version')::uuid INTO STRICT version
    FROM jsonb_array_elements(public.rival_contacts(auth.uid(),'list',NULL,NULL)->'contacts') AS items(contact)
    WHERE contact->>'id'=peer::text AND contact->>'state'='accepted';
  plan:=public.rival_duel_plans(auth.uid(),'list',peer,version,NULL,NULL,NULL,NULL,NULL)->'plan';
  IF version IS NULL OR plan->>'revision' IS NULL THEN RAISE EXCEPTION 'Expected current appointment'; END IF;
  expected:=expected||jsonb_build_array(jsonb_build_object('peer_id',peer,'version',version,'plan',plan));
 END LOOP;
 IF actual IS DISTINCT FROM jsonb_build_object('ok',true,'entries',expected)
 OR public.rival_calendar(auth.uid()) IS DISTINCT FROM actual
 THEN RAISE EXCEPTION 'Calendar visibility, projection, order or repeat read mismatch for %',runner; END IF;
END
$check$;
GRANT EXECUTE ON FUNCTION calendar_fixture.login(text),calendar_fixture.check_entries(text,text[]) TO authenticated;
SET LOCAL ROLE authenticated;
DO $prepare$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
 c uuid:=current_setting('test.c')::uuid; rev uuid; runner text; plan jsonb;
 slot_ms bigint:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint+300000;
BEGIN
 PERFORM calendar_fixture.login('a');
 PERFORM public.rival_contacts(a,'request',b,NULL);
 PERFORM public.rival_contacts(a,'request',c,NULL);
 FOREACH runner IN ARRAY ARRAY['b','c'] LOOP
  PERFORM calendar_fixture.check_entries(runner,'{}');
  rev:=(public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
  rev:=(public.rival_contacts(auth.uid(),'accept',a,rev)#>>'{contacts,0,version}')::uuid;
  IF rev IS NULL THEN RAISE EXCEPTION 'Fixture contact failed'; END IF;
  PERFORM set_config('test.version_'||runner,rev::text,true);
 END LOOP;
 PERFORM calendar_fixture.check_entries('a','{}');
 PERFORM public.rival_duel_plans(a,'propose',b,current_setting('test.version_b')::uuid,
    gen_random_uuid(),NULL,50,ARRAY[slot_ms,slot_ms+600000],NULL);
 PERFORM calendar_fixture.login('c');
 plan:=public.rival_duel_plans(c,'propose',a,current_setting('test.version_c')::uuid,
    gen_random_uuid(),NULL,60,ARRAY[slot_ms],NULL)->'plan';
 PERFORM calendar_fixture.check_entries('a','{b,c}');
 PERFORM calendar_fixture.check_entries('b','{a}');
 PERFORM calendar_fixture.check_entries('c','{a}');
 PERFORM calendar_fixture.check_entries('d','{}');
 PERFORM calendar_fixture.login('a');
 plan:=public.rival_duel_plans(a,'accept',c,current_setting('test.version_c')::uuid,
    (plan->>'id')::uuid,(plan->>'revision')::uuid,NULL,NULL,slot_ms)->'plan';
 IF (plan->>'slot')::bigint IS DISTINCT FROM slot_ms THEN RAISE EXCEPTION 'Fixture acceptance failed'; END IF;
 PERFORM calendar_fixture.check_entries('a','{b,c}');
 PERFORM calendar_fixture.check_entries('c','{a}');
END
$prepare$;
DO $denied$
DECLARE denied constant jsonb:='{"ok":false}'; a uuid:=current_setting('test.a')::uuid;
BEGIN
 PERFORM calendar_fixture.login('d');
 IF public.rival_calendar(a) IS DISTINCT FROM denied OR public.rival_calendar(NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Caller read another calendar'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 IF public.rival_calendar(a) IS DISTINCT FROM denied THEN RAISE EXCEPTION 'Other session accepted'; END IF;
 PERFORM set_config('test.session',gen_random_uuid()::text,true);
 IF public.rival_calendar(a) IS DISTINCT FROM denied THEN RAISE EXCEPTION 'Unknown session accepted'; END IF;
 PERFORM set_config('test.actor','',true);
 IF public.rival_calendar(NULL) IS DISTINCT FROM denied THEN RAISE EXCEPTION 'Unbound actor accepted'; END IF;
END
$denied$;
RESET ROLE;
DO $no_action$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_duel_plans WHERE state='proposed')<>1
 OR (SELECT count(*) FROM runnit_private.rival_duel_plans WHERE state='accepted')<>1
 OR EXISTS(SELECT FROM runnit_private.rival_duel_arrivals) OR EXISTS(SELECT FROM runnit_private.rival_duel_matches)
 OR EXISTS(SELECT FROM runnit_private.route_training_slots) OR (SELECT count(*) FROM public.duels)<>2
 THEN RAISE EXCEPTION 'Calendar read accepted a plan or initiated a race'; END IF;
END
$no_action$;
SAVEPOINT stale;
UPDATE auth.sessions SET not_after=clock_timestamp()-interval '1 minute' WHERE user_id=current_setting('test.a')::uuid;
SET LOCAL ROLE authenticated;
SELECT calendar_fixture.login('a');
DO $expired_login$
BEGIN
 IF public.rival_calendar(auth.uid()) IS DISTINCT FROM '{"ok":false}'::jsonb
 THEN RAISE EXCEPTION 'Expired login read calendar'; END IF;
END
$expired_login$;
ROLLBACK TO stale;

SAVEPOINT expiry;
-- One elapsed alternative is retained while the final option is open.
-- An accepted slot remains visible during its one-hour arrival window.
UPDATE runnit_private.rival_duel_plans SET slots=ARRAY[1::bigint,slots[2]] WHERE state='proposed';
UPDATE runnit_private.rival_duel_plans
 SET slot=floor(extract(epoch FROM now())*1000)::bigint-60000,
     slots=ARRAY[floor(extract(epoch FROM now())*1000)::bigint-60000] WHERE state='accepted';
SET LOCAL ROLE authenticated;
SELECT calendar_fixture.check_entries('a','{b,c}');
RESET ROLE;
UPDATE runnit_private.rival_duel_plans SET slots=ARRAY[1::bigint],slot=CASE WHEN state='accepted' THEN 1 END;
CREATE TEMP TABLE expired_before AS TABLE runnit_private.rival_duel_plans;
SET LOCAL ROLE authenticated;
SELECT calendar_fixture.check_entries('a','{}');
SELECT calendar_fixture.check_entries('b','{}');
SELECT calendar_fixture.check_entries('c','{}');
RESET ROLE;
DO $read_only$
BEGIN
 IF (SELECT count(*) FROM expired_before)<>2
 OR EXISTS(SELECT * FROM expired_before EXCEPT SELECT * FROM runnit_private.rival_duel_plans)
 OR EXISTS(SELECT * FROM runnit_private.rival_duel_plans EXCEPT SELECT * FROM expired_before)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_arrivals) OR EXISTS(SELECT FROM runnit_private.rival_duel_matches)
 OR EXISTS(SELECT FROM runnit_private.route_training_slots) OR (SELECT count(*) FROM public.duels)<>2
 THEN RAISE EXCEPTION 'Calendar mutated a plan, reserved a slot or initiated a duel'; END IF;
END
$read_only$;
ROLLBACK TO expiry;

SAVEPOINT no_evidence;
UPDATE public.duel_results SET created_at=clock_timestamp()+interval '1 day'
 WHERE user_id=current_setting('test.b')::uuid;
SET LOCAL ROLE authenticated;
SELECT calendar_fixture.check_entries('a','{c}');
SELECT calendar_fixture.check_entries('b','{}');
ROLLBACK TO no_evidence;

SAVEPOINT stopped;
SET LOCAL ROLE authenticated;
SELECT calendar_fixture.login('c');
SELECT public.rival_contacts(auth.uid(),'block',current_setting('test.a')::uuid,current_setting('test.version_c')::uuid);
SELECT calendar_fixture.check_entries('a','{b}');
SELECT calendar_fixture.check_entries('c','{}');
ROLLBACK TO stopped;

SAVEPOINT reconnect;
SET LOCAL ROLE authenticated;
DO $new_pair$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
 old_version uuid:=current_setting('test.version_b')::uuid; fresh uuid;
BEGIN
 PERFORM calendar_fixture.login('a');
 PERFORM public.rival_contacts(a,'remove',b,old_version);
 PERFORM calendar_fixture.check_entries('b','{}');
 fresh:=(public.rival_contacts(b,'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 fresh:=(public.rival_contacts(b,'request',a,fresh)#>>'{contacts,0,version}')::uuid;
 PERFORM calendar_fixture.login('a');
 fresh:=(public.rival_contacts(a,'accept',b,fresh)#>>'{contacts,0,version}')::uuid;
 IF fresh IS NULL OR fresh=old_version THEN RAISE EXCEPTION 'Contact incarnation did not change'; END IF;
 PERFORM calendar_fixture.check_entries('a','{c}');
 PERFORM calendar_fixture.check_entries('b','{}');
 PERFORM public.rival_duel_plans(b,'propose',a,fresh,gen_random_uuid(),NULL,100,
   ARRAY[floor(extract(epoch FROM clock_timestamp())*1000)::bigint+300000],NULL);
 PERFORM calendar_fixture.check_entries('a','{b,c}');
END
$new_pair$;
RESET ROLE;
-- Simulate a stale plan even if normal cleanup never leaves such a row.
UPDATE runnit_private.rival_duel_plans SET contact_version=current_setting('test.version_b')::uuid
 WHERE lo=current_setting('test.b')::uuid;
SET LOCAL ROLE authenticated;
SELECT calendar_fixture.check_entries('a','{c}');
SELECT calendar_fixture.check_entries('b','{}');
ROLLBACK TO reconnect;

SAVEPOINT withdrawn;
SET LOCAL ROLE authenticated;
DO $withdraw$
DECLARE a uuid:=current_setting('test.a')::uuid; c uuid:=current_setting('test.c')::uuid;
 version uuid:=current_setting('test.version_c')::uuid; plan jsonb;
BEGIN
 PERFORM calendar_fixture.login('a');
 plan:=public.rival_duel_plans(a,'list',c,version,NULL,NULL,NULL,NULL,NULL)->'plan';
 PERFORM public.rival_duel_plans(a,'decline',c,version,(plan->>'id')::uuid,
    (plan->>'revision')::uuid,NULL,NULL,NULL);
 PERFORM calendar_fixture.check_entries('a','{b}');
 PERFORM calendar_fixture.check_entries('c','{}');
END
$withdraw$;
ROLLBACK TO withdrawn;

-- Only two explicit check-ins consume a valid appointment. A waiting
-- arrival, its generation and its session never appear in the calendar.
SAVEPOINT paired;
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $start$
DECLARE a uuid:=current_setting('test.a')::uuid; c uuid:=current_setting('test.c')::uuid;
 version uuid:=current_setting('test.version_c')::uuid; plan jsonb;
BEGIN
 PERFORM calendar_fixture.login('a');
 plan:=public.rival_duel_plans(a,'list',c,version,NULL,NULL,NULL,NULL,NULL)->'plan';
 IF public.rival_duel_start(a,'arrive',c,version,(plan->>'id')::uuid,(plan->>'revision')::uuid,
    gen_random_uuid(),1)->>'state' IS DISTINCT FROM 'waiting'
 THEN RAISE EXCEPTION 'Expected explicit first arrival'; END IF;
 PERFORM calendar_fixture.check_entries('a','{b,c}');
 PERFORM calendar_fixture.check_entries('c','{a}');
 IF public.rival_duel_start(c,'arrive',a,version,(plan->>'id')::uuid,(plan->>'revision')::uuid,
    gen_random_uuid(),1)->>'state' IS DISTINCT FROM 'matched'
 THEN RAISE EXCEPTION 'Expected explicit pairing'; END IF;
 PERFORM calendar_fixture.check_entries('c','{}');
 PERFORM calendar_fixture.check_entries('a','{b}');
END
$start$;
ROLLBACK TO paired;

DELETE FROM auth.users WHERE id=current_setting('test.c')::uuid;
SET LOCAL ROLE authenticated;
SELECT calendar_fixture.check_entries('a','{b}');
ROLLBACK;
\echo [rival-calendar] current pairs, exact projection, session, expiry, read isolation and erasure passed
