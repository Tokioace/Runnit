-- Disposable PostGIS after test_route_slot_race.sh and the rollback-only
-- test_rival_contacts.sql. Both candidates and all fixtures roll back.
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
-- Exercise the underlying transport only inside this disposable rollback.
GRANT EXECUTE ON FUNCTION public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint) TO authenticated;
DO $acl$
DECLARE role_name text; tbl text;
 rpc regprocedure:='public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint)'::regprocedure;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
  FOREACH tbl IN ARRAY ARRAY['rival_messages','rival_send_window'] LOOP
   IF has_table_privilege(role_name,'runnit_private.'||tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR EXISTS(SELECT 1 FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename=tbl)
   OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('runnit_private.'||tbl)::regclass)
   THEN RAISE EXCEPTION 'Unexpected exposure for % and %',role_name,tbl; END IF;
  END LOOP;
  IF has_function_privilege(role_name,'runnit_private.purge_rival_messages()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.rival_text_valid(text)','EXECUTE')
  OR has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
  OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=rpc AND prosecdef AND 'search_path=pg_catalog'=ANY(proconfig))
  THEN RAISE EXCEPTION 'Unexpected RPC ACL or search_path for %',role_name; END IF;
 END LOOP;
END
$acl$;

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
SET LOCAL ROLE authenticated;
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

DO $sender$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 nonce uuid:=current_setting('test.nonce')::uuid; denied jsonb:=current_setting('test.denied')::jsonb;
 bad text; ack jsonb; stamp text; body text:=E'Ziel!\n🏁';
BEGIN
 BEGIN
  PERFORM public.rival_messages(b,'list',a,rev,NULL,NULL,NULL);
  RAISE EXCEPTION 'Spoofed user accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.rival_messages(a,'list',a,rev,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(a,'list',b,NULL,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(a,'list',b,rev,nonce,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(a,'voice',b,rev,nonce,'payload',NULL) IS DISTINCT FROM denied
 OR public.rival_messages(a,'send',b,rev,NULL,body,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(a,'send',b,rev,'00000000-0000-0000-0000-000000000000',body,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(a,'send',b,rev,nonce,body,1) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Malformed RPC accepted'; END IF;
 FOREACH bad IN ARRAY ARRAY[NULL,'',' ',E'\t',E'hi\r!',E'\nhi',U&'bad\200B',U&'a\202Eb',U&'hi\00A0',repeat('x',1001)] LOOP
  IF public.rival_messages(a,'send',b,rev,nonce,bad,NULL) IS DISTINCT FROM denied
  THEN RAISE EXCEPTION 'Invalid text accepted'; END IF;
 END LOOP;
 ack:=public.rival_messages(a,'send',b,rev,nonce,body,NULL);
 stamp:=ack#>>'{messages,0,sent_at}';
 IF stamp IS NULL OR stamp !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
 OR stamp::timestamptz NOT BETWEEN now()-interval '1 second' AND clock_timestamp()
 OR ack IS DISTINCT FROM jsonb_build_object('ok',true,'more',false,'messages',jsonb_build_array(
  jsonb_build_object('id',1,'sender_id',a,'client_id',nonce,'text',body,'sent_at',stamp)))
 OR public.rival_messages(a,'send',b,rev,nonce,'edited',NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Acknowledgement, sender, time or conflicting nonce failed'; END IF;
 PERFORM set_config('test.ack',ack::text,true);
 FOR n IN 2..30 LOOP
  IF (public.rival_messages(a,'send',b,rev,gen_random_uuid(),
     CASE WHEN n=2 THEN repeat('🏁',1000) ELSE 'x' END,NULL)#>>'{messages,0,id}')::int IS DISTINCT FROM n
  THEN RAISE EXCEPTION 'Valid text or sequence rejected at %',n; END IF;
 END LOOP;
 IF public.rival_messages(a,'send',b,rev,gen_random_uuid(),'over',NULL) IS DISTINCT FROM '{"ok":false,"rate_limited":true}'::jsonb
 OR public.rival_messages(a,'send',b,rev,nonce,body,NULL) IS DISTINCT FROM ack
 THEN RAISE EXCEPTION 'Quota or exact replay at limit failed'; END IF;
END
$sender$;

-- An actual B login can read the same page and has its own nonce space.
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $recipient$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid(); rev uuid:=current_setting('test.rev')::uuid;
 nonce uuid:=current_setting('test.nonce')::uuid; denied jsonb:=current_setting('test.denied')::jsonb;
 page jsonb; ack jsonb;
BEGIN
 ack:=public.rival_messages(b,'send',a,rev,nonce,'Antwort',NULL);
 page:=public.rival_messages(b,'list',a,rev,NULL,NULL,NULL);
 IF ack#>>'{messages,0,id}' IS DISTINCT FROM '31' OR ack#>>'{messages,0,sender_id}' IS DISTINCT FROM b::text
 OR page#>'{messages,0}' IS DISTINCT FROM ack#>'{messages,0}'
 OR page->>'more' IS DISTINCT FROM 'true' OR jsonb_array_length(page->'messages')<>30
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(page->'messages') WITH ORDINALITY x(row_data,n)
           WHERE (x.row_data->>'id')::int IS DISTINCT FROM 32-x.n)
 THEN RAISE EXCEPTION 'Unexpected first page or sender nonce collision'; END IF;
 PERFORM public.rival_messages(b,'send',a,rev,gen_random_uuid(),'Another',NULL);
 IF public.rival_messages(b,'list',a,rev,NULL,NULL,2) IS DISTINCT FROM current_setting('test.ack')::jsonb
 OR public.rival_messages(b,'list',a,rev,NULL,NULL,1) IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR public.rival_messages(b,'list',a,rev,NULL,NULL,0) IS DISTINCT FROM denied
 OR public.rival_messages(b,'list',a,rev,NULL,NULL,9999) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Exclusive cursor lost or disclosed rows after new send'; END IF;
END
$recipient$;

SAVEPOINT revoked;
RESET ROLE;
DELETE FROM auth.sessions WHERE user_id=current_setting('test.b')::uuid;
SET LOCAL ROLE authenticated;
DO $login$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid(); rev uuid:=current_setting('test.rev')::uuid;
BEGIN
 BEGIN
  PERFORM public.rival_messages(b,'list',a,rev,NULL,NULL,NULL);
  RAISE EXCEPTION 'Revoked session read thread';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.rival_messages(b,'send',a,rev,current_setting('test.nonce')::uuid,'Antwort',NULL);
  RAISE EXCEPTION 'Revoked session recovered a receipt';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 BEGIN
  PERFORM public.rival_messages(b,'send',a,rev,gen_random_uuid(),'No',NULL);
  RAISE EXCEPTION 'Mixed session identities sent a message';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$login$;
ROLLBACK TO revoked;

SAVEPOINT unrelated;
RESET ROLE;
-- Simulate stale contacts whose supporting race is absent, and a split
-- revision. Neither can authorize access even with a leaked UUID.
INSERT INTO runnit_private.rival_contacts(lo,hi,revision_lo,revision_hi,stopped_lo,stopped_hi,accepted)
 VALUES(current_setting('test.a')::uuid,'00000000-0000-4000-8000-000000000093',
 current_setting('test.rev')::uuid,current_setting('test.rev')::uuid,false,false,true);
UPDATE runnit_private.rival_contacts SET revision_lo=gen_random_uuid() WHERE hi=current_setting('test.b')::uuid;
SET LOCAL ROLE authenticated;
DO $stale$
DECLARE a uuid:=current_setting('test.a')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 denied jsonb:=current_setting('test.denied')::jsonb;
BEGIN
 IF public.rival_messages(auth.uid(),'list',a,rev,NULL,NULL,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Split revision authorized'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000093',true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000093',true);
 IF public.rival_messages(auth.uid(),'list',a,rev,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(auth.uid(),'send',a,rev,gen_random_uuid(),'No',NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Non-opponent with leaked contact version admitted'; END IF;
END
$stale$;
ROLLBACK TO unrelated;

SAVEPOINT stopped;
DO $stop$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid(); rev uuid:=current_setting('test.rev')::uuid;
 denied jsonb:=current_setting('test.denied')::jsonb;
BEGIN
 IF public.rival_contacts(b,'block',a,rev)#>>'{contacts,0,state}' IS DISTINCT FROM 'blocked'
 OR public.rival_messages(b,'list',a,rev,NULL,NULL,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Stop did not revoke owner access'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 IF public.rival_messages(a,'list',b,rev,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(a,'send',b,rev,current_setting('test.nonce')::uuid,E'Ziel!\n🏁',NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Stop allowed read or replay'; END IF;
END
$stop$;
RESET ROLE;
DO $purged$
BEGIN
 IF EXISTS(SELECT 1 FROM runnit_private.rival_messages) THEN RAISE EXCEPTION 'Stop retained text'; END IF;
END
$purged$;
ROLLBACK TO stopped;

DO $remove$
BEGIN
 IF public.rival_contacts(auth.uid(),'remove',current_setting('test.a')::uuid,current_setting('test.rev')::uuid)
    #>>'{contacts,0,state}' IS DISTINCT FROM 'available'
 THEN RAISE EXCEPTION 'Removal failed'; END IF;
END
$remove$;
RESET ROLE;
DO $purged$
BEGIN
 IF EXISTS(SELECT 1 FROM runnit_private.rival_messages) THEN RAISE EXCEPTION 'Removal retained text'; END IF;
END
$purged$;
SET LOCAL ROLE authenticated;
DO $reconnect$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid(); old_rev uuid:=current_setting('test.rev')::uuid;
 denied jsonb:=current_setting('test.denied')::jsonb; nonce uuid:=current_setting('test.nonce')::uuid; rev uuid;
BEGIN
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 rev:=(public.rival_contacts(a,'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 rev:=(public.rival_contacts(a,'request',b,rev)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 rev:=(public.rival_contacts(b,'accept',a,rev)#>>'{contacts,0,version}')::uuid;
 IF rev IS NULL OR rev=old_rev OR public.rival_messages(b,'list',a,rev,NULL,NULL,NULL) IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR public.rival_messages(b,'list',a,old_rev,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_messages(b,'send',a,old_rev,nonce,'Antwort',NULL) IS DISTINCT FROM denied
 OR public.rival_messages(b,'send',a,rev,nonce,'New',NULL)#>>'{messages,0,id}' IS DISTINCT FROM '1'
 THEN RAISE EXCEPTION 'Reconnected contact inherited old messages or admitted stale send'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 IF public.rival_messages(a,'send',b,rev,gen_random_uuid(),'over',NULL) IS DISTINCT FROM '{"ok":false,"rate_limited":true}'::jsonb
 THEN RAISE EXCEPTION 'Reset quota by reconnecting'; END IF;
 PERFORM set_config('test.new_rev',rev::text,true);
END
$reconnect$;
RESET ROLE;
UPDATE runnit_private.rival_send_window SET stamps=ARRAY[clock_timestamp()-interval '61 seconds']
 WHERE sender_id=current_setting('test.a')::uuid;
SET LOCAL ROLE authenticated;
DO $window$
BEGIN
 IF public.rival_messages(auth.uid(),'send',current_setting('test.b')::uuid,current_setting('test.new_rev')::uuid,
  gen_random_uuid(),'New window',NULL)#>>'{messages,0,id}' IS DISTINCT FROM '2'
 THEN RAISE EXCEPTION 'Rolling quota never reset'; END IF;
END
$window$;
RESET ROLE;
DELETE FROM auth.users WHERE id=current_setting('test.b')::uuid;
DO $erased$
BEGIN
 IF EXISTS(SELECT 1 FROM runnit_private.rival_messages) OR EXISTS(SELECT 1 FROM runnit_private.rival_contacts)
 OR EXISTS(SELECT 1 FROM runnit_private.rival_send_window WHERE sender_id=current_setting('test.b')::uuid)
 OR NOT EXISTS(SELECT 1 FROM public.archived_personal_duel_times
    WHERE user_id=current_setting('test.a')::uuid AND time_ms=10500 AND target_distance_m=60)
 THEN RAISE EXCEPTION 'Erasure leaked text or lost the surviving runner history'; END IF;
END
$erased$;
ROLLBACK;
\echo [rival-messages] authorization, text, pages, replay, quotas, stop, reconnection and erasure passed
