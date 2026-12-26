-- Disposable PostGIS only. Run after test_route_slot_race.sh committed
-- the slot candidate. The contact candidate and all fixtures roll back.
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
CREATE TEMP VIEW race_contract AS
 SELECT (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_proc p WHERE oid IN (
  'public.join_duel(uuid)'::regprocedure,'public.ready_for_duel(uuid)'::regprocedure,
  'public.get_duel_results(uuid)'::regprocedure,'runnit_session_private.can_enter_duel()'::regprocedure,
  'public.route_training_slot(uuid,text,uuid,integer)'::regprocedure)) AS functions,
 (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_policy p WHERE polrelid IN
  ('public.duels'::regclass,'public.users'::regclass,'public.duel_results'::regclass)) AS policies;
CREATE TEMP TABLE prior_contract AS TABLE race_contract;
\ir rival_contacts.sql
DO $acl$
DECLARE role_name text;
BEGIN
 IF (SELECT to_jsonb(c) FROM prior_contract c) IS DISTINCT FROM (SELECT to_jsonb(c) FROM race_contract c)
 THEN RAISE EXCEPTION 'Race contract changed'; END IF;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF has_table_privilege(role_name,'runnit_private.rival_contacts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  OR has_function_privilege(role_name,'runnit_private.rival_opponents(uuid)','EXECUTE')
  OR has_function_privilege(role_name,'public.rival_contacts(uuid,text,uuid,uuid)','EXECUTE')<>(role_name='authenticated')
  THEN RAISE EXCEPTION 'Unexpected rival contact ACL for %',role_name; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_publication_tables WHERE tablename='rival_contacts')
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='runnit_private.rival_contacts'::regclass)
 THEN RAISE EXCEPTION 'Exposed rival contact table'; END IF;
END
$acl$;

INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000091','contacts-a@example.invalid','{"display_name":"AeroPilot"}'),
 ('00000000-0000-4000-8000-000000000092','contacts-b@example.invalid','{"display_name":"BlueRush"}'),
 ('00000000-0000-4000-8000-000000000093','contacts-c@example.invalid','{"display_name":"Outsider"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000091',NULL),
 ('10000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000092',NULL),
 ('10000000-0000-4000-8000-000000000093','00000000-0000-4000-8000-000000000093',NULL);
-- At first only the retired race has two results and a completed
-- status. The two 60 m races each lack their challenger's time.
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT seed.id,'00000000-0000-4000-8000-000000000091',seed.peer,
 'SRID=4326;POINT(0 0)',1,seed.distance,seed.status,now()-interval '2 hours',now()-interval '1 hour',
 now()-interval '119 minutes',now()-interval '118 minutes',true,true
 FROM (VALUES
 ('20000000-0000-4000-8000-000000000091'::uuid,'00000000-0000-4000-8000-000000000092'::uuid,75,'completed'),
 ('20000000-0000-4000-8000-000000000092','00000000-0000-4000-8000-000000000093',60,'completed'),
 ('20000000-0000-4000-8000-000000000093','00000000-0000-4000-8000-000000000093',100,'abandoned'),
 ('20000000-0000-4000-8000-000000000094','00000000-0000-4000-8000-000000000092',60,'completed')
 ) seed(id,peer,distance,status);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds'
 FROM public.duels d CROSS JOIN LATERAL (VALUES (d.host_user_id,10500),(d.challenger_user_id,11000)) v(runner,ms)
 WHERE d.target_distance_m<>60 OR v.runner=d.host_user_id;

SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $history_only$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000092';
 denied jsonb:='{"ok":false,"contacts":[]}';
BEGIN
 IF (SELECT count(*) FROM public.get_duel_results('20000000-0000-4000-8000-000000000091'))<>2
 OR public.rival_contacts(auth.uid(),'list',NULL,NULL) IS DISTINCT FROM '{"ok":true,"contacts":[]}'::jsonb
 OR public.rival_contacts(auth.uid(),'request',peer,NULL) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'block',peer,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Retired result lost or admitted as contact evidence'; END IF;
END
$history_only$;
RESET ROLE;
-- Complete only the same pair's 60 m evidence. The outsider still has
-- one incomplete and one abandoned race, neither of which qualifies.
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT id,challenger_user_id,11000,start_at+interval '20 seconds'
 FROM public.duels WHERE id='20000000-0000-4000-8000-000000000094';
SET LOCAL ROLE authenticated;
SAVEPOINT private_stop;
DO $private$
DECLARE response jsonb;
BEGIN
 response:=public.rival_contacts(auth.uid(),'block','00000000-0000-4000-8000-000000000092',NULL);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'Initial stop missing'; END IF;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000092',true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000092',true);
 response:=public.rival_contacts(auth.uid(),'list',NULL,NULL);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'available' OR response#>'{contacts,0,version}' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'Initial stop changed the visible revision of a prior opponent'; END IF;
 response:=public.rival_contacts(auth.uid(),'request','00000000-0000-4000-8000-000000000091',NULL);
 IF response IS DISTINCT FROM '{"ok":false,"contacts":[]}'::jsonb THEN RAISE EXCEPTION 'Hidden stop bypassed'; END IF;
END
$private$;
ROLLBACK TO private_stop;
DO $outgoing$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000092';
 outsider uuid:='00000000-0000-4000-8000-000000000093';
 denied jsonb:='{"ok":false,"contacts":[]}'; response jsonb; rev uuid;
BEGIN
 response:=public.rival_contacts(auth.uid(),'list',NULL,NULL);
 IF response IS DISTINCT FROM jsonb_build_object('ok',true,'contacts',jsonb_build_array(
  jsonb_build_object('id',peer,'name','BlueRush','state','available','version',NULL)))
 THEN RAISE EXCEPTION 'Unexpected opponent list or disclosed foreign data'; END IF;
 BEGIN
  PERFORM public.rival_contacts(peer,'list',NULL,NULL);
  RAISE EXCEPTION 'Spoofed actor accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.rival_contacts(auth.uid(),'request',outsider,NULL) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'block',outsider,NULL) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'request',auth.uid(),NULL) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'list',peer,NULL) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'accept',peer,NULL) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'unknown',peer,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Fake peer, action or acceptance allowed'; END IF;
 response:=public.rival_contacts(auth.uid(),'request',peer,NULL);
 rev:=(response#>>'{contacts,0,version}')::uuid;
 IF rev IS NULL OR response#>>'{contacts,0,state}' IS DISTINCT FROM 'outgoing'
 OR public.rival_contacts(auth.uid(),'request',peer,NULL) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'accept',peer,rev) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'decline',peer,rev) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Sender gained an unauthorized transition'; END IF;
 PERFORM set_config('test.sent',rev::text,true);
END
$outgoing$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000093';
SET LOCAL test.session='10000000-0000-4000-8000-000000000093';
DO $third$
BEGIN
 IF public.rival_contacts(auth.uid(),'list',NULL,NULL) IS DISTINCT FROM '{"ok":true,"contacts":[]}'::jsonb
 OR public.rival_contacts(auth.uid(),'accept','00000000-0000-4000-8000-000000000091',current_setting('test.sent')::uuid)
    IS DISTINCT FROM '{"ok":false,"contacts":[]}'::jsonb
 THEN RAISE EXCEPTION 'Third account saw a relationship or accepted a leaked revision'; END IF;
END
$third$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $receive$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000091';
 denied jsonb:='{"ok":false,"contacts":[]}'; sent uuid:=current_setting('test.sent')::uuid;
 response jsonb; rev uuid;
BEGIN
 response:=public.rival_contacts(auth.uid(),'list',NULL,NULL);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'incoming'
 OR public.rival_contacts(auth.uid(),'request',peer,sent) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'remove',peer,sent) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'accept',peer,NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Reciprocal request, stale device or invalid removal accepted'; END IF;
 response:=public.rival_contacts(auth.uid(),'accept',peer,sent);
 rev:=(response#>>'{contacts,0,version}')::uuid;
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'accepted' OR rev IS NOT DISTINCT FROM sent
 OR public.rival_contacts(auth.uid(),'decline',peer,sent) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Stale decline undid acceptance'; END IF;
 PERFORM set_config('test.accepted',rev::text,true);
END
$receive$;
SAVEPOINT accepted_removal;
DO $remove$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000091';
 response jsonb; rev uuid:=current_setting('test.accepted')::uuid;
BEGIN
 response:=public.rival_contacts(auth.uid(),'remove',peer,rev);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'available'
 OR (response#>>'{contacts,0,version}')::uuid IS NOT DISTINCT FROM rev
 OR public.rival_contacts(auth.uid(),'accept',peer,current_setting('test.sent')::uuid)
    IS DISTINCT FROM '{"ok":false,"contacts":[]}'::jsonb
 THEN RAISE EXCEPTION 'Accepted contact removal or stale replay failed'; END IF;
END
$remove$;
ROLLBACK TO accepted_removal;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $stop$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000092';
 response jsonb; rev uuid:=current_setting('test.accepted')::uuid;
BEGIN
 response:=public.rival_contacts(auth.uid(),'list',NULL,NULL);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'Contact missing'; END IF;
 response:=public.rival_contacts(auth.uid(),'block',peer,rev);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'blocked'
 OR (SELECT count(*) FROM public.get_duel_results('20000000-0000-4000-8000-000000000091'))<>2
 OR NOT runnit_session_private.can_enter_duel()
 THEN RAISE EXCEPTION 'Contact stop changed racing or history'; END IF;
END
$stop$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $second_stop$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000091';
 denied jsonb:='{"ok":false,"contacts":[]}'; response jsonb; rev uuid;
BEGIN
 response:=public.rival_contacts(auth.uid(),'list',NULL,NULL);
 rev:=(response#>>'{contacts,0,version}')::uuid;
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'available'
 OR public.rival_contacts(auth.uid(),'unblock',peer,rev) IS DISTINCT FROM denied
 OR public.rival_contacts(auth.uid(),'request',peer,rev) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Contact stop disclosed or bypassed'; END IF;
 response:=public.rival_contacts(auth.uid(),'block',peer,rev);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'Second stop missing'; END IF;
END
$second_stop$;
RESET ROLE;
-- Age the synthetic throttle only, keeping both independent stops.
UPDATE runnit_private.rival_contacts SET last_lo=clock_timestamp()-interval '2 minutes';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $first_release$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000092';
 response jsonb; rev uuid;
BEGIN
 rev:=(public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 response:=public.rival_contacts(auth.uid(),'unblock',peer,rev);
 rev:=(response#>>'{contacts,0,version}')::uuid;
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'available'
 OR public.rival_contacts(auth.uid(),'request',peer,rev) IS DISTINCT FROM '{"ok":false,"contacts":[]}'::jsonb
 THEN RAISE EXCEPTION 'Unilateral release revived a stopped contact'; END IF;
END
$first_release$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000092';
SET LOCAL test.session='10000000-0000-4000-8000-000000000092';
DO $new_offer$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000091';
 response jsonb; rev uuid;
BEGIN
 rev:=(public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 response:=public.rival_contacts(auth.uid(),'unblock',peer,rev);
 rev:=(response#>>'{contacts,0,version}')::uuid;
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'available' THEN RAISE EXCEPTION 'Old relationship restored'; END IF;
 response:=public.rival_contacts(auth.uid(),'request',peer,rev);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'outgoing' THEN RAISE EXCEPTION 'New contact request blocked'; END IF;
END
$new_offer$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000091';
SET LOCAL test.session='10000000-0000-4000-8000-000000000091';
DO $decline$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000092';
 response jsonb; rev uuid;
BEGIN
 rev:=(public.rival_contacts(auth.uid(),'list',NULL,NULL)#>>'{contacts,0,version}')::uuid;
 response:=public.rival_contacts(auth.uid(),'decline',peer,rev);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'available' THEN RAISE EXCEPTION 'Decline failed'; END IF;
 rev:=(response#>>'{contacts,0,version}')::uuid;
 response:=public.rival_contacts(auth.uid(),'request',peer,rev);
 rev:=(response#>>'{contacts,0,version}')::uuid;
 response:=public.rival_contacts(auth.uid(),'remove',peer,rev);
 rev:=(response#>>'{contacts,0,version}')::uuid;
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'available'
 OR public.rival_contacts(auth.uid(),'request',peer,rev) IS DISTINCT FROM '{"ok":false,"contacts":[]}'::jsonb
 THEN RAISE EXCEPTION 'Withdrawal or per-recipient rate cap failed'; END IF;
END
$decline$;
RESET ROLE;
UPDATE runnit_private.rival_contacts SET requester=hi,pending_until=clock_timestamp()-interval '1 second';
SET LOCAL ROLE authenticated;
DO $expired$
DECLARE peer uuid:='00000000-0000-4000-8000-000000000092'; response jsonb;
BEGIN
 response:=public.rival_contacts(auth.uid(),'list',NULL,NULL);
 IF response#>>'{contacts,0,state}' IS DISTINCT FROM 'available'
 OR public.rival_contacts(auth.uid(),'accept',peer,(response#>>'{contacts,0,version}')::uuid)
    IS DISTINCT FROM '{"ok":false,"contacts":[]}'::jsonb
 THEN RAISE EXCEPTION 'Expired request accepted'; END IF;
END
$expired$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='10000000-0000-4000-8000-000000000091';
SET LOCAL ROLE authenticated;
DO $retired$
BEGIN
 BEGIN
  PERFORM public.rival_contacts(auth.uid(),'list',NULL,NULL);
  RAISE EXCEPTION 'Revoked login read contacts';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$retired$;
RESET ROLE;
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000000092';
DO $erasure$
BEGIN
 IF EXISTS(SELECT 1 FROM runnit_private.rival_contacts)
 OR NOT EXISTS(SELECT 1 FROM public.archived_personal_duel_times
  WHERE user_id='00000000-0000-4000-8000-000000000091' AND time_ms=10500 AND target_distance_m=75)
 OR NOT EXISTS(SELECT 1 FROM public.archived_personal_duel_times
  WHERE user_id='00000000-0000-4000-8000-000000000091' AND time_ms=10500 AND target_distance_m=60)
 THEN RAISE EXCEPTION 'Erasure leaked a contact or lost a personal time'; END IF;
END
$erasure$;
ROLLBACK;
\echo [rival-contacts] pair evidence, revisions, privacy, expiry, contact stops, erasure and race isolation passed
