-- Disposable PostGIS only, immediately after test_rival_duel_start_race.sh
-- committed the social candidates and removed its fixtures. Roll back the
-- inbox, operator simulation, history and synthetic accounts together.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM public.archived_personal_duel_times) OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 OR EXISTS(SELECT FROM runnit_private.rival_messages) OR EXISTS(SELECT FROM runnit_private.rival_duel_plans)
 OR EXISTS(SELECT FROM runnit_private.rival_report_policy WHERE enabled)
 THEN RAISE EXCEPTION 'Empty isolated social rehearsal required'; END IF;
END
$guard$;
\ir rival_inbox.sql
DO $privacy$
DECLARE role_name text; rpc regprocedure:='public.rival_inbox(uuid,text,uuid,uuid,bigint)'::regprocedure;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_table_privilege(role_name,'runnit_private.rival_inbox_seen','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  OR has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
  THEN RAISE EXCEPTION 'Unexpected inbox privileges for %',role_name; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND prosecdef AND 'search_path=pg_catalog'=ANY(proconfig))
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='runnit_private.rival_inbox_seen'::regclass)
 OR EXISTS(SELECT FROM pg_policy WHERE polrelid='runnit_private.rival_inbox_seen'::regclass)
 OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename='rival_inbox_seen')
 OR NOT EXISTS(SELECT FROM pg_index WHERE indexrelid='runnit_private.rival_inbox_incoming'::regclass AND indisvalid)
 OR (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute WHERE attnum>0
    AND NOT attisdropped AND attrelid='runnit_private.rival_inbox_seen'::regclass)
    IS DISTINCT FROM ARRAY['lo','hi','revision','reader_id','through_id']
 THEN RAISE EXCEPTION 'Cursor metadata or ACL mismatch'; END IF;
END
$privacy$;

-- A is between B and C in UUID order. D is a pending requester, E has
-- never raced A. The two accepted pairs reuse conversation-local IDs.
SET LOCAL test.a='00000000-0000-4000-8000-000000000072';
SET LOCAL test.b='00000000-0000-4000-8000-000000000071';
SET LOCAL test.c='00000000-0000-4000-8000-000000000073';
SET LOCAL test.d='00000000-0000-4000-8000-000000000074';
SET LOCAL test.e='00000000-0000-4000-8000-000000000075';
SET LOCAL test.denied='{"ok":false}';
SET LOCAL test.empty='{"ok":true,"requests":0,"plans":0,"unread":0,"threads":[]}';
INSERT INTO auth.users(id,email,raw_user_meta_data)
 SELECT current_setting('test.'||runner)::uuid,runner||'@example.invalid',
  jsonb_build_object('display_name','Runner'||runner)
 FROM unnest(ARRAY['a','b','c','d','e']) AS users(runner);
INSERT INTO auth.sessions SELECT ('1'||substr(id::text,2))::uuid,id,NULL FROM auth.users;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(host_user_id,challenger_user_id,max_distance_km,target_distance_m,status,
 created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT current_setting('test.a')::uuid,current_setting('test.'||runner)::uuid,1,60,'completed',
  now()-interval '2 hours',now()-interval '1 hour',now()-interval '119 minutes',now()-interval '118 minutes',true,true
 FROM unnest(ARRAY['b','c','d']) AS users(runner);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds'
 FROM public.duels d CROSS JOIN LATERAL (VALUES (d.host_user_id,10500),(d.challenger_user_id,11000)) v(runner,ms);

CREATE SCHEMA inbox_fixture;
GRANT USAGE ON SCHEMA inbox_fixture TO authenticated;
CREATE FUNCTION inbox_fixture.login(runner text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $login$
DECLARE account text:=current_setting('test.'||runner);
BEGIN
 PERFORM set_config('test.actor',account,true);
 PERFORM set_config('test.session','1'||substr(account,2),true);
END
$login$;
CREATE FUNCTION inbox_fixture.expect_inbox(expected jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $expect$
DECLARE activity jsonb; counts jsonb:=jsonb_set(expected,'{threads}','[]');
BEGIN
 activity:=public.rival_inbox(auth.uid(),'activity',NULL,NULL,NULL);
 IF (activity-'latest_us') IS DISTINCT FROM counts
 OR jsonb_typeof(activity->'latest_us') IS DISTINCT FROM
    (CASE WHEN expected->>'unread'='0' THEN 'null' ELSE 'number' END)
 OR public.rival_inbox(auth.uid(),'activity_preview',NULL,NULL,NULL)
    IS DISTINCT FROM (public.rival_inbox(auth.uid(),'preview',NULL,NULL,NULL)
      ||jsonb_build_object('latest_us',activity->'latest_us'))
 THEN RAISE EXCEPTION 'Unexpected activity metadata or inconsistent preview'; END IF;
 IF public.rival_inbox(auth.uid(),'summary',NULL,NULL,NULL) IS DISTINCT FROM jsonb_set(expected,'{threads}','[]')
 OR public.rival_inbox(auth.uid(),'list',NULL,NULL,NULL) IS DISTINCT FROM expected
 OR (expected->>'unread'='0' AND public.rival_inbox(auth.uid(),'preview',NULL,NULL,NULL)
     IS DISTINCT FROM (jsonb_set(expected,'{threads}','[]')||'{"preview":null}'::jsonb))
 THEN RAISE EXCEPTION 'Inbox count, ordering, projection or isolation failed'; END IF;
END
$expect$;
GRANT EXECUTE ON FUNCTION inbox_fixture.login(text),inbox_fixture.expect_inbox(jsonb) TO authenticated;
SET LOCAL ROLE authenticated;
DO $relationships$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
 c uuid:=current_setting('test.c')::uuid; rev uuid; actor_key text;
 slot_ms bigint:=floor(extract(epoch FROM now())*1000)::bigint+3600000;
BEGIN
 PERFORM inbox_fixture.login('a');
 PERFORM public.rival_contacts(a,'request',b,NULL);
 PERFORM public.rival_contacts(a,'request',c,NULL);
 PERFORM inbox_fixture.expect_inbox(current_setting('test.empty')::jsonb);
 FOREACH actor_key IN ARRAY ARRAY['b','c'] LOOP
  PERFORM inbox_fixture.login(actor_key);
  PERFORM inbox_fixture.expect_inbox('{"ok":true,"requests":1,"plans":0,"unread":0,"threads":[]}');
  rev:=(public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
  rev:=(public.rival_contacts(auth.uid(),'accept',a,rev)#>>'{contacts,0,version}')::uuid;
  IF rev IS NULL THEN RAISE EXCEPTION 'Fixture contact failed'; END IF;
  PERFORM set_config('test.version_'||actor_key,rev::text,true);
 END LOOP;
 PERFORM inbox_fixture.login('d');
 rev:=(public.rival_contacts(auth.uid(),'request',a,NULL)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.version_d',rev::text,true);
 PERFORM inbox_fixture.login('c');
 PERFORM public.rival_duel_plans(c,'propose',a,current_setting('test.version_c')::uuid,
    gen_random_uuid(),NULL,60,ARRAY[slot_ms],NULL);
 PERFORM inbox_fixture.login('a');
 PERFORM public.rival_duel_plans(a,'propose',b,current_setting('test.version_b')::uuid,
    gen_random_uuid(),NULL,50,ARRAY[slot_ms],NULL);
 PERFORM set_config('test.offline',jsonb_build_object('ok',true,'requests',1,'plans',1,'unread',0,'threads',
  jsonb_build_array(jsonb_build_object('peer_id',c,'version',current_setting('test.version_c')::uuid,
    'unread',0,'plan',true)))::text,true);
 PERFORM inbox_fixture.expect_inbox(current_setting('test.offline')::jsonb);
END
$relationships$;
RESET ROLE;
UPDATE runnit_private.rival_report_policy SET enabled=true,retention_days=7,approved_until=clock_timestamp()+interval '1 day';
SELECT runnit_private.purge_expired_rival_reports();
SET LOCAL ROLE authenticated;
DO $messages$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; c uuid:=current_setting('test.c')::uuid;
 vb uuid:=current_setting('test.version_b')::uuid; vc uuid:=current_setting('test.version_c')::uuid;
 expected jsonb;
BEGIN
 PERFORM inbox_fixture.login('b');
 PERFORM public.rival_messages(b,'send',a,vb,gen_random_uuid(),'First',NULL);
 PERFORM inbox_fixture.login('a');
 PERFORM public.rival_messages(a,'send',b,vb,gen_random_uuid(),'Own',NULL);
 PERFORM inbox_fixture.login('b');
 PERFORM public.rival_messages(b,'send',a,vb,gen_random_uuid(),'Third',NULL);
 PERFORM inbox_fixture.login('c');
 PERFORM public.rival_messages(c,'send',a,vc,gen_random_uuid(),'Other contact',NULL);
 PERFORM inbox_fixture.login('a');
 IF (public.rival_inbox(a,'preview',NULL,NULL,NULL)->>'preview') IS DISTINCT FROM 'Other contact'
 THEN RAISE EXCEPTION 'Preview did not find latest incoming message'; END IF;
 PERFORM inbox_fixture.login('c');
 PERFORM inbox_fixture.expect_inbox(current_setting('test.empty')::jsonb);
 PERFORM inbox_fixture.login('a');
 expected:=jsonb_build_object('ok',true,'requests',1,'plans',1,'unread',3,'threads',jsonb_build_array(
   jsonb_build_object('peer_id',b,'version',vb,'unread',2,'plan',false),
   jsonb_build_object('peer_id',c,'version',vc,'unread',1,'plan',true)));
 PERFORM set_config('test.full',expected::text,true);
 PERFORM inbox_fixture.expect_inbox(expected);
 PERFORM inbox_fixture.expect_inbox(expected);
 PERFORM inbox_fixture.login('e');
 PERFORM inbox_fixture.expect_inbox(current_setting('test.empty')::jsonb);
 IF public.rival_inbox(auth.uid(),'seen',b,vb,1) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Stranger acknowledged another conversation'; END IF;
 PERFORM inbox_fixture.login('a');
END
$messages$;
SAVEPOINT replacement;
DO $replacement$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid;
 vb uuid:=current_setting('test.version_b')::uuid;
 before_read jsonb; after_send jsonb;
BEGIN
 before_read:=public.rival_inbox(a,'activity_preview',NULL,NULL,NULL);
 PERFORM public.rival_inbox(a,'seen',b,vb,1);
 PERFORM inbox_fixture.login('b');
 PERFORM public.rival_messages(b,'send',a,vb,gen_random_uuid(),'Other contact',NULL);
 PERFORM inbox_fixture.login('a');
 after_send:=public.rival_inbox(a,'activity_preview',NULL,NULL,NULL);
 IF (after_send-'latest_us') IS DISTINCT FROM (before_read-'latest_us')
 OR ((after_send->>'latest_us')::bigint>(before_read->>'latest_us')::bigint) IS NOT TRUE
 OR public.rival_inbox(a,'activity',NULL,NULL,NULL) IS DISTINCT FROM (after_send-'preview')
 THEN RAISE EXCEPTION 'Replacement at identical count and preview was lost'; END IF;
END
$replacement$;
ROLLBACK TO replacement;
DO $reject$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; d uuid:=current_setting('test.d')::uuid;
 vb uuid:=current_setting('test.version_b')::uuid; denied jsonb:=current_setting('test.denied')::jsonb;
BEGIN
 BEGIN
  PERFORM public.rival_inbox(b,'list',NULL,NULL,NULL);
  RAISE EXCEPTION 'Spoofed owner read inbox';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.rival_inbox(a,'list',b,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'activity',b,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'activity_preview',NULL,NULL,1) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'summary',NULL,vb,NULL) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'summary',NULL,NULL,1) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'read',NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'seen',a,vb,1) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'seen',b,vb,0) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'seen',b,vb,2) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'seen',b,vb,4) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'seen',b,vb,NULL) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'seen',b,current_setting('test.version_c')::uuid,1) IS DISTINCT FROM denied
 OR public.rival_inbox(a,'seen',d,current_setting('test.version_d')::uuid,1) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Malformed, foreign, own or nonexistent message accepted'; END IF;
 PERFORM inbox_fixture.expect_inbox(current_setting('test.full')::jsonb);
END
$reject$;
RESET ROLE;
SAVEPOINT closed;
UPDATE runnit_private.rival_report_policy SET enabled=false;
SET LOCAL ROLE authenticated;
DO $offline$
BEGIN
 PERFORM inbox_fixture.expect_inbox(current_setting('test.offline')::jsonb);
 IF public.rival_inbox(auth.uid(),'seen',current_setting('test.b')::uuid,current_setting('test.version_b')::uuid,1)
    IS DISTINCT FROM current_setting('test.denied')::jsonb THEN RAISE EXCEPTION 'Gate bypass'; END IF;
END
$offline$;
ROLLBACK TO closed;
SAVEPOINT expired;
UPDATE runnit_private.rival_contacts SET pending_until=clock_timestamp()-interval '1 second' WHERE requester IS NOT NULL;
UPDATE runnit_private.rival_duel_plans SET slots=ARRAY[1::bigint] WHERE host_id=current_setting('test.c')::uuid;
SET LOCAL ROLE authenticated;
DO $expired$
DECLARE expected jsonb:=current_setting('test.full')::jsonb;
BEGIN
 PERFORM inbox_fixture.expect_inbox(jsonb_set(jsonb_set(jsonb_set(expected,'{requests}','0'),'{plans}','0'),'{threads,1,plan}','false'));
END
$expired$;
ROLLBACK TO expired;
SAVEPOINT revoked;
DELETE FROM auth.sessions WHERE user_id=current_setting('test.a')::uuid;
SET LOCAL ROLE authenticated;
DO $login$
BEGIN
 BEGIN
  PERFORM public.rival_inbox(auth.uid(),'summary',NULL,NULL,NULL);
  RAISE EXCEPTION 'Revoked login read aggregate';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.rival_inbox(auth.uid(),'seen',current_setting('test.b')::uuid,current_setting('test.version_b')::uuid,1);
  RAISE EXCEPTION 'Revoked login advanced cursor';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$login$;
ROLLBACK TO revoked;

-- A backwards clock adjustment must never bring an already-read message
-- back into the opt-in preview while the same contact has new messages.
UPDATE runnit_private.rival_messages SET sent_at=clock_timestamp()+interval '1 minute'
 WHERE sender_id=current_setting('test.b')::uuid AND id=1;
SET LOCAL ROLE authenticated;
DO $seen$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; c uuid:=current_setting('test.c')::uuid;
 vb uuid:=current_setting('test.version_b')::uuid; vc uuid:=current_setting('test.version_c')::uuid;
 ack jsonb:='{"ok":true}'; expected jsonb; peer_view jsonb;
BEGIN
 IF public.rival_inbox(a,'seen',b,vb,1) IS DISTINCT FROM ack THEN RAISE EXCEPTION 'First cursor failed'; END IF;
 IF public.rival_inbox(a,'preview',NULL,NULL,NULL)->>'preview' IS DISTINCT FROM 'Other contact'
 THEN RAISE EXCEPTION 'Read message exposed in new preview'; END IF;
 expected:=jsonb_set(jsonb_set(current_setting('test.full')::jsonb,'{unread}','2'),'{threads,0,unread}','1');
 PERFORM inbox_fixture.expect_inbox(expected);
 PERFORM inbox_fixture.login('b');
 peer_view:=jsonb_build_object('ok',true,'requests',0,'plans',1,'unread',1,'threads',
  jsonb_build_array(jsonb_build_object('peer_id',a,'version',vb,'unread',1,'plan',true)));
 PERFORM inbox_fixture.expect_inbox(peer_view);
 PERFORM public.rival_messages(b,'send',a,vb,gen_random_uuid(),'Later',NULL);
 PERFORM inbox_fixture.login('a');
 -- A later incoming row survives acknowledgement of the earlier page.
 IF public.rival_inbox(a,'seen',b,vb,3) IS DISTINCT FROM ack THEN RAISE EXCEPTION 'Newest cursor failed'; END IF;
 IF public.rival_inbox(a,'seen',b,vb,3) IS DISTINCT FROM ack
 OR public.rival_inbox(a,'seen',b,vb,1) IS DISTINCT FROM ack
 THEN RAISE EXCEPTION 'Retry changed authorization'; END IF;
 PERFORM inbox_fixture.expect_inbox(expected);
 PERFORM inbox_fixture.login('b');
 PERFORM inbox_fixture.expect_inbox(peer_view);
 IF public.rival_inbox(b,'seen',a,vb,2) IS DISTINCT FROM ack THEN RAISE EXCEPTION 'Peer cursor failed'; END IF;
 PERFORM inbox_fixture.login('a');
 PERFORM inbox_fixture.expect_inbox(expected);
 IF public.rival_inbox(a,'seen',b,vb,4) IS DISTINCT FROM ack THEN RAISE EXCEPTION 'Last cursor failed'; END IF;
 PERFORM inbox_fixture.expect_inbox(jsonb_set(jsonb_set(current_setting('test.offline')::jsonb,
   '{unread}','1'),'{threads,0,unread}','1'));
 IF public.rival_inbox(a,'seen',c,vc,1) IS DISTINCT FROM ack THEN RAISE EXCEPTION 'Second contact cursor failed'; END IF;
 PERFORM inbox_fixture.expect_inbox(current_setting('test.offline')::jsonb);
END
$seen$;
RESET ROLE;
DO $separate$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_inbox_seen)<>3
 THEN RAISE EXCEPTION 'Missing independent recipient cursors'; END IF;
END
$separate$;

SAVEPOINT confirmed;
SET LOCAL ROLE authenticated;
DO $confirmed$
DECLARE c uuid:=current_setting('test.c')::uuid; vc uuid:=current_setting('test.version_c')::uuid; plan jsonb;
BEGIN
 plan:=public.rival_duel_plans(auth.uid(),'list',c,vc,NULL,NULL,NULL,NULL,NULL)->'plan';
 PERFORM public.rival_duel_plans(auth.uid(),'accept',c,vc,(plan->>'id')::uuid,(plan->>'revision')::uuid,
                                 NULL,NULL,(plan#>>'{slots,0}')::bigint);
 PERFORM inbox_fixture.expect_inbox('{"ok":true,"requests":1,"plans":0,"unread":0,"threads":[]}');
END
$confirmed$;
ROLLBACK TO confirmed;
SAVEPOINT stopped;
SET LOCAL ROLE authenticated;
DO $stopped$
DECLARE c uuid:=current_setting('test.c')::uuid; vc uuid:=current_setting('test.version_c')::uuid;
BEGIN
 PERFORM inbox_fixture.login('c');
 PERFORM public.rival_contacts(c,'block',current_setting('test.a')::uuid,vc);
 PERFORM inbox_fixture.login('a');
 PERFORM inbox_fixture.expect_inbox('{"ok":true,"requests":1,"plans":0,"unread":0,"threads":[]}');
 IF public.rival_inbox(auth.uid(),'seen',c,vc,1) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Stopped cursor still visible'; END IF;
END
$stopped$;
RESET ROLE;
DO $purge$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_inbox_seen)<>2
 OR EXISTS(SELECT FROM runnit_private.rival_inbox_seen WHERE hi=current_setting('test.c')::uuid)
 THEN RAISE EXCEPTION 'Stop did not selectively purge cursor'; END IF;
END
$purge$;
ROLLBACK TO stopped;

SET LOCAL ROLE authenticated;
DO $reconnect$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; vb uuid:=current_setting('test.version_b')::uuid;
 fresh uuid; expected jsonb;
BEGIN
 PERFORM public.rival_contacts(a,'remove',b,vb);
 PERFORM inbox_fixture.login('b');
 fresh:=(public.rival_contacts(b,'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 fresh:=(public.rival_contacts(b,'request',a,fresh)#>>'{contacts,0,version}')::uuid;
 PERFORM inbox_fixture.login('a');
 -- B is first by UUID among the same-time historical opponents.
 fresh:=(public.rival_contacts(a,'accept',b,fresh)#>>'{contacts,0,version}')::uuid;
 IF fresh IS NULL OR fresh=vb THEN RAISE EXCEPTION 'Contact revision not replaced'; END IF;
 PERFORM inbox_fixture.login('b');
 PERFORM public.rival_messages(b,'send',a,fresh,gen_random_uuid(),'New thread',NULL);
 PERFORM inbox_fixture.login('a');
 IF public.rival_inbox(a,'seen',b,vb,1) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Old cursor affected new contact'; END IF;
 expected:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(current_setting('test.full')::jsonb,
  '{threads,0,version}',to_jsonb(fresh)),'{threads,0,unread}','1'),'{threads,1,unread}','0'),'{unread}','1');
 PERFORM inbox_fixture.expect_inbox(expected);
END
$reconnect$;
RESET ROLE;
DO $retired$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_inbox_seen)<>1
 THEN RAISE EXCEPTION 'Removed pair retained recipient cursors'; END IF;
END
$retired$;
DELETE FROM auth.users WHERE id=current_setting('test.a')::uuid;
DO $erased$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_inbox_seen)
 OR NOT EXISTS(SELECT FROM public.archived_personal_duel_times WHERE user_id=current_setting('test.c')::uuid AND time_ms=11000)
 THEN RAISE EXCEPTION 'Erasure retained read state or lost historical result'; END IF;
END
$erased$;
ROLLBACK;
\echo [rival-inbox] counts, requests, plans, private cursors, reporting gate, session and erasure passed
