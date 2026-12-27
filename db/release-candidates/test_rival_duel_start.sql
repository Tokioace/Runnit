-- Disposable PostGIS after test_rival_duel_plans.sql. All candidate DDL,
-- changes to the lifecycle function, synthetic sessions and rows roll back.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT 1 FROM auth.sessions) OR EXISTS(SELECT 1 FROM public.duels)
 OR EXISTS(SELECT 1 FROM public.duel_results) OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 THEN RAISE EXCEPTION 'Fresh isolated schema required'; END IF;
END
$guard$;
\ir rival_contacts.sql
\ir rival_messages.sql
\ir rival_reports.sql
\ir rival_duel_plans.sql
-- Historical pair only, used as real evidence by the contacts RPC.
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000091','text-a@example.invalid','{"display_name":"NeonPilot"}'),
 ('00000000-0000-4000-8000-000000000092','text-b@example.invalid','{"display_name":"BlueRush"}'),
 ('00000000-0000-4000-8000-000000000093','text-c@example.invalid','{"display_name":"Outsider"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000091',NULL),
 ('10000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000092',NULL),
 ('10000000-0000-4000-8000-000000000093','00000000-0000-4000-8000-000000000093',NULL);
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 VALUES('20000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000091',
 '00000000-0000-4000-8000-000000000092','SRID=4326;POINT(0 0)',1,60,'completed',
 now()-interval '2 hours',now()-interval '1 hour',now()-interval '119 minutes',now()-interval '118 minutes',true,true);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds'
 FROM public.duels d CROSS JOIN LATERAL (VALUES (d.host_user_id,10500),(d.challenger_user_id,11000)) v(runner,ms);

SET LOCAL test.a='00000000-0000-4000-8000-000000000091';
SET LOCAL test.b='00000000-0000-4000-8000-000000000092';
SET LOCAL test.nonce='30000000-0000-4000-8000-000000000091';
INSERT INTO auth.sessions VALUES ('10000000-0000-4000-8000-000000000094',current_setting('test.a')::uuid,NULL);
CREATE TEMP VIEW race_contract AS
 SELECT (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_proc p WHERE oid IN (
  'public.join_duel(uuid)'::regprocedure,'public.ready_for_duel(uuid)'::regprocedure,
  'public.get_duel_results(uuid)'::regprocedure,'runnit_session_private.can_enter_duel()'::regprocedure,
  'public.route_training_slot(uuid,text,uuid,integer)'::regprocedure)) AS functions,
 (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_policy p WHERE polrelid IN
  ('public.duels'::regclass,'public.users'::regclass,'public.duel_results'::regclass)) AS policies;
CREATE TEMP TABLE prior_contract AS TABLE race_contract;
\ir rival_duel_start.sql
DO $acl$
DECLARE role_name text; tbl text;
 rpc regprocedure:='public.rival_duel_start(uuid,text,uuid,uuid,uuid,uuid,uuid,integer)'::regprocedure;
BEGIN
 IF (SELECT to_jsonb(c) FROM prior_contract c) IS DISTINCT FROM (SELECT to_jsonb(c) FROM race_contract c)
 THEN RAISE EXCEPTION 'Entry, result, slot or RLS contract changed'; END IF;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  FOREACH tbl IN ARRAY ARRAY['rival_duel_arrivals','rival_duel_matches'] LOOP
   IF has_table_privilege(role_name,'runnit_private.'||tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename=tbl)
   OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('runnit_private.'||tbl)::regclass)
   OR EXISTS(SELECT FROM pg_policy WHERE polrelid=('runnit_private.'||tbl)::regclass)
   THEN RAISE EXCEPTION 'Unexpected exposure for % and %',role_name,tbl; END IF;
  END LOOP;
  IF has_function_privilege(role_name,'runnit_private.retire_duel_arrivals()','EXECUTE')
  OR has_function_privilege(role_name,'public.runnit_duel_lifecycle_guard()','EXECUTE')
  OR has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
  OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND prosecdef AND 'search_path=pg_catalog'=ANY(proconfig))
  THEN RAISE EXCEPTION 'Unexpected private start access'; END IF;
 END LOOP;
 -- Even a privileged INSERT cannot skip the single-use admission.
 BEGIN
  INSERT INTO public.duels(host_user_id,challenger_user_id,target_distance_m,max_distance_km,status)
  VALUES(current_setting('test.a')::uuid,current_setting('test.b')::uuid,60,1,'matched');
  RAISE EXCEPTION 'Unbacked matched INSERT allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
END
$acl$;

-- Test helper uses only public RPCs as the current role. C knows all
-- identifiers and still cannot observe the appointment or the match.
CREATE SCHEMA rival_start_fixture;
GRANT USAGE ON SCHEMA rival_start_fixture TO authenticated;
CREATE FUNCTION rival_start_fixture.call_start(action text,gen integer DEFAULT NULL,attempt uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='pg_catalog'
AS $fixture$
 SELECT public.rival_duel_start(auth.uid(),action,
  CASE WHEN auth.uid()=current_setting('test.a')::uuid THEN current_setting('test.b')::uuid
       ELSE current_setting('test.a')::uuid END,
  current_setting('test.contact')::uuid,current_setting('test.nonce')::uuid,
  current_setting('test.revision')::uuid,attempt,gen)
$fixture$;
GRANT EXECUTE ON FUNCTION rival_start_fixture.call_start(text,integer,uuid) TO authenticated;
SET LOCAL test.denied='{"ok":false,"state":"denied","generation":null,"ttl_ms":0,"duel_id":null}';
SET LOCAL test.idle='{"ok":true,"state":"idle","generation":1,"ttl_ms":0,"duel_id":null}';
SET LOCAL test.attempt='40000000-0000-4000-8000-000000000091';
SET LOCAL test.response='40000000-0000-4000-8000-000000000092';
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $prepare$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid;
 pid uuid:=current_setting('test.nonce')::uuid; slot_ms bigint:=floor(extract(epoch FROM now())*1000)::bigint+300000;
 version uuid; rev uuid;
BEGIN
 version:=(public.rival_contacts(a,'request',b,NULL)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 version:=(public.rival_contacts(b,'accept',a,version)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.contact',version::text,true);
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 rev:=(public.rival_duel_plans(a,'propose',b,version,pid,NULL,60,ARRAY[slot_ms],NULL)#>>'{plan,revision}')::uuid;
 PERFORM set_config('test.revision',rev::text,true);
 IF rival_start_fixture.call_start('arrive',1,current_setting('test.attempt')::uuid)
    IS DISTINCT FROM current_setting('test.denied')::jsonb THEN RAISE EXCEPTION 'Pending proposal started'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 rev:=(public.rival_duel_plans(b,'accept',a,version,pid,rev,NULL,NULL,slot_ms)#>>'{plan,revision}')::uuid;
 PERFORM set_config('test.revision',rev::text,true);
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 IF rev IS NULL OR rival_start_fixture.call_start('probe') IS DISTINCT FROM current_setting('test.idle')::jsonb
 THEN RAISE EXCEPTION 'Confirmed appointment failed'; END IF;
END
$prepare$;

DO $invalid$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; rev uuid:=current_setting('test.revision')::uuid;
 version uuid:=current_setting('test.contact')::uuid; pid uuid:=current_setting('test.nonce')::uuid;
 denied jsonb:=current_setting('test.denied')::jsonb;
BEGIN
 BEGIN
  PERFORM public.rival_duel_start(b,'probe',a,version,pid,rev,NULL,NULL);
  RAISE EXCEPTION 'Wrong actor accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.duels(host_user_id,status,target_distance_m,max_distance_km) VALUES(a,'matched',60,1);
  RAISE EXCEPTION 'Direct creation bypassed lifecycle';
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END;
 IF public.rival_duel_start(a,'probe',b,gen_random_uuid(),pid,rev,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_start(a,'probe',b,version,gen_random_uuid(),rev,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_start(a,'probe',b,version,pid,gen_random_uuid(),NULL,NULL) IS DISTINCT FROM denied
 OR rival_start_fixture.call_start('arrive') IS DISTINCT FROM denied
 OR rival_start_fixture.call_start('probe',1,gen_random_uuid()) IS DISTINCT FROM denied
 OR rival_start_fixture.call_start('arrive',2,gen_random_uuid()) IS DISTINCT FROM denied
 OR rival_start_fixture.call_start('arrive',1,'00000000-0000-0000-0000-000000000000') IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Accepted stale version or invalid attempt'; END IF;
 PERFORM set_config('request.headers','{}',true);
 IF rival_start_fixture.call_start('arrive',1,gen_random_uuid()) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Legacy client admitted for 60 m'; END IF;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
END
$invalid$;
RESET ROLE;
SAVEPOINT outside_window;
UPDATE runnit_private.rival_duel_plans SET slots=ARRAY[slot+7200000],slot=slot+7200000,receipt_until_ms=receipt_until_ms+7200000;
SET LOCAL ROLE authenticated;
DO $early$
BEGIN
 IF rival_start_fixture.call_start('arrive',1,gen_random_uuid()) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Outside window accepted'; END IF;
END
$early$;
ROLLBACK TO outside_window;
SAVEPOINT short_session;
UPDATE auth.sessions SET not_after=clock_timestamp()+interval '25 seconds' WHERE id=current_setting('test.session')::uuid;
SET LOCAL ROLE authenticated;
DO $ttl$
DECLARE result jsonb;
BEGIN
 result:=rival_start_fixture.call_start('arrive',1,gen_random_uuid());
 IF result->>'state' IS DISTINCT FROM 'waiting' OR (result->>'ttl_ms')::integer NOT BETWEEN 1 AND 25000
 THEN RAISE EXCEPTION 'Waiting outlived session'; END IF;
END
$ttl$;
ROLLBACK TO short_session;

SET LOCAL ROLE authenticated;
SAVEPOINT leave_first;
DO $leave$
DECLARE nonce uuid:=current_setting('test.attempt')::uuid;
 idle2 jsonb:=jsonb_set(current_setting('test.idle')::jsonb,'{generation}','2');
 denied jsonb:=current_setting('test.denied')::jsonb; later uuid:=gen_random_uuid();
BEGIN
 IF rival_start_fixture.call_start('leave',1,nonce) IS DISTINCT FROM idle2 THEN RAISE EXCEPTION 'Early leave failed'; END IF;
 IF rival_start_fixture.call_start('arrive',1,nonce) IS DISTINCT FROM denied
 OR rival_start_fixture.call_start('leave',1,nonce) IS DISTINCT FROM idle2
 THEN RAISE EXCEPTION 'Delayed arrival revived'; END IF;
 IF rival_start_fixture.call_start('arrive',2,later)->>'state' IS DISTINCT FROM 'waiting'
 THEN RAISE EXCEPTION 'New generation failed'; END IF;
 IF rival_start_fixture.call_start('leave',1,nonce) IS DISTINCT FROM denied
 OR rival_start_fixture.call_start('leave',2,gen_random_uuid()) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Wrong attempt released current arrival'; END IF;
 IF rival_start_fixture.call_start('leave',2,later)->>'generation' IS DISTINCT FROM '3'
 THEN RAISE EXCEPTION 'Arrival not withdrawn'; END IF;
END
$leave$;
ROLLBACK TO leave_first;
DO $first$
DECLARE nonce uuid:=current_setting('test.attempt')::uuid; first_ack jsonb; ttl integer;
BEGIN
 first_ack:=rival_start_fixture.call_start('arrive',1,nonce);
 ttl:=(first_ack->>'ttl_ms')::integer;
 IF ttl IS NULL OR ttl NOT BETWEEN 1 AND 90000 OR first_ack IS DISTINCT FROM jsonb_build_object(
   'ok',true,'state','waiting','generation',1,'ttl_ms',ttl,'duel_id',NULL)
 OR (rival_start_fixture.call_start('arrive',1,nonce)->>'ttl_ms')::integer>ttl
 OR rival_start_fixture.call_start('probe')->>'state' IS DISTINCT FROM 'waiting'
 THEN RAISE EXCEPTION 'First arrival or replay failed'; END IF;
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000094',true);
 IF rival_start_fixture.call_start('probe') IS DISTINCT FROM current_setting('test.denied')::jsonb
 OR rival_start_fixture.call_start('leave',1,nonce) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Another login took the waiting attempt'; END IF;
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
END
$first$;
RESET ROLE;
DO $alone$
BEGIN
 IF (SELECT count(*) FROM public.duels)<>1 OR (SELECT count(*) FROM runnit_private.rival_duel_arrivals)<>1
 THEN RAISE EXCEPTION 'A single arrival opened a race'; END IF;
END
$alone$;

-- Exercise each second-arrival conflict against the same waiting runner.
CREATE FUNCTION rival_start_fixture.reject_second() RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $second$
BEGIN
 PERFORM set_config('test.actor',current_setting('test.b'),true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 IF rival_start_fixture.call_start('arrive',1,current_setting('test.response')::uuid)
    IS DISTINCT FROM current_setting('test.denied')::jsonb THEN RAISE EXCEPTION 'Ineligible pair admitted'; END IF;
END
$second$;
GRANT EXECUTE ON FUNCTION rival_start_fixture.reject_second() TO authenticated;
SAVEPOINT retired;
DELETE FROM auth.sessions WHERE id=current_setting('test.session')::uuid;
SET LOCAL ROLE authenticated;
DO $revoked$
BEGIN
 BEGIN
  PERFORM rival_start_fixture.call_start('probe');
  RAISE EXCEPTION 'Revoked session read arrival';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$revoked$;
SELECT rival_start_fixture.reject_second();
ROLLBACK TO retired;
SAVEPOINT elapsed;
UPDATE runnit_private.rival_duel_arrivals SET expires_at=clock_timestamp()-interval '1 second';
SET LOCAL ROLE authenticated;
DO $elapsed$
BEGIN
 IF rival_start_fixture.call_start('arrive',1,current_setting('test.attempt')::uuid)
    IS DISTINCT FROM current_setting('test.denied')::jsonb THEN RAISE EXCEPTION 'Expired attempt renewed'; END IF;
 PERFORM set_config('test.actor',current_setting('test.b'),true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 IF rival_start_fixture.call_start('arrive',1,gen_random_uuid())->>'state' IS DISTINCT FROM 'waiting'
 THEN RAISE EXCEPTION 'Expired peer presence counted'; END IF;
END
$elapsed$;
ROLLBACK TO elapsed;
SET LOCAL ROLE authenticated;
SAVEPOINT legacy;
SET LOCAL request.headers='{}';
SELECT rival_start_fixture.reject_second();
ROLLBACK TO legacy;
SAVEPOINT stopped;
SELECT public.rival_contacts(auth.uid(),'block',current_setting('test.b')::uuid,current_setting('test.contact')::uuid)->>'ok';
SELECT rival_start_fixture.reject_second();
ROLLBACK TO stopped;
SAVEPOINT cancelled;
SELECT public.rival_duel_plans(auth.uid(),'cancel',current_setting('test.b')::uuid,current_setting('test.contact')::uuid,
 current_setting('test.nonce')::uuid,current_setting('test.revision')::uuid,NULL,NULL,NULL)->>'ok';
SELECT rival_start_fixture.reject_second();
RESET ROLE;
DO $purged$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_duel_arrivals) THEN RAISE EXCEPTION 'Cancelled plan kept arrival'; END IF;
END
$purged$;
ROLLBACK TO cancelled;
SAVEPOINT route;
DO $route$
BEGIN
 IF public.route_training_slot(auth.uid(),'claim',gen_random_uuid(),1)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Route fixture failed'; END IF;
END
$route$;
SELECT rival_start_fixture.reject_second();
ROLLBACK TO route;
SAVEPOINT hosting;
INSERT INTO public.duels(host_user_id,target_distance_m,max_distance_km,status) VALUES(auth.uid(),50,1,'open');
SELECT rival_start_fixture.reject_second();
ROLLBACK TO hosting;
SAVEPOINT joined;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000093';
SET LOCAL test.session='10000000-0000-4000-8000-000000000093';
INSERT INTO public.duels(host_user_id,target_distance_m,max_distance_km,status) VALUES(auth.uid(),100,1,'open');
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $joined$
BEGIN
 PERFORM public.join_duel((SELECT id FROM public.duels WHERE status='open'));
END
$joined$;
SELECT rival_start_fixture.reject_second();
ROLLBACK TO joined;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
SAVEPOINT own_training;
DO $busy$
BEGIN
 IF public.route_training_slot(auth.uid(),'claim',gen_random_uuid(),1)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Second route fixture failed'; END IF;
END
$busy$;
SELECT rival_start_fixture.reject_second();
ROLLBACK TO own_training;

-- Record every committed insert image in the fixture, not just the final
-- table state. An open-then-matched implementation would expose an insert.
RESET ROLE;
CREATE TABLE rival_start_fixture.images(status text,has_location boolean);
CREATE FUNCTION rival_start_fixture.record_insert() RETURNS trigger LANGUAGE plpgsql AS $audit$
BEGIN
 INSERT INTO rival_start_fixture.images VALUES(NEW.status,NEW.location IS NOT NULL);
 RETURN NULL;
END
$audit$;
CREATE TRIGGER audit_private_insert AFTER INSERT ON public.duels
 FOR EACH ROW EXECUTE FUNCTION rival_start_fixture.record_insert();
SET LOCAL ROLE authenticated;
DO $pair$
DECLARE nonce uuid:=current_setting('test.response')::uuid; event_id uuid; paired jsonb;
BEGIN
 IF rival_start_fixture.call_start('probe') IS DISTINCT FROM current_setting('test.idle')::jsonb
 THEN RAISE EXCEPTION 'Probe exposed peer or triggered a match'; END IF;
 paired:=rival_start_fixture.call_start('arrive',1,nonce);
 event_id:=(paired->>'duel_id')::uuid;
 IF event_id IS NULL OR paired IS DISTINCT FROM jsonb_build_object(
   'ok',true,'state','matched','generation',NULL,'ttl_ms',0,'duel_id',event_id)
 OR rival_start_fixture.call_start('arrive',1,nonce) IS DISTINCT FROM paired
 OR rival_start_fixture.call_start('leave',1,nonce) IS DISTINCT FROM paired
 OR NOT EXISTS(SELECT FROM public.duels WHERE id=event_id AND status='matched' AND location IS NULL
    AND host_user_id=current_setting('test.a')::uuid AND challenger_user_id=auth.uid()
    AND target_distance_m=60 AND matched_at=created_at AND expires_at=created_at+interval '60 minutes'
    AND start_at IS NULL AND NOT host_ready AND NOT challenger_ready)
 OR public.route_training_slot(auth.uid(),'claim',gen_random_uuid(),1)->>'ok' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Invalid match, duplicate or slot exclusion'; END IF;
 PERFORM set_config('test.match',event_id::text,true);
 PERFORM set_config('test.paired',paired::text,true);
 PERFORM set_config('request.headers','{}',true);
 IF EXISTS(SELECT FROM public.duels WHERE id=event_id)
 OR rival_start_fixture.call_start('probe') IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Legacy 60 m recovery leak'; END IF;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
END
$pair$;
RESET ROLE;
DO $images$
BEGIN
 IF (SELECT count(*) FROM rival_start_fixture.images)<>1
 OR NOT EXISTS(SELECT FROM rival_start_fixture.images WHERE status='matched' AND NOT has_location)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_arrivals)
 OR (SELECT count(*) FROM runnit_private.rival_duel_matches WHERE consumed)<>1
 OR EXISTS(SELECT FROM runnit_private.rival_duel_plans WHERE state='accepted' OR slot IS NOT NULL)
 THEN RAISE EXCEPTION 'Intermediate public offer, duplicate insert or reusable plan'; END IF;
END
$images$;

SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000093';
SET LOCAL test.session='10000000-0000-4000-8000-000000000093';
DO $stranger$
DECLARE event_id uuid:=current_setting('test.match')::uuid;
BEGIN
 IF EXISTS(SELECT FROM public.duels WHERE id=event_id)
 OR EXISTS(SELECT FROM public.get_duels_nearby(0,0,1) WHERE id=event_id)
 OR rival_start_fixture.call_start('probe') IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Private match leaked to another user'; END IF;
 BEGIN
  PERFORM public.join_duel(event_id);
  RAISE EXCEPTION 'Stranger joined private match';
 EXCEPTION WHEN check_violation THEN NULL; END;
END
$stranger$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $ready$
DECLARE
 before_ready timestamptz;
 event_id uuid:=current_setting('test.match')::uuid; d public.duels;
BEGIN
 IF rival_start_fixture.call_start('probe') IS DISTINCT FROM current_setting('test.paired')::jsonb
 OR runnit_session_private.can_enter_duel()
 THEN RAISE EXCEPTION 'First participant failed recovery or entered another duel'; END IF;
 d:=public.ready_for_duel(event_id);
 IF NOT d.host_ready OR d.challenger_ready OR d.start_at IS NOT NULL THEN RAISE EXCEPTION 'Premature Ready'; END IF;
 PERFORM set_config('test.actor',current_setting('test.b'),true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 before_ready:=clock_timestamp();
 d:=public.ready_for_duel(event_id);
 IF (d.start_at BETWEEN before_ready+interval '10 seconds' AND clock_timestamp()+interval '10 seconds') IS NOT TRUE
 OR d.host_ready IS NOT TRUE OR d.challenger_ready IS NOT TRUE
 THEN RAISE EXCEPTION 'Ready clock changed'; END IF;
 d:=public.abort_duel(event_id);
 IF d.status IS DISTINCT FROM 'abandoned' OR NOT runnit_session_private.can_enter_duel()
 OR rival_start_fixture.call_start('arrive',1,current_setting('test.response')::uuid)
    IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Abort or consumed appointment replay failed'; END IF;
END
$ready$;
RESET ROLE;
DELETE FROM auth.users WHERE id=current_setting('test.b')::uuid;
DO $erasure$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_duel_matches) OR EXISTS(SELECT FROM runnit_private.rival_duel_arrivals)
 OR NOT EXISTS(SELECT FROM public.archived_personal_duel_times WHERE user_id=current_setting('test.a')::uuid AND time_ms=10500)
 THEN RAISE EXCEPTION 'Private receipt survived erasure or historical time lost'; END IF;
END
$erasure$;
ROLLBACK;
\echo [rival-duel-start] private admission, deadlines, slots, replay, RLS, lifecycle and erasure passed
