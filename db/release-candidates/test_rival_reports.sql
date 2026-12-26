-- Disposable PostGIS after test_rival_messages.sql. Seed an existing
-- conversation, then rehearse the gated upgrade. Roll back everything.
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

SET LOCAL test.denied='{"ok":false,"messages":[],"more":false}';
SET LOCAL test.empty='{"ok":true,"messages":[],"more":false}';
SET LOCAL test.a='00000000-0000-4000-8000-000000000091';
SET LOCAL test.b='00000000-0000-4000-8000-000000000092';
SET LOCAL test.nonce='30000000-0000-4000-8000-000000000091';
-- Seed pre-existing history as the owner using the simulated JWTs.
-- No intermediate grant to the unguarded transport is necessary.
DO $sealed$
DECLARE role_name text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(role_name,'public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint)','EXECUTE')
  THEN RAISE EXCEPTION 'Standalone message transport exposed to %',role_name; END IF;
 END LOOP;
END
$sealed$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $connect$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid();
 denied jsonb:=current_setting('test.denied')::jsonb; pending uuid; rev uuid;
BEGIN
 pending:=(public.rival_contacts(b,'request',a,NULL)#>>'{contacts,0,version}')::uuid;
 IF pending IS NULL OR public.rival_messages(b,'list',a,pending,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(b,'send',a,pending,gen_random_uuid(),'No',NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Pending contact admitted'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 rev:=(public.rival_contacts(a,'accept',b,pending)#>>'{contacts,0,version}')::uuid;
 IF rev IS NULL OR public.rival_messages(a,'list',b,rev,NULL,NULL,NULL) IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR public.rival_messages(a,'list',b,pending,NULL,NULL,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Expected a fresh empty conversation'; END IF;
 PERFORM set_config('test.rev',rev::text,true);
END
$connect$;

DO $existing$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid;
 rev uuid:=current_setting('test.rev')::uuid; nonce uuid:=current_setting('test.nonce')::uuid;
BEGIN
 PERFORM public.rival_messages(a,'send',b,rev,gen_random_uuid(),'Unrelated history',NULL);
 PERFORM public.rival_messages(a,'send',b,rev,nonce,'Selected text',NULL);
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 -- Both senders may use the same UUID, so the report must bind sender_id.
 PERFORM public.rival_messages(b,'send',a,rev,nonce,'My reply',NULL);
 PERFORM public.rival_messages(b,'send',a,rev,'30000000-0000-4000-8000-000000000092','My own text',NULL);
 IF jsonb_array_length(public.rival_messages(b,'list',a,rev,NULL,NULL,NULL)->'messages') IS DISTINCT FROM 4
 THEN RAISE EXCEPTION 'Incomplete conversation fixture'; END IF;
END
$existing$;
RESET ROLE;
\ir rival_reports.sql

DO $acl$
DECLARE role_name text; tbl text; rpc regprocedure;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  FOREACH tbl IN ARRAY ARRAY['rival_reports','rival_report_policy'] LOOP
   IF has_table_privilege(role_name,'runnit_private.'||tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename=tbl)
   OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('runnit_private.'||tbl)::regclass)
   OR EXISTS(SELECT FROM pg_policy WHERE polrelid=('runnit_private.'||tbl)::regclass)
   THEN RAISE EXCEPTION 'Unexpected exposure for % and %',role_name,tbl; END IF;
  END LOOP;
  IF has_function_privilege(role_name,'runnit_private.rival_reporting_window()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.purge_expired_rival_reports()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint)','EXECUTE')
  THEN RAISE EXCEPTION 'Private function exposed to %',role_name; END IF;
  FOREACH rpc IN ARRAY ARRAY['public.rival_reporting_available()'::regprocedure,
    'public.report_rival_message(uuid,uuid,uuid,text)'::regprocedure,
    'public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint)'::regprocedure] LOOP
   IF has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
   OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND prosecdef AND 'search_path=pg_catalog'=ANY(proconfig))
   THEN RAISE EXCEPTION 'Incorrect RPC access'; END IF;
  END LOOP;
 END LOOP;
END
$acl$;

CREATE SCHEMA rival_report_fixture;
GRANT USAGE ON SCHEMA rival_report_fixture TO authenticated;
CREATE FUNCTION rival_report_fixture.check_offline(verify_submission boolean DEFAULT true) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $offline$
DECLARE a uuid:=current_setting('test.a')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 denied jsonb:=current_setting('test.denied')::jsonb; nonce uuid:=current_setting('test.nonce')::uuid;
BEGIN
 IF public.rival_reporting_available() IS DISTINCT FROM false
 OR public.rival_messages(auth.uid(),'list',a,rev,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(auth.uid(),'send',a,rev,gen_random_uuid(),'No',NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Moderation gate failed open'; END IF;
 IF verify_submission THEN
  IF public.report_rival_message(a,rev,nonce,'abuse') IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'Offline report accepted'; END IF;
 END IF;
END
$offline$;
GRANT EXECUTE ON FUNCTION rival_report_fixture.check_offline(boolean) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline();
RESET ROLE;
UPDATE runnit_private.rival_report_policy SET enabled=true,retention_days=7,approved_until=clock_timestamp()+interval '1 day';
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline();
RESET ROLE;
UPDATE runnit_private.rival_report_policy SET cleaned_at=clock_timestamp()-interval '61 minutes';
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline();
RESET ROLE;
SELECT runnit_private.purge_expired_rival_reports();
SAVEPOINT no_approval;
UPDATE runnit_private.rival_report_policy SET approved_until=clock_timestamp()-interval '1 second';
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline();
ROLLBACK TO no_approval;
SAVEPOINT missing_cleanup;
ALTER FUNCTION runnit_private.purge_expired_rival_reports() RENAME TO unavailable_cleanup;
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline();
ROLLBACK TO missing_cleanup;
SAVEPOINT missing_report;
ALTER FUNCTION public.report_rival_message(uuid,uuid,uuid,text) RENAME TO unavailable_report;
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline(false);
ROLLBACK TO missing_report;
SAVEPOINT revoked_report;
REVOKE EXECUTE ON FUNCTION public.report_rival_message(uuid,uuid,uuid,text) FROM authenticated;
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline(false);
ROLLBACK TO revoked_report;
SAVEPOINT exposed_report;
GRANT EXECUTE ON FUNCTION public.report_rival_message(uuid,uuid,uuid,text) TO anon;
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline();
ROLLBACK TO exposed_report;
SAVEPOINT wrong_security;
ALTER FUNCTION public.report_rival_message(uuid,uuid,uuid,text) SECURITY INVOKER;
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline(false);
ROLLBACK TO wrong_security;
SET LOCAL ROLE authenticated;
DO $invalid$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid(); rev uuid:=current_setting('test.rev')::uuid;
 nonce uuid:=current_setting('test.nonce')::uuid;
BEGIN
 IF public.rival_reporting_available() IS DISTINCT FROM true
 OR jsonb_array_length(public.rival_messages(b,'list',a,rev,NULL,NULL,NULL)->'messages') IS DISTINCT FROM 4
 OR public.rival_messages(b,'send',a,rev,nonce,'My reply',NULL)#>>'{messages,0,id}' IS DISTINCT FROM '3'
 THEN RAISE EXCEPTION 'Enabled gate lost history or idempotent send'; END IF;
 IF public.report_rival_message(a,rev,nonce,NULL) IS DISTINCT FROM false
 OR public.report_rival_message(a,rev,nonce,'custom') IS DISTINCT FROM false
 OR public.report_rival_message(a,rev,gen_random_uuid(),'spam') IS DISTINCT FROM false
 OR public.report_rival_message(a,gen_random_uuid(),nonce,'abuse') IS DISTINCT FROM false
 OR public.report_rival_message(b,rev,nonce,'other') IS DISTINCT FROM false
 OR public.report_rival_message(a,rev,'30000000-0000-4000-8000-000000000092','threat') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Accepted malformed, stale, own or missing evidence'; END IF;
END
$invalid$;
SAVEPOINT outsider;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000093';
SET LOCAL test.session='10000000-0000-4000-8000-000000000093';
DO $outsider$
BEGIN
 IF public.report_rival_message(current_setting('test.a')::uuid,current_setting('test.rev')::uuid,
    current_setting('test.nonce')::uuid,'spam') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Unrelated user filed a report'; END IF;
END
$outsider$;
ROLLBACK TO outsider;
SAVEPOINT removed;
DO $removed$
DECLARE a uuid:=current_setting('test.a')::uuid; rev uuid:=current_setting('test.rev')::uuid;
BEGIN
 PERFORM public.rival_contacts(auth.uid(),'remove',a,rev);
 IF public.report_rival_message(a,rev,current_setting('test.nonce')::uuid,'abuse') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Former contact reported a deleted message'; END IF;
END
$removed$;
ROLLBACK TO removed;

-- A failed insert must roll the contact stop and history purge back.
RESET ROLE;
SAVEPOINT write_failed;
CREATE FUNCTION rival_report_fixture.reject_case() RETURNS trigger LANGUAGE plpgsql AS $reject$
BEGIN
 RETURN NULL;
END
$reject$;
CREATE TRIGGER reject_case BEFORE INSERT ON runnit_private.rival_reports
 FOR EACH ROW EXECUTE FUNCTION rival_report_fixture.reject_case();
SET LOCAL ROLE authenticated;
DO $atomic$
DECLARE a uuid:=current_setting('test.a')::uuid; rev uuid:=current_setting('test.rev')::uuid;
BEGIN
 BEGIN
  PERFORM public.report_rival_message(a,rev,current_setting('test.nonce')::uuid,'abuse');
  RAISE EXCEPTION 'Missing confirmation failed open';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Report unavailable' THEN RAISE; END IF;
 END;
 IF jsonb_array_length(public.rival_messages(auth.uid(),'list',a,rev,NULL,NULL,NULL)->'messages') IS DISTINCT FROM 4
 THEN RAISE EXCEPTION 'Failed report still blocked the peer or purged history'; END IF;
END
$atomic$;
ROLLBACK TO write_failed;

SET LOCAL ROLE authenticated;
DO $submit$
DECLARE a uuid:=current_setting('test.a')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 nonce uuid:=current_setting('test.nonce')::uuid;
BEGIN
 IF public.report_rival_message(a,rev,nonce,'abuse') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Valid report rejected'; END IF;
 IF public.report_rival_message(a,rev,nonce,'abuse') IS DISTINCT FROM true
 OR public.report_rival_message(a,rev,nonce,'spam') IS DISTINCT FROM false
 OR public.report_rival_message(a,rev,gen_random_uuid(),'abuse') IS DISTINCT FROM false
 OR public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,state}' IS DISTINCT FROM 'blocked'
 OR public.rival_messages(auth.uid(),'list',a,rev,NULL,NULL,NULL) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Stop or exact replay failed'; END IF;
END
$submit$;
RESET ROLE;
DO $evidence$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_messages)
 OR (SELECT count(*) FROM runnit_private.rival_reports)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.rival_reports WHERE evidence='Selected text'
   AND reporter_id=current_setting('test.b')::uuid AND rival_id=current_setting('test.a')::uuid
   AND revision=current_setting('test.rev')::uuid AND message_id=current_setting('test.nonce')::uuid
   AND reason='abuse' AND expires_at-reported_at=interval '168 hours')
 OR runnit_private.purge_expired_rival_reports()<>0
 THEN RAISE EXCEPTION 'Wrong evidence, retention or replay multiplicity'; END IF;
END
$evidence$;
SAVEPOINT revoked;
DELETE FROM auth.sessions WHERE user_id=current_setting('test.b')::uuid;
SET LOCAL ROLE authenticated;
DO $login$
BEGIN
 BEGIN
  PERFORM public.rival_reporting_available();
  RAISE EXCEPTION 'Revoked login read readiness';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.report_rival_message(current_setting('test.a')::uuid,current_setting('test.rev')::uuid,
   current_setting('test.nonce')::uuid,'abuse');
  RAISE EXCEPTION 'Revoked login recovered a receipt';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$login$;
ROLLBACK TO revoked;
SAVEPOINT unblocked;
SET LOCAL ROLE authenticated;
DO $unblock$
DECLARE a uuid:=current_setting('test.a')::uuid; version uuid;
BEGIN
 version:=(public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 PERFORM public.rival_contacts(auth.uid(),'unblock',a,version);
 IF public.report_rival_message(a,current_setting('test.rev')::uuid,current_setting('test.nonce')::uuid,'abuse')
    IS DISTINCT FROM false OR public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,state}' IS DISTINCT FROM 'available'
 THEN RAISE EXCEPTION 'Replay undid a later unblock'; END IF;
END
$unblock$;
ROLLBACK TO unblocked;
SAVEPOINT erase_sender;
DELETE FROM auth.users WHERE id=current_setting('test.a')::uuid;
DO $erased$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_reports) THEN RAISE EXCEPTION 'Deleted sender evidence retained'; END IF;
END
$erased$;
ROLLBACK TO erase_sender;
SAVEPOINT erase_reporter;
DELETE FROM auth.users WHERE id=current_setting('test.b')::uuid;
DO $erased$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_reports) THEN RAISE EXCEPTION 'Deleted reporter evidence retained'; END IF;
END
$erased$;
ROLLBACK TO erase_reporter;
UPDATE runnit_private.rival_reports SET reported_at=reported_at-interval '8 days',expires_at=expires_at-interval '8 days';
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline();
RESET ROLE;
UPDATE runnit_private.rival_report_policy SET enabled=false;
DO $expired$
BEGIN
 IF runnit_private.purge_expired_rival_reports()<>1 THEN RAISE EXCEPTION 'Cleanup skipped expired evidence'; END IF;
 IF EXISTS(SELECT FROM runnit_private.rival_reports) THEN RAISE EXCEPTION 'Expired evidence retained'; END IF;
END
$expired$;
SET LOCAL ROLE authenticated;
SELECT rival_report_fixture.check_offline();
ROLLBACK;
\echo [rival-reports] disabled gate, expiry, text isolation, stop, rollback, replay and erasure passed
