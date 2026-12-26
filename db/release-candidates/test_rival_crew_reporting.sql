-- Disposable PostGIS only after test_rival_crews_race.sh. The original crews,
-- contacts, private start and gated messages are installed, fixture rows gone.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM runnit_private.rival_crews) OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 OR EXISTS(SELECT FROM runnit_private.rival_messages) OR EXISTS(SELECT FROM runnit_private.rival_report_policy WHERE enabled)
 THEN RAISE EXCEPTION 'Empty isolated crew fixture required'; END IF;
END
$guard$;
SET LOCAL test.a='00000000-0000-4000-8000-000000000091';
SET LOCAL test.b='00000000-0000-4000-8000-000000000092';
SET LOCAL test.c='00000000-0000-4000-8000-000000000093';
SET LOCAL test.d='00000000-0000-4000-8000-000000000094';
SET LOCAL test.crew='20000000-0000-4000-8000-000000000091';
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
INSERT INTO runnit_private.rival_crew_guests(crew_id,user_id)
 SELECT current_setting('test.crew')::uuid,current_setting('test.'||runner)::uuid FROM unnest(ARRAY['b','c']) runner;
-- An approved chat and a successful chat purge must never open crew names.
UPDATE runnit_private.rival_report_policy SET enabled=true,retention_days=7,approved_until=clock_timestamp()+interval '1 day';
SELECT runnit_private.purge_expired_rival_reports();
CREATE TEMP TABLE previous_crew AS SELECT 'public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid)'::regprocedure::oid AS rpc;
\ir rival_crew_reporting.sql
DO $privacy$
DECLARE role_name text; relation text;
BEGIN
 IF (SELECT rpc FROM previous_crew)<>'runnit_private.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid)'::regprocedure
 OR (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute
     WHERE attrelid='runnit_private.rival_crew_reports'::regclass AND attnum>0 AND NOT attisdropped)
    IS DISTINCT FROM ARRAY['reporter_id','owner_id','crew_id','revision','reason','evidence','reported_at','expires_at']
 THEN RAISE EXCEPTION 'Original RPC not sealed or unexpected evidence fields'; END IF;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(role_name,(SELECT rpc FROM previous_crew),'EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.crew_reporting_window()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.purge_expired_rival_crew_reports()','EXECUTE')
  OR has_function_privilege(role_name,'public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid)','EXECUTE')<>(role_name='authenticated')
  OR has_function_privilege(role_name,'public.report_rival_crew(uuid,uuid,uuid,text)','EXECUTE')<>(role_name='authenticated')
  THEN RAISE EXCEPTION 'Unexpected crew RPC privilege'; END IF;
  FOREACH relation IN ARRAY ARRAY['rival_crew_reports','rival_crew_report_policy'] LOOP
   IF has_table_privilege(role_name,'runnit_private.'||relation,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR has_any_column_privilege(role_name,'runnit_private.'||relation,'SELECT,INSERT,UPDATE,REFERENCES')
   OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('runnit_private.'||relation)::regclass)
   OR EXISTS(SELECT FROM pg_policy WHERE polrelid=('runnit_private.'||relation)::regclass)
   OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename=relation)
   THEN RAISE EXCEPTION 'Private crew evidence exposed'; END IF;
  END LOOP;
 END LOOP;
END
$privacy$;
CREATE SCHEMA crew_report_fixture;
GRANT USAGE ON SCHEMA crew_report_fixture TO authenticated;
CREATE FUNCTION crew_report_fixture.login(runner text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $login$
DECLARE account text:=current_setting('test.'||runner);
BEGIN
 PERFORM set_config('test.actor',account,true);
 PERFORM set_config('test.session','1'||substr(account,2),true);
END
$login$;
CREATE FUNCTION crew_report_fixture.submit() RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER AS $submit$
 SELECT public.report_rival_crew(auth.uid(),current_setting('test.crew')::uuid,current_setting('test.rev')::uuid,'abuse')
$submit$;
CREATE FUNCTION crew_report_fixture.member_view(enabled boolean,probe boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $view$
DECLARE row_data jsonb;
BEGIN
 PERFORM crew_report_fixture.login('b');
 row_data:=public.rival_crews(auth.uid(),'list',NULL,NULL,NULL,NULL,NULL)#>'{crews,0}';
 IF row_data->>'role' IS DISTINCT FROM 'member'
 OR row_data->>'title' IS DISTINCT FROM (CASE WHEN enabled THEN 'Night Relay' ELSE 'Private Crew' END)
 OR row_data->'can_report' IS DISTINCT FROM to_jsonb(enabled)
 OR row_data->>'revision' IS DISTINCT FROM current_setting('test.rev')
 THEN RAISE EXCEPTION 'Unexpected member title or report eligibility'; END IF;
 IF NOT enabled AND probe THEN
  IF crew_report_fixture.submit() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Inactive report accepted'; END IF;
 END IF;
END
$view$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA crew_report_fixture TO authenticated;
SET LOCAL ROLE authenticated;
DO $setup$
DECLARE contact uuid; peer uuid:=current_setting('test.b')::uuid; row_data jsonb;
BEGIN
 PERFORM crew_report_fixture.login('a');
 contact:=(public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 IF public.rival_messages(auth.uid(),'send',peer,contact,gen_random_uuid(),'Unrelated chat',NULL)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Approved message fixture missing'; END IF;
 row_data:=public.rival_crews(auth.uid(),'list',NULL,NULL,NULL,NULL,NULL)#>'{crews,0}';
 IF row_data->>'title' IS DISTINCT FROM 'Night Relay' OR row_data?'can_report'
 THEN RAISE EXCEPTION 'Owner projection changed'; END IF;
 PERFORM crew_report_fixture.login('b');
 row_data:=public.rival_crews(auth.uid(),'accept',current_setting('test.crew')::uuid,
    (row_data->>'revision')::uuid,NULL,NULL,NULL)#>'{crews,0}';
 IF row_data->'can_report' IS DISTINCT FROM 'false'::jsonb OR row_data->>'title' IS DISTINCT FROM 'Private Crew'
 THEN RAISE EXCEPTION 'Acceptance leaked an unmoderated title'; END IF;
 PERFORM set_config('test.rev',row_data->>'revision',true);
END
$setup$;
SELECT crew_report_fixture.member_view(false);
RESET ROLE;
UPDATE runnit_private.rival_crew_report_policy SET enabled=true,retention_days=3,approved_until=clock_timestamp()+interval '1 day';
SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.member_view(false);
RESET ROLE;
SELECT runnit_private.purge_expired_rival_crew_reports();
SAVEPOINT stale;
UPDATE runnit_private.rival_crew_report_policy SET cleaned_at=clock_timestamp()-interval '61 minutes';
SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.member_view(false);
ROLLBACK TO stale;
SAVEPOINT expired;
UPDATE runnit_private.rival_crew_report_policy SET approved_until=clock_timestamp()-interval '1 second';
SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.member_view(false);
ROLLBACK TO expired;
SAVEPOINT missing;
ALTER FUNCTION runnit_private.purge_expired_rival_crew_reports() RENAME TO unavailable_purge;
SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.member_view(false);
ROLLBACK TO missing;
SAVEPOINT missing_report;
REVOKE EXECUTE ON FUNCTION public.report_rival_crew(uuid,uuid,uuid,text) FROM authenticated;
SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.member_view(false,false);
ROLLBACK TO missing_report;
SAVEPOINT exposed;
GRANT EXECUTE ON FUNCTION public.report_rival_crew(uuid,uuid,uuid,text) TO anon;
SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.member_view(false);
ROLLBACK TO exposed;

SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.member_view(true);
DO $reject$
DECLARE crew uuid:=current_setting('test.crew')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 runner text; row_data jsonb;
BEGIN
 IF public.report_rival_crew(auth.uid(),crew,rev,'custom') IS DISTINCT FROM false
 OR public.report_rival_crew(auth.uid(),crew,gen_random_uuid(),'abuse') IS DISTINCT FROM false
 OR public.report_rival_crew(current_setting('test.a')::uuid,crew,rev,'abuse') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Invalid crew report accepted'; END IF;
 FOREACH runner IN ARRAY ARRAY['a','c','d'] LOOP
  PERFORM crew_report_fixture.login(runner);
  IF crew_report_fixture.submit() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Nonmember reported a crew'; END IF;
  row_data:=public.rival_crews(auth.uid(),'list',NULL,NULL,NULL,NULL,NULL)#>'{crews,0}';
  IF row_data?'can_report' OR (runner='c' AND row_data->>'title' IS DISTINCT FROM 'Private Crew')
  OR (runner='d' AND row_data IS NOT NULL) THEN RAISE EXCEPTION 'Nonmember projection changed'; END IF;
 END LOOP;
 PERFORM set_config('test.actor',current_setting('test.b'),true);
 IF crew_report_fixture.submit() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Mismatched session accepted'; END IF;
END
$reject$;
RESET ROLE;
SAVEPOINT revoked;
DELETE FROM auth.sessions WHERE user_id=current_setting('test.b')::uuid;
SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.login('b');
DO $revoked$
BEGIN
 IF crew_report_fixture.submit() IS DISTINCT FROM false
 OR public.rival_crews(auth.uid(),'list',NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM '{"ok":false}'::jsonb
 THEN RAISE EXCEPTION 'Revoked session retained access'; END IF;
END
$revoked$;
ROLLBACK TO revoked;
SAVEPOINT rejected;
CREATE FUNCTION crew_report_fixture.reject_case() RETURNS trigger LANGUAGE plpgsql AS $reject$
BEGIN
 RETURN NULL;
END
$reject$;
CREATE TRIGGER reject_case BEFORE INSERT ON runnit_private.rival_crew_reports
 FOR EACH ROW EXECUTE FUNCTION crew_report_fixture.reject_case();
SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.login('b');
DO $atomic$
BEGIN
 IF crew_report_fixture.submit() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Missing receipt acknowledged'; END IF;
 PERFORM crew_report_fixture.member_view(true);
END
$atomic$;
RESET ROLE;
DO $unchanged$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_messages)<>1 OR EXISTS(SELECT FROM runnit_private.rival_crew_reports)
 THEN RAISE EXCEPTION 'Failed report erased a conversation'; END IF;
END
$unchanged$;
ROLLBACK TO rejected;

SET LOCAL ROLE authenticated;
SELECT crew_report_fixture.login('b');
DO $success$
BEGIN
 IF crew_report_fixture.submit() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Valid report rejected'; END IF;
 IF crew_report_fixture.submit() IS DISTINCT FROM false
 OR public.rival_crews(auth.uid(),'list',NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM '{"ok":true,"crews":[]}'::jsonb
 OR public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,state}' IS DISTINCT FROM 'blocked'
 THEN RAISE EXCEPTION 'Membership, repeat or stop mismatch'; END IF;
END
$success$;
RESET ROLE;
DO $evidence$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_crew_reports)<>1 OR EXISTS(SELECT FROM runnit_private.rival_messages)
 OR NOT EXISTS(SELECT FROM runnit_private.rival_crew_reports WHERE reporter_id=current_setting('test.b')::uuid
   AND owner_id=current_setting('test.a')::uuid AND crew_id=current_setting('test.crew')::uuid
   AND revision=current_setting('test.rev')::uuid AND evidence='Night Relay' AND reason='abuse'
   AND expires_at-reported_at=interval '72 hours')
 THEN RAISE EXCEPTION 'Incorrect evidence or contact cleanup'; END IF;
END
$evidence$;
SAVEPOINT reconnect;
SET LOCAL ROLE authenticated;
DO $fresh$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid(); version uuid;
 crew uuid:=current_setting('test.crew')::uuid; rev uuid;
BEGIN
 version:=(public.rival_contacts(b,'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 version:=(public.rival_contacts(b,'unblock',a,version)#>>'{contacts,0,version}')::uuid;
 version:=(public.rival_contacts(b,'request',a,version)#>>'{contacts,0,version}')::uuid;
 PERFORM crew_report_fixture.login('a');
 version:=(public.rival_contacts(a,'accept',b,version)#>>'{contacts,0,version}')::uuid;
 rev:=(public.rival_crews(a,'list',NULL,NULL,NULL,NULL,NULL)#>>'{crews,0,revision}')::uuid;
 rev:=(public.rival_crews(a,'invite',crew,rev,NULL,b,version)#>>'{crews,0,revision}')::uuid;
 PERFORM crew_report_fixture.login('b');
 IF public.rival_crews(b,'accept',crew,rev,NULL,NULL,NULL)#>>'{crews,0,can_report}' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'New membership unavailable'; END IF;
 IF crew_report_fixture.submit() IS DISTINCT FROM false
 OR public.rival_contacts(b,'list',NULL,NULL)#>>'{contacts,0,state}' IS DISTINCT FROM 'accepted'
 THEN RAISE EXCEPTION 'Old report affected new relationship'; END IF;
END
$fresh$;
RESET ROLE;
UPDATE runnit_private.rival_crew_reports SET reported_at=clock_timestamp()-interval '4 days',
 expires_at=clock_timestamp()-interval '1 day';
SET LOCAL ROLE authenticated;
DO $overdue$
DECLARE member jsonb:=public.rival_crews(auth.uid(),'list',NULL,NULL,NULL,NULL,NULL)#>'{crews,0}';
BEGIN
 IF member->'can_report' IS DISTINCT FROM 'false'::jsonb OR member->>'title' IS DISTINCT FROM 'Private Crew'
 THEN RAISE EXCEPTION 'Overdue evidence did not close member titles'; END IF;
END
$overdue$;
RESET ROLE;
UPDATE runnit_private.rival_crew_report_policy SET enabled=false;
DO $purged$
BEGIN
 IF runnit_private.purge_expired_rival_crew_reports()<>1 THEN RAISE EXCEPTION 'Offline purge failed'; END IF;
END
$purged$;
ROLLBACK TO reconnect;
SAVEPOINT reporter_erasure;
DELETE FROM auth.users WHERE id=current_setting('test.b')::uuid;
DO $reporter$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crew_reports) THEN RAISE EXCEPTION 'Reporter evidence survived'; END IF;
END
$reporter$;
ROLLBACK TO reporter_erasure;
DELETE FROM auth.users WHERE id=current_setting('test.a')::uuid;
DO $owner$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crew_reports) OR EXISTS(SELECT FROM runnit_private.rival_crews)
 THEN RAISE EXCEPTION 'Owner evidence survived'; END IF;
END
$owner$;
ROLLBACK;
\echo [crew-reporting] independent moderation, role privacy, atomic stop, replay, retention and erasure passed
