-- Disposable PostGIS immediately after test_rival_crew_reporting.sql rolled
-- back. Neither report service is enabled or left installed by this test.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM runnit_private.rival_crews) OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 OR EXISTS(SELECT FROM runnit_private.rival_messages)
 THEN RAISE EXCEPTION 'Empty isolated crew fixture required'; END IF;
END
$guard$;
\ir rival_crew_reporting.sql
\ir rival_crew_messages.sql
DO $privacy$
DECLARE role_name text; relation text; rpc regprocedure;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  FOREACH rpc IN ARRAY ARRAY['public.rival_crew_messages(uuid,text,uuid,uuid,uuid,text,bigint)'::regprocedure,
    'public.report_rival_crew_message(uuid,uuid,uuid,uuid,uuid,text)'::regprocedure] LOOP
   IF has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
   OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND prosecdef AND 'search_path=pg_catalog'=ANY(proconfig))
   THEN RAISE EXCEPTION 'Unexpected crew chat privilege'; END IF;
  END LOOP;
  IF has_function_privilege(role_name,'runnit_private.lock_crew_chat(uuid,uuid,uuid)','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.crew_chat_window()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.purge_expired_rival_crew_message_reports()','EXECUTE')
  THEN RAISE EXCEPTION 'Private function exposed'; END IF;
  FOREACH relation IN ARRAY ARRAY['rival_crew_messages','rival_crew_sequences',
    'rival_crew_message_reports','rival_crew_message_report_policy'] LOOP
   IF has_table_privilege(role_name,'runnit_private.'||relation,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR has_any_column_privilege(role_name,'runnit_private.'||relation,'SELECT,INSERT,UPDATE,REFERENCES')
   OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('runnit_private.'||relation)::regclass)
   OR EXISTS(SELECT FROM pg_policy WHERE polrelid=('runnit_private.'||relation)::regclass)
   OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename=relation)
   THEN RAISE EXCEPTION 'Private crew chat exposed'; END IF;
  END LOOP;
 END LOOP;
 IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attnum>0
     AND NOT attisdropped AND attrelid='runnit_private.rival_crew_message_reports'::regclass)
   IS DISTINCT FROM ARRAY['reporter_id','sender_id','crew_id','revision','message_id','reason','evidence','reported_at','expires_at']
 THEN RAISE EXCEPTION 'Unexpected evidence data'; END IF;
END
$privacy$;
-- A owns the group, B joined, C was invited, D is a stranger.
SET LOCAL test.a='00000000-0000-4000-8000-000000000091';
SET LOCAL test.b='00000000-0000-4000-8000-000000000092';
SET LOCAL test.c='00000000-0000-4000-8000-000000000093';
SET LOCAL test.d='00000000-0000-4000-8000-000000000094';
SET LOCAL test.crew='20000000-0000-4000-8000-000000000091';
SET LOCAL test.nonce='30000000-0000-4000-8000-000000000091';
SET LOCAL test.denied='{"ok":false,"messages":[],"more":false}';
SET LOCAL test.empty='{"ok":true,"messages":[],"more":false}';
INSERT INTO auth.users(id,email)
 SELECT current_setting('test.'||runner)::uuid,runner||'@example.invalid' FROM unnest(ARRAY['a','b','c','d']) runner;
INSERT INTO auth.sessions SELECT ('1'||substr(id::text,2))::uuid,id,NULL FROM auth.users;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(host_user_id,challenger_user_id,max_distance_km,target_distance_m,status,
 created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT a.id,b.id,1,50,'completed',now()-interval '2 hours',now()-interval '1 hour',
  now()-interval '119 minutes',now()-interval '118 minutes',true,true
 FROM public.users a JOIN public.users b ON a.id<b.id AND b.id<current_setting('test.d')::uuid;
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds' FROM public.duels d
 CROSS JOIN LATERAL (VALUES(d.host_user_id,10500),(d.challenger_user_id,11000)) v(runner,ms);
WITH pairs AS MATERIALIZED (
 SELECT host_user_id AS lo,challenger_user_id AS hi,gen_random_uuid() AS rev FROM public.duels
)
INSERT INTO runnit_private.rival_contacts(lo,hi,revision_lo,revision_hi,accepted,stopped_lo,stopped_hi)
 SELECT lo,hi,rev,rev,true,false,false FROM pairs;
INSERT INTO runnit_private.rival_crews(id,owner_id,title)
 VALUES(current_setting('test.crew')::uuid,current_setting('test.a')::uuid,'Night Relay');
INSERT INTO runnit_private.rival_crew_guests(crew_id,user_id,joined)
 SELECT current_setting('test.crew')::uuid,current_setting('test.'||runner)::uuid,runner='b'
 FROM unnest(ARRAY['b','c']) runner;
SELECT set_config('test.rev',revision::text,true) FROM runnit_private.rival_crews;

CREATE SCHEMA crew_chat_fixture;
GRANT USAGE ON SCHEMA crew_chat_fixture TO authenticated;
CREATE FUNCTION crew_chat_fixture.login(runner text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $login$
DECLARE account text:=current_setting('test.'||runner);
BEGIN
 PERFORM set_config('test.actor',account,true);
 PERFORM set_config('test.session','1'||substr(account,2),true);
END
$login$;
CREATE FUNCTION crew_chat_fixture.chat(action text DEFAULT 'list',nonce uuid DEFAULT NULL,
 body text DEFAULT NULL,cursor_id bigint DEFAULT NULL) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER AS $chat$
 SELECT public.rival_crew_messages(auth.uid(),action,current_setting('test.crew')::uuid,
   current_setting('test.rev')::uuid,nonce,body,cursor_id)
$chat$;
CREATE FUNCTION crew_chat_fixture.report(sender text DEFAULT 'b',reason text DEFAULT 'abuse')
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER AS $report$
 SELECT public.report_rival_crew_message(auth.uid(),current_setting('test.crew')::uuid,
  current_setting('test.rev')::uuid,current_setting('test.'||sender)::uuid,current_setting('test.nonce')::uuid,reason)
$report$;
CREATE FUNCTION crew_chat_fixture.denied(probe boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $denied$
DECLARE no_access jsonb:=current_setting('test.denied')::jsonb;
BEGIN
 IF crew_chat_fixture.chat() IS DISTINCT FROM no_access
 OR crew_chat_fixture.chat('send',gen_random_uuid(),'No') IS DISTINCT FROM no_access
 THEN RAISE EXCEPTION 'Unauthorized crew chat access'; END IF;
 IF probe THEN
  IF crew_chat_fixture.report() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Unauthorized crew report'; END IF;
 END IF;
END
$denied$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA crew_chat_fixture TO authenticated;

-- Neither earlier approval authorizes group chat.
UPDATE runnit_private.rival_report_policy SET enabled=true,retention_days=7,approved_until=clock_timestamp()+interval '1 day';
UPDATE runnit_private.rival_crew_report_policy SET enabled=true,retention_days=3,approved_until=clock_timestamp()+interval '1 day';
SELECT runnit_private.purge_expired_rival_reports();
SELECT runnit_private.purge_expired_rival_crew_reports();
SET LOCAL ROLE authenticated;
SELECT crew_chat_fixture.login('a');
SELECT crew_chat_fixture.denied();
RESET ROLE;
UPDATE runnit_private.rival_crew_message_report_policy
 SET enabled=true,retention_days=2,approved_until=clock_timestamp()+interval '1 day';
SET LOCAL ROLE authenticated;
SELECT crew_chat_fixture.denied();
RESET ROLE;
SELECT runnit_private.purge_expired_rival_crew_message_reports();
\ir test_rival_chat_receipts.sql
SAVEPOINT no_cleanup;
ALTER FUNCTION runnit_private.purge_expired_rival_crew_message_reports() RENAME TO unavailable_cleanup;
SET LOCAL ROLE authenticated;
SELECT crew_chat_fixture.denied();
ROLLBACK TO no_cleanup;
SAVEPOINT no_report;
REVOKE EXECUTE ON FUNCTION public.report_rival_crew_message(uuid,uuid,uuid,uuid,uuid,text) FROM authenticated;
SET LOCAL ROLE authenticated;
SELECT crew_chat_fixture.denied(false);
ROLLBACK TO no_report;

SET LOCAL ROLE authenticated;
DO $send$
DECLARE nonce uuid:=current_setting('test.nonce')::uuid; denied jsonb:=current_setting('test.denied')::jsonb;
 result jsonb; stamp text; body text;
BEGIN
 IF crew_chat_fixture.chat() IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR crew_chat_fixture.chat('read') IS DISTINCT FROM denied
 OR crew_chat_fixture.chat('list',nonce) IS DISTINCT FROM denied
 OR crew_chat_fixture.chat('send',nonce,'No',1) IS DISTINCT FROM denied
 OR crew_chat_fixture.chat('send','00000000-0000-0000-0000-000000000000','No') IS DISTINCT FROM denied
 OR public.rival_crew_messages(current_setting('test.b')::uuid,'list',current_setting('test.crew')::uuid,
   current_setting('test.rev')::uuid,NULL,NULL,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Invalid or foreign command'; END IF;
 FOREACH body IN ARRAY ARRAY['',' trim',E'Hi\tTeam',U&'A\202EB',repeat('🏁',1001)] LOOP
  IF crew_chat_fixture.chat('send',nonce,body) IS DISTINCT FROM denied THEN RAISE EXCEPTION 'Invalid text'; END IF;
 END LOOP;
 result:=crew_chat_fixture.chat('send',nonce,'Leader');
 stamp:=result#>>'{messages,0,sent_at}';
 IF stamp IS NULL OR stamp !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$'
 OR result IS DISTINCT FROM jsonb_build_object('ok',true,'more',false,'messages',jsonb_build_array(
  jsonb_build_object('id',1,'sender_id',auth.uid(),'client_id',nonce,'text','Leader','sent_at',stamp)))
 OR crew_chat_fixture.chat('send',nonce,'Leader') IS DISTINCT FROM result
 OR crew_chat_fixture.chat('send',nonce,'Changed') IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Invalid acknowledgment, duplicate or conflict'; END IF;
 PERFORM crew_chat_fixture.login('b');
 IF crew_chat_fixture.chat('send',nonce,E'Member\ntext')#>>'{messages,0,id}' IS DISTINCT FROM '2'
 THEN RAISE EXCEPTION 'Sender-scoped nonce failed'; END IF;
 PERFORM crew_chat_fixture.login('d');
 PERFORM crew_chat_fixture.denied();
 PERFORM crew_chat_fixture.login('c');
 PERFORM crew_chat_fixture.denied();
 PERFORM set_config('test.actor',current_setting('test.a'),true);
 PERFORM crew_chat_fixture.denied();
 PERFORM crew_chat_fixture.login('a');
END
$send$;
RESET ROLE;

SAVEPOINT second_group;
INSERT INTO runnit_private.rival_crews(owner_id,title) VALUES(auth.uid(),'Other Group');
SELECT set_config('test.crew',id::text,true),set_config('test.rev',revision::text,true)
 FROM runnit_private.rival_crews WHERE title='Other Group';
SET LOCAL ROLE authenticated;
DO $separate$
BEGIN
 IF crew_chat_fixture.chat() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Separate group exposed messages'; END IF;
 IF crew_chat_fixture.chat('send',current_setting('test.nonce')::uuid,'Different group')#>>'{messages,0,id}'
    IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Counter or nonce shared across groups'; END IF;
END
$separate$;
ROLLBACK TO second_group;

SAVEPOINT quota;
SET LOCAL ROLE authenticated;
DO $quota$
DECLARE page jsonb; version uuid; limited jsonb:='{"ok":false,"rate_limited":true}';
BEGIN
 FOR i IN 3..31 LOOP
  IF (crew_chat_fixture.chat('send',gen_random_uuid(),repeat('🏁',1000))#>>'{messages,0,id}')::integer
     IS DISTINCT FROM i THEN RAISE EXCEPTION 'Early rate limit or skipped ID'; END IF;
 END LOOP;
 version:=(public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 IF crew_chat_fixture.chat('send',gen_random_uuid(),'Too many') IS DISTINCT FROM limited
 OR public.rival_messages(auth.uid(),'send',current_setting('test.b')::uuid,version,gen_random_uuid(),'No',NULL)
    IS DISTINCT FROM limited
 OR crew_chat_fixture.chat('send',current_setting('test.nonce')::uuid,'Leader')#>>'{messages,0,id}' IS DISTINCT FROM '1'
 THEN RAISE EXCEPTION 'Account quota or retry at limit mismatch'; END IF;
 page:=crew_chat_fixture.chat();
 IF page->'more' IS DISTINCT FROM 'true'::jsonb OR jsonb_array_length(page->'messages')<>30
 OR page#>>'{messages,0,id}' IS DISTINCT FROM '31' OR page#>>'{messages,29,id}' IS DISTINCT FROM '2'
 OR crew_chat_fixture.chat('list',NULL,NULL,2)#>>'{messages,0,id}' IS DISTINCT FROM '1'
 OR crew_chat_fixture.chat('list',NULL,NULL,1) IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR crew_chat_fixture.chat('list',NULL,NULL,32) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Pagination mismatch'; END IF;
END
$quota$;
ROLLBACK TO quota;

SET LOCAL ROLE authenticated;
DO $join$
DECLARE prior uuid:=current_setting('test.rev')::uuid; crew uuid:=current_setting('test.crew')::uuid;
 fresh uuid; page jsonb;
BEGIN
 PERFORM crew_chat_fixture.login('c');
 fresh:=(public.rival_crews(auth.uid(),'accept',crew,prior,NULL,NULL,NULL)#>>'{crews,0,revision}')::uuid;
 IF fresh IS NULL OR fresh=prior THEN RAISE EXCEPTION 'Missing membership change'; END IF;
 PERFORM crew_chat_fixture.denied();
 PERFORM set_config('test.rev',fresh::text,true);
 page:=crew_chat_fixture.chat();
 IF page#>>'{messages,0,text}' IS DISTINCT FROM E'Member\ntext' OR page#>>'{messages,1,text}' IS DISTINCT FROM 'Leader'
 OR crew_chat_fixture.chat('send',current_setting('test.nonce')::uuid,'New')#>>'{messages,0,id}' IS DISTINCT FROM '3'
 THEN RAISE EXCEPTION 'New participant did not see retained history'; END IF;
 IF crew_chat_fixture.report('c') IS DISTINCT FROM false OR crew_chat_fixture.report('b','custom') IS DISTINCT FROM false
 OR crew_chat_fixture.report('d') IS DISTINCT FROM false
 OR public.report_rival_crew_message(auth.uid(),crew,fresh,current_setting('test.b')::uuid,gen_random_uuid(),'other')
    IS DISTINCT FROM false THEN RAISE EXCEPTION 'Own, absent or invalid report'; END IF;
END
$join$;
RESET ROLE;

SAVEPOINT stale;
UPDATE runnit_private.rival_crew_message_report_policy SET cleaned_at=clock_timestamp()-interval '61 minutes';
SET LOCAL ROLE authenticated;
SELECT crew_chat_fixture.denied();
ROLLBACK TO stale;
SAVEPOINT revoked;
DELETE FROM auth.sessions WHERE user_id=current_setting('test.c')::uuid;
SET LOCAL ROLE authenticated;
SELECT crew_chat_fixture.denied();
ROLLBACK TO revoked;
SAVEPOINT late;
CREATE FUNCTION crew_chat_fixture.expire() RETURNS trigger LANGUAGE plpgsql AS $expire$
BEGIN
 UPDATE runnit_private.rival_crew_message_report_policy SET approved_until=clock_timestamp()-interval '1 second';
 RETURN NULL;
END
$expire$;
CREATE TRIGGER expire AFTER INSERT ON runnit_private.rival_crew_messages
 FOR EACH ROW EXECUTE FUNCTION crew_chat_fixture.expire();
SET LOCAL ROLE authenticated;
DO $late$
BEGIN
 IF crew_chat_fixture.chat('send',gen_random_uuid(),'Late') IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Closed-window write acknowledged'; END IF;
END
$late$;
RESET ROLE;
DO $rewind$
BEGIN
 IF (SELECT last_id FROM runnit_private.rival_crew_sequences) IS DISTINCT FROM 3
 OR (SELECT count(*) FROM runnit_private.rival_crew_messages)<>3
 OR (SELECT cardinality(stamps) FROM runnit_private.rival_send_window WHERE sender_id=auth.uid()) IS DISTINCT FROM 1
 THEN RAISE EXCEPTION 'Failed write advanced history or quota'; END IF;
END
$rewind$;
ROLLBACK TO late;

SAVEPOINT departure;
SET LOCAL ROLE authenticated;
DO $leave$
DECLARE crew uuid:=current_setting('test.crew')::uuid; rev uuid:=current_setting('test.rev')::uuid;
BEGIN
 IF public.rival_crews(auth.uid(),'leave',crew,rev,NULL,NULL,NULL)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Leave failed'; END IF;
 PERFORM crew_chat_fixture.login('a');
 PERFORM set_config('test.rev',public.rival_crews(auth.uid(),'list',NULL,NULL,NULL,NULL,NULL)#>>'{crews,0,revision}',true);
 IF crew_chat_fixture.chat()#>>'{messages,0,id}' IS DISTINCT FROM '2'
 OR crew_chat_fixture.chat('list',NULL,NULL,3) IS DISTINCT FROM current_setting('test.denied')::jsonb
 OR crew_chat_fixture.chat('send',gen_random_uuid(),'After')#>>'{messages,0,id}' IS DISTINCT FROM '4'
 THEN RAISE EXCEPTION 'Former member text retained or highest ID reused'; END IF;
 PERFORM crew_chat_fixture.login('c');
 PERFORM crew_chat_fixture.denied();
END
$leave$;
ROLLBACK TO departure;
SAVEPOINT disband;
SET LOCAL ROLE authenticated;
SELECT crew_chat_fixture.login('a');
SELECT public.rival_crews(auth.uid(),'disband',current_setting('test.crew')::uuid,current_setting('test.rev')::uuid,NULL,NULL,NULL);
RESET ROLE;
DO $gone$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crew_messages) OR EXISTS(SELECT FROM runnit_private.rival_crew_sequences)
 THEN RAISE EXCEPTION 'Disband retained crew text or IDs'; END IF;
END
$gone$;
ROLLBACK TO disband;
SAVEPOINT erased;
DELETE FROM auth.users WHERE id=current_setting('test.c')::uuid;
DO $erased$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_crew_messages)<>2
 OR EXISTS(SELECT FROM runnit_private.rival_crew_messages WHERE sender_id=current_setting('test.c')::uuid)
 OR (SELECT last_id FROM runnit_private.rival_crew_sequences) IS DISTINCT FROM 3
 THEN RAISE EXCEPTION 'Account erasure changed unrelated history or retained author'; END IF;
END
$erased$;
ROLLBACK TO erased;

SAVEPOINT rejected;
CREATE FUNCTION crew_chat_fixture.reject_case() RETURNS trigger LANGUAGE plpgsql AS $reject$
BEGIN
 RETURN NULL;
END
$reject$;
CREATE TRIGGER reject_case BEFORE INSERT ON runnit_private.rival_crew_message_reports
 FOR EACH ROW EXECUTE FUNCTION crew_chat_fixture.reject_case();
SET LOCAL ROLE authenticated;
DO $atomic$
BEGIN
 IF crew_chat_fixture.report() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Failed insertion acknowledged'; END IF;
 IF jsonb_array_length(crew_chat_fixture.chat()->'messages') IS DISTINCT FROM 3
 THEN RAISE EXCEPTION 'Failed report left a contact stop or deleted messages'; END IF;
END
$atomic$;
ROLLBACK TO rejected;

SAVEPOINT report_owner;
SET LOCAL ROLE authenticated;
DO $owner$
BEGIN
 IF crew_chat_fixture.report('a','threat') IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Owner post could not be reported'; END IF;
 PERFORM crew_chat_fixture.denied();
END
$owner$;
RESET ROLE;
DO $kept$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_crew_messages)<>2
 OR EXISTS(SELECT FROM runnit_private.rival_crew_messages WHERE sender_id=current_setting('test.c')::uuid)
 OR NOT EXISTS(SELECT FROM runnit_private.rival_crew_message_reports WHERE evidence='Leader' AND reason='threat')
 THEN RAISE EXCEPTION 'Owner report failed to remove departing guest only'; END IF;
END
$kept$;
ROLLBACK TO report_owner;

-- B and C are both members. C reports B's specific post, even though all
-- three senders used the same client nonce. Both guests leave atomically.
SET LOCAL ROLE authenticated;
DO $success$
BEGIN
 IF crew_chat_fixture.report() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Visible post was not reported'; END IF;
 PERFORM crew_chat_fixture.denied();
END
$success$;
RESET ROLE;
DO $evidence$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_crew_message_reports)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.rival_crew_message_reports WHERE evidence=E'Member\ntext'
  AND reporter_id=current_setting('test.c')::uuid AND sender_id=current_setting('test.b')::uuid
  AND crew_id=current_setting('test.crew')::uuid AND revision=current_setting('test.rev')::uuid
  AND message_id=current_setting('test.nonce')::uuid AND reason='abuse' AND expires_at-reported_at=interval '48 hours')
 OR NOT EXISTS(SELECT FROM runnit_private.rival_contacts WHERE lo=current_setting('test.b')::uuid
  AND hi=current_setting('test.c')::uuid AND stopped_hi AND NOT accepted)
 OR EXISTS(SELECT FROM runnit_private.rival_crew_guests)
 OR (SELECT count(*) FROM runnit_private.rival_crew_messages)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.rival_crew_messages WHERE id=1 AND body='Leader')
 THEN RAISE EXCEPTION 'Evidence, stop or dependent erasure mismatch'; END IF;
END
$evidence$;
SAVEPOINT due;
UPDATE runnit_private.rival_crew_message_reports SET reported_at=clock_timestamp()-interval '3 days',
 expires_at=clock_timestamp()-interval '1 day';
SELECT set_config('test.rev',revision::text,true) FROM runnit_private.rival_crews;
SET LOCAL ROLE authenticated;
SELECT crew_chat_fixture.login('a');
SELECT crew_chat_fixture.denied();
RESET ROLE;
UPDATE runnit_private.rival_crew_message_report_policy SET enabled=false;
DO $purge$
BEGIN
 IF runnit_private.purge_expired_rival_crew_message_reports()<>1 THEN RAISE EXCEPTION 'Offline purge failed'; END IF;
END
$purge$;
ROLLBACK TO due;
SAVEPOINT reporter;
DELETE FROM auth.users WHERE id=current_setting('test.c')::uuid;
DO $removed$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crew_message_reports) THEN RAISE EXCEPTION 'Reporter evidence retained'; END IF;
END
$removed$;
ROLLBACK TO reporter;
DELETE FROM auth.users WHERE id=current_setting('test.b')::uuid;
DO $removed$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crew_message_reports) THEN RAISE EXCEPTION 'Sender evidence retained'; END IF;
END
$removed$;
ROLLBACK;
\echo [crew-messages] moderation, authorization, retained history, quota, reporting and erasure passed
