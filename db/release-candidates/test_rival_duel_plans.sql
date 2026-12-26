-- Disposable PostGIS after test_rival_reports.sql. Load the three
-- social candidates and plans together, then roll back all objects/data.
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
DO $acl$
DECLARE role_name text;
 rpc regprocedure:='public.rival_duel_plans(uuid,text,uuid,uuid,uuid,uuid,integer,bigint[],bigint)'::regprocedure;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_table_privilege(role_name,'runnit_private.rival_duel_plans','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  OR has_function_privilege(role_name,'runnit_private.purge_rival_duel_plans()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.cleanup_rival_duel_plans(integer)','EXECUTE')
  OR has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
  THEN RAISE EXCEPTION 'Unexpected plan privileges for %',role_name; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND prosecdef AND 'search_path=pg_catalog'=ANY(proconfig))
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='runnit_private.rival_duel_plans'::regclass)
 OR EXISTS(SELECT FROM pg_policy WHERE polrelid='runnit_private.rival_duel_plans'::regclass)
 OR EXISTS(SELECT FROM pg_publication_tables WHERE tablename='rival_duel_plans')
 THEN RAISE EXCEPTION 'Plan RPC or table exposed'; END IF;
END
$acl$;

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

SET LOCAL test.denied='{"ok":false,"plan":null}';
SET LOCAL test.empty='{"ok":true,"plan":null}';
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
 IF pending IS NULL OR public.rival_duel_plans(b,'list',a,pending,NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Unaccepted contact admitted'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000091',true);
 rev:=(public.rival_contacts(a,'accept',b,pending)#>>'{contacts,0,version}')::uuid;
 IF rev IS NULL OR public.rival_duel_plans(a,'list',b,rev,NULL,NULL,NULL,NULL,NULL)
     IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Expected empty planner'; END IF;
 PERFORM set_config('test.rev',rev::text,true);
 PERFORM set_config('test.time',(floor(extract(epoch FROM now())*1000)::bigint+7200000)::text,true);
END
$connect$;

DO $offer$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 pid uuid:=current_setting('test.nonce')::uuid; ms bigint:=current_setting('test.time')::bigint;
 options bigint[]:=ARRAY[ms,ms+1000,ms+2000,ms+3000];
 denied jsonb:=current_setting('test.denied')::jsonb; offered jsonb; version uuid;
BEGIN
 BEGIN
  PERFORM public.rival_duel_plans(b,'list',a,rev,NULL,NULL,NULL,NULL,NULL);
  RAISE EXCEPTION 'Spoofed actor authorized';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.rival_duel_plans(a,'list',a,rev,NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'list',b,rev,pid,NULL,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'start',b,rev,pid,NULL,60,options,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,75,options,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[]::bigint[],NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,options||(ms+4000),NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[ms,NULL],NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[ms,ms],NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[ms+1,ms],NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[[ms],[ms+1]],NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[1,ms],NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[ms+31622400000],NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,'00000000-0000-0000-0000-000000000000',NULL,60,options,NULL)
    IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Invalid action, slot, nonce or distance accepted'; END IF;
 offered:=public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,options,NULL);
 version:=(offered#>>'{plan,revision}')::uuid;
 IF version IS NULL OR offered IS DISTINCT FROM jsonb_build_object('ok',true,'plan',
   jsonb_build_object('id',pid,'revision',version,'host_id',a,'distance',60,'slots',options,'slot',NULL))
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,options,NULL) IS DISTINCT FROM offered
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,100,options,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'propose',b,rev,gen_random_uuid(),NULL,50,options,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'accept',b,rev,pid,version,NULL,NULL,ms) IS DISTINCT FROM denied
 OR public.rival_duel_plans(a,'decline',b,rev,pid,version,NULL,NULL,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Proposal shape, replay, collision or creator permissions failed'; END IF;
 PERFORM set_config('test.offer',offered::text,true);
END
$offer$;

SAVEPOINT outsider;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000093';
SET LOCAL test.session='10000000-0000-4000-8000-000000000093';
DO $outsider$
BEGIN
 IF public.rival_duel_plans(auth.uid(),'list',current_setting('test.a')::uuid,current_setting('test.rev')::uuid,
  NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Unrelated account read plan'; END IF;
END
$outsider$;
ROLLBACK TO outsider;

RESET ROLE;
SAVEPOINT past;
UPDATE runnit_private.rival_duel_plans SET slots=ARRAY[1::bigint,current_setting('test.time')::bigint];
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $past$
DECLARE a uuid:=current_setting('test.a')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 pid uuid:=current_setting('test.nonce')::uuid; version uuid:=(current_setting('test.offer')::jsonb#>>'{plan,revision}')::uuid;
BEGIN
 IF public.rival_duel_plans(auth.uid(),'accept',a,rev,pid,version,NULL,NULL,1) IS DISTINCT FROM current_setting('test.denied')::jsonb
 OR public.rival_duel_plans(auth.uid(),'list',a,rev,NULL,NULL,NULL,NULL,NULL)#>>'{plan,id}' IS DISTINCT FROM pid::text
 THEN RAISE EXCEPTION 'Past option accepted or future option expired'; END IF;
END
$past$;
RESET ROLE;
UPDATE runnit_private.rival_duel_plans SET slots=ARRAY[1::bigint];
SET LOCAL ROLE authenticated;
DO $expire$
BEGIN
 IF public.rival_duel_plans(auth.uid(),'list',current_setting('test.a')::uuid,current_setting('test.rev')::uuid,
  NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Unanswered proposal never expired'; END IF;
END
$expire$;
ROLLBACK TO past;
SAVEPOINT stale_offer;
DO $bounds$
DECLARE bad integer;
BEGIN
 FOREACH bad IN ARRAY ARRAY[NULL,0,-1,501] LOOP
  BEGIN
   PERFORM runnit_private.cleanup_rival_duel_plans(bad);
   RAISE EXCEPTION 'Unbounded cleanup accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 IF runnit_private.cleanup_rival_duel_plans()<>0 THEN RAISE EXCEPTION 'Live offer removed'; END IF;
END
$bounds$;
UPDATE runnit_private.rival_duel_plans SET slots=ARRAY[1::bigint];
DO $stale_offer$
BEGIN
 IF runnit_private.cleanup_rival_duel_plans(1)<>1 THEN RAISE EXCEPTION 'Stale offer missed'; END IF;
 IF NOT EXISTS(SELECT FROM runnit_private.rival_duel_plans WHERE state='expired'
    AND distance IS NULL AND slots IS NULL AND slot IS NULL AND cleanup_due_ms=receipt_until_ms)
 OR runnit_private.cleanup_rival_duel_plans()<>0
 THEN RAISE EXCEPTION 'Stale offer still exposes options or lost its replay fence'; END IF;
END
$stale_offer$;
ROLLBACK TO stale_offer;

SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $answer$
DECLARE a uuid:=current_setting('test.a')::uuid; b uuid:=auth.uid(); rev uuid:=current_setting('test.rev')::uuid;
 pid uuid:=current_setting('test.nonce')::uuid; ms bigint:=current_setting('test.time')::bigint;
 denied jsonb:=current_setting('test.denied')::jsonb; offered jsonb:=current_setting('test.offer')::jsonb;
 version uuid:=(offered#>>'{plan,revision}')::uuid; accepted jsonb; updated uuid;
BEGIN
 IF public.rival_duel_plans(b,'list',a,rev,NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM offered
 OR public.rival_duel_plans(b,'cancel',a,rev,pid,version,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR public.rival_duel_plans(b,'accept',a,rev,pid,version,NULL,NULL,ms+500) IS DISTINCT FROM denied
 OR public.rival_duel_plans(b,'accept',a,rev,pid,gen_random_uuid(),NULL,NULL,ms) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Recipient access or CAS failed'; END IF;
 accepted:=public.rival_duel_plans(b,'accept',a,rev,pid,version,NULL,NULL,ms+1000);
 updated:=(accepted#>>'{plan,revision}')::uuid;
 IF updated IS NULL OR updated=version
 OR accepted IS DISTINCT FROM jsonb_set(jsonb_set(offered,'{plan,revision}',to_jsonb(updated)),'{plan,slot}',to_jsonb(ms+1000))
 OR public.rival_duel_plans(b,'accept',a,rev,pid,version,NULL,NULL,ms+1000) IS DISTINCT FROM accepted
 OR public.rival_duel_plans(b,'accept',a,rev,pid,version,NULL,NULL,ms) IS DISTINCT FROM denied
 OR public.rival_duel_plans(b,'decline',a,rev,pid,version,NULL,NULL,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Accepted revision, replay or stale action failed'; END IF;
 PERFORM set_config('test.accepted',accepted::text,true);
END
$answer$;
SAVEPOINT withdrawal;
DO $withdraw$
DECLARE a uuid:=current_setting('test.a')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 pid uuid:=current_setting('test.nonce')::uuid; empty_result jsonb:=current_setting('test.empty')::jsonb;
 version uuid:=(current_setting('test.accepted')::jsonb#>>'{plan,revision}')::uuid;
BEGIN
 FOR i IN 1..2 LOOP
  IF public.rival_duel_plans(auth.uid(),'decline',a,rev,pid,version,NULL,NULL,NULL) IS DISTINCT FROM empty_result
  THEN RAISE EXCEPTION 'Recipient could not withdraw or replay withdrawal'; END IF;
 END LOOP;
END
$withdraw$;
ROLLBACK TO withdrawal;
RESET ROLE;
SAVEPOINT login;
DELETE FROM auth.sessions WHERE user_id=current_setting('test.b')::uuid;
SET LOCAL ROLE authenticated;
DO $login$
BEGIN
 BEGIN
  PERFORM public.rival_duel_plans(auth.uid(),'list',current_setting('test.a')::uuid,current_setting('test.rev')::uuid,
   NULL,NULL,NULL,NULL,NULL);
  RAISE EXCEPTION 'Revoked session gained access';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$login$;
ROLLBACK TO login;
SAVEPOINT elapsed;
UPDATE runnit_private.rival_duel_plans SET slots=ARRAY[1::bigint],slot=1;
SET LOCAL ROLE authenticated;
DO $elapsed$
BEGIN
 IF public.rival_duel_plans(auth.uid(),'list',current_setting('test.a')::uuid,current_setting('test.rev')::uuid,
  NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Agreed plan never expired'; END IF;
END
$elapsed$;
ROLLBACK TO elapsed;
SAVEPOINT stale_appointment;
-- Leave a later proposed alternative in the future. Expiry must follow
-- the accepted time, but its nonce still fences that later alternative.
UPDATE runnit_private.rival_duel_plans SET slot=current_setting('test.time')::bigint-9000000,
 slots=ARRAY[current_setting('test.time')::bigint-9000000,current_setting('test.time')::bigint];
DO $grace$
BEGIN
 IF runnit_private.cleanup_rival_duel_plans()<>0 THEN RAISE EXCEPTION 'Appointment grace ignored'; END IF;
END
$grace$;
UPDATE runnit_private.rival_duel_plans SET slot=1,slots=ARRAY[1::bigint,current_setting('test.time')::bigint];
DO $sweep$
BEGIN
 IF runnit_private.cleanup_rival_duel_plans()<>1 THEN RAISE EXCEPTION 'Stale appointment missed'; END IF;
 IF NOT EXISTS(SELECT FROM runnit_private.rival_duel_plans WHERE state='expired'
    AND distance IS NULL AND slots IS NULL AND slot IS NULL AND accepted_from IS NULL)
 THEN RAISE EXCEPTION 'Stale appointment retained schedule or lost receipt'; END IF;
END
$sweep$;
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $fence$
BEGIN
 IF public.rival_duel_plans(auth.uid(),'propose',current_setting('test.b')::uuid,current_setting('test.rev')::uuid,
   current_setting('test.nonce')::uuid,NULL,60,ARRAY[current_setting('test.time')::bigint],NULL)
   IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Cleanup allowed reuse inside original proposal horizon'; END IF;
END
$fence$;
ROLLBACK TO stale_appointment;
SAVEPOINT erase;
DELETE FROM auth.users WHERE id=current_setting('test.b')::uuid;
DO $cascade$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_duel_plans) THEN RAISE EXCEPTION 'Deleted account left a plan'; END IF;
END
$cascade$;
ROLLBACK TO erase;

SAVEPOINT stop;
SET LOCAL ROLE authenticated;
DO $blocked$
DECLARE a uuid:=current_setting('test.a')::uuid; rev uuid:=current_setting('test.rev')::uuid;
BEGIN
 PERFORM public.rival_contacts(auth.uid(),'block',a,rev);
 IF public.rival_duel_plans(auth.uid(),'list',a,rev,NULL,NULL,NULL,NULL,NULL)
  IS DISTINCT FROM current_setting('test.denied')::jsonb THEN RAISE EXCEPTION 'Stop failed'; END IF;
END
$blocked$;
RESET ROLE;
DO $gone$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_duel_plans) THEN RAISE EXCEPTION 'Stopped pair retained a plan'; END IF;
END
$gone$;
ROLLBACK TO stop;
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $host$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 pid uuid:=current_setting('test.nonce')::uuid; ms bigint:=current_setting('test.time')::bigint;
 denied jsonb:=current_setting('test.denied')::jsonb; empty_result jsonb:=current_setting('test.empty')::jsonb;
 original uuid:=(current_setting('test.offer')::jsonb#>>'{plan,revision}')::uuid;
 accepted jsonb:=current_setting('test.accepted')::jsonb; version uuid:=(accepted#>>'{plan,revision}')::uuid;
 next_id uuid; next_version uuid;
BEGIN
 IF public.rival_duel_plans(a,'list',b,rev,NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM accepted
 OR public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[ms,ms+1000,ms+2000,ms+3000],NULL) IS DISTINCT FROM accepted
 OR public.rival_duel_plans(a,'cancel',b,rev,pid,original,NULL,NULL,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Lost proposal acknowledgement or stale cancel changed acceptance'; END IF;
 FOR i IN 1..2 LOOP
  IF public.rival_duel_plans(a,'cancel',b,rev,pid,version,NULL,NULL,NULL) IS DISTINCT FROM empty_result
  THEN RAISE EXCEPTION 'Creator could not cancel or replay cancellation'; END IF;
 END LOOP;
 IF public.rival_duel_plans(a,'propose',b,rev,pid,NULL,60,ARRAY[ms,ms+1000,ms+2000,ms+3000],NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Replayed proposal reopened cancelled appointment'; END IF;
 FOR i IN 2..8 LOOP
  next_id:=gen_random_uuid();
  next_version:=(public.rival_duel_plans(a,'propose',b,rev,next_id,NULL,
    CASE WHEN i=2 THEN 100 ELSE 50 END,ARRAY[ms],NULL)#>>'{plan,revision}')::uuid;
  IF next_version IS NULL OR public.rival_duel_plans(a,'cancel',b,rev,pid,version,NULL,NULL,NULL) IS DISTINCT FROM denied
  THEN RAISE EXCEPTION 'New proposal rejected or superseded by stale cancellation'; END IF;
  IF public.rival_duel_plans(a,'cancel',b,rev,next_id,next_version,NULL,NULL,NULL) IS DISTINCT FROM empty_result
  THEN RAISE EXCEPTION 'Open proposal could not be withdrawn'; END IF;
 END LOOP;
 IF public.rival_duel_plans(a,'propose',b,rev,gen_random_uuid(),NULL,50,ARRAY[ms],NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Proposal cap bypassed'; END IF;
END
$host$;
RESET ROLE;
DO $private$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_duel_plans WHERE distance IS NOT NULL OR slots IS NOT NULL OR slot IS NOT NULL)
 OR (SELECT count(*) FROM public.duels)<>1 OR EXISTS(SELECT FROM public.duels WHERE status<>'completed')
 OR EXISTS(SELECT FROM runnit_private.route_training_slots)
 THEN RAISE EXCEPTION 'Closed times retained or plan started a race'; END IF;
END
$private$;
DO $retention$
DECLARE last_ms bigint:=current_setting('test.time')::bigint+3000;
BEGIN
 IF NOT EXISTS(SELECT FROM runnit_private.rival_duel_plans WHERE id=current_setting('test.nonce')::uuid
   AND receipt_until_ms BETWEEN last_ms+90000000 AND last_ms+176400000)
 OR runnit_private.cleanup_rival_duel_plans(500)<>0
 THEN RAISE EXCEPTION 'Terminal nonce deadline shortened'; END IF;
END
$retention$;
-- Simulate elapsed original times without changing the worker clock.
UPDATE runnit_private.rival_duel_plans SET receipt_until_ms=1,created_at=now()-interval '8 days';
SET LOCAL ROLE authenticated;
DO $expired_receipt$
BEGIN
 IF public.rival_duel_plans(auth.uid(),'cancel',current_setting('test.b')::uuid,current_setting('test.rev')::uuid,
   current_setting('test.nonce')::uuid,(current_setting('test.accepted')::jsonb#>>'{plan,revision}')::uuid,
   NULL,NULL,NULL) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Expired receipt acknowledged'; END IF;
END
$expired_receipt$;
RESET ROLE;
DO $bounded$
BEGIN
 IF runnit_private.cleanup_rival_duel_plans(2)<>2 THEN RAISE EXCEPTION 'Cleanup batch bound missed'; END IF;
 IF (SELECT count(*) FROM runnit_private.rival_duel_plans)<>6 THEN RAISE EXCEPTION 'Cleanup exceeded batch'; END IF;
 IF runnit_private.cleanup_rival_duel_plans()<>6 THEN RAISE EXCEPTION 'Old receipts retained'; END IF;
 IF runnit_private.cleanup_rival_duel_plans()<>0 THEN RAISE EXCEPTION 'Cleanup not idempotent'; END IF;
END
$bounded$;
SET LOCAL ROLE authenticated;
DO $late$
DECLARE b uuid:=current_setting('test.b')::uuid; rev uuid:=current_setting('test.rev')::uuid;
BEGIN
 IF public.rival_duel_plans(auth.uid(),'propose',b,rev,current_setting('test.nonce')::uuid,NULL,60,ARRAY[1::bigint],NULL)
   IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Purged nonce revived a past appointment'; END IF;
 -- A fresh plan still has to be purged on the following contact removal.
 IF public.rival_duel_plans(auth.uid(),'propose',b,rev,gen_random_uuid(),NULL,60,ARRAY[current_setting('test.time')::bigint],NULL)
   #>>'{plan,id}' IS NULL THEN RAISE EXCEPTION 'Cleanup blocked a new appointment'; END IF;
END
$late$;
DO $reconnect$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid; rev uuid:=current_setting('test.rev')::uuid; fresh uuid;
BEGIN
 fresh:=(public.rival_contacts(a,'remove',b,rev)#>>'{contacts,0,version}')::uuid;
 fresh:=(public.rival_contacts(a,'request',b,fresh)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 fresh:=(public.rival_contacts(b,'accept',a,fresh)#>>'{contacts,0,version}')::uuid;
 IF fresh IS NULL OR fresh=rev OR public.rival_duel_plans(b,'list',a,rev,NULL,NULL,NULL,NULL,NULL)
    IS DISTINCT FROM current_setting('test.denied')::jsonb
 OR public.rival_duel_plans(b,'list',a,fresh,NULL,NULL,NULL,NULL,NULL)
    IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Contact replacement inherited plans'; END IF;
END
$reconnect$;
RESET ROLE;
DO $removed$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_duel_plans) THEN RAISE EXCEPTION 'Removed pair retained receipts'; END IF;
END
$removed$;
ROLLBACK;
\echo [rival-duel-plans] contact, slots, CAS, replay, permissions, expiry, erasure and race isolation passed
