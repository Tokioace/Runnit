-- Disposable fixture after test_upgrade_sprint_slots.sql. Roll back candidate and data.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT 1 FROM auth.sessions) OR EXISTS(SELECT 1 FROM public.duels)
 THEN RAISE EXCEPTION 'Fresh isolated schema required'; END IF;
END
$guard$;
CREATE TEMP VIEW slot_catalog AS
 SELECT (SELECT to_jsonb(p)-'prosrc' FROM pg_proc p
         WHERE oid='runnit_session_private.can_enter_duel()'::regprocedure) AS helper,
 (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_proc p
   WHERE oid IN ('public.join_duel(uuid)'::regprocedure,'public.ready_for_duel(uuid)'::regprocedure)) AS entry,
 (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_policy p WHERE polrelid IN
   ('public.duels'::regclass,'public.ghost_run_sessions'::regclass)) AS policies;
CREATE TEMP TABLE original_slot_catalog AS TABLE slot_catalog;
\ir route_training_slots.sql
DO $acl$
DECLARE role_name text;
BEGIN
 IF (SELECT to_jsonb(c) FROM slot_catalog c) IS DISTINCT FROM (SELECT to_jsonb(c) FROM original_slot_catalog c)
 THEN RAISE EXCEPTION 'Existing duel RPC, slot grants or policy changed'; END IF;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF has_table_privilege(role_name,'runnit_private.route_training_slots','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  OR has_function_privilege(role_name,'runnit_private.lock_race_actor()','EXECUTE')
  OR has_function_privilege(role_name,'public.route_training_slot(uuid,text,uuid,integer)','EXECUTE')<>(role_name='authenticated')
  THEN RAISE EXCEPTION 'Unexpected route slot privilege for %',role_name; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_publication_tables WHERE tablename='route_training_slots')
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='runnit_private.route_training_slots'::regclass)
 OR (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute
   WHERE attrelid='runnit_private.route_training_slots'::regclass AND attnum>0 AND NOT attisdropped)
   IS DISTINCT FROM ARRAY['user_id','generation','binding','expires_at']
 THEN RAISE EXCEPTION 'Unexpected training slot disclosure'; END IF;
END
$acl$;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000081','practice-a@example.invalid','{"display_name":"PracticeA"}'),
 ('00000000-0000-4000-8000-000000000082','practice-b@example.invalid','{"display_name":"PracticeB"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000081',NULL),
 ('10000000-0000-4000-8000-000000000083','00000000-0000-4000-8000-000000000081',NULL),
 ('10000000-0000-4000-8000-000000000082','00000000-0000-4000-8000-000000000082',NULL);
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000081';
SET LOCAL test.session='10000000-0000-4000-8000-000000000081';
SET LOCAL request.headers='{}';
DO $owner$
DECLARE
 attempt uuid:='20000000-0000-4000-8000-000000000081';
 denied jsonb:='{"ok":false,"generation":null,"ttl_ms":0}';
 ack jsonb; bad record;
BEGIN
 IF public.route_training_slot(auth.uid(),'probe',NULL,NULL)
   IS DISTINCT FROM '{"ok":true,"generation":1,"ttl_ms":0}'::jsonb
 THEN RAISE EXCEPTION 'Unexpected first probe'; END IF;
 FOR bad IN SELECT * FROM (VALUES
   (NULL::text,attempt,1),('unknown',attempt,1),('claim',NULL,1),('claim',attempt,NULL),
   ('claim',attempt,0),('probe',attempt,1),('renew','00000000-0000-0000-0000-000000000000'::uuid,1)
  ) invalid(action,nonce,generation)
 LOOP
  BEGIN
   PERFORM public.route_training_slot(auth.uid(),bad.action,bad.nonce,bad.generation);
   RAISE EXCEPTION 'Malformed request accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 BEGIN
  PERFORM public.route_training_slot('00000000-0000-4000-8000-000000000082','probe',NULL,NULL);
  RAISE EXCEPTION 'Other account probed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- A lost start request may arrive after the runner has already cancelled.
 IF public.route_training_slot(auth.uid(),'release',attempt,1)
     IS DISTINCT FROM '{"ok":true,"generation":1,"ttl_ms":0}'::jsonb
 THEN RAISE EXCEPTION 'Missing early cancellation'; END IF;
 IF public.route_training_slot(auth.uid(),'claim',attempt,1) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'renew',attempt,1) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'claim',attempt,3) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Fenced attempt revived or skipped generation'; END IF;
 ack:=public.route_training_slot(auth.uid(),'claim',attempt,2);
 IF ack-'ttl_ms' IS DISTINCT FROM '{"ok":true,"generation":2}'::jsonb
 OR coalesce((ack->>'ttl_ms')::int,0) NOT BETWEEN 1 AND 60000
 THEN RAISE EXCEPTION 'Unexpected claim'; END IF;
 IF runnit_session_private.can_enter_duel() IS NOT FALSE
 OR public.route_training_slot(auth.uid(),'probe',NULL,NULL) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'claim',gen_random_uuid(),2) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'release',gen_random_uuid(),2) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'release',attempt,3) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Competing attempt touched active reservation'; END IF;
END
$owner$;

-- No artificial sleep. Shorten this disposable fixture's lease deterministically.
RESET ROLE;
UPDATE runnit_private.route_training_slots SET expires_at=clock_timestamp()+interval '20 seconds';
SET LOCAL ROLE authenticated;
DO $retry$
DECLARE attempt uuid:='20000000-0000-4000-8000-000000000081'; ack jsonb;
BEGIN
 ack:=public.route_training_slot(auth.uid(),'claim',attempt,2);
 IF coalesce((ack->>'ttl_ms')::int,0) NOT BETWEEN 1 AND 20000
 THEN RAISE EXCEPTION 'Duplicate claim extended or lost lease'; END IF;
 ack:=public.route_training_slot(auth.uid(),'renew',attempt,2);
 IF coalesce((ack->>'ttl_ms')::int,0) NOT BETWEEN 20001 AND 60000
 THEN RAISE EXCEPTION 'Renewal did not refresh lease'; END IF;
END
$retry$;
SET LOCAL test.session='10000000-0000-4000-8000-000000000083';
DO $competitor$
DECLARE action text;
BEGIN
 FOREACH action IN ARRAY ARRAY['claim','release','renew'] LOOP
  IF public.route_training_slot(auth.uid(),action,'20000000-0000-4000-8000-000000000081',2)
      IS DISTINCT FROM '{"ok":false,"generation":null,"ttl_ms":0}'::jsonb
  THEN RAISE EXCEPTION 'Second login reused reservation'; END IF;
 END LOOP;
END
$competitor$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000082';
DO $wrong_session$
BEGIN
 BEGIN
  PERFORM public.route_training_slot(auth.uid(),'probe',NULL,NULL);
  RAISE EXCEPTION 'Mismatched login accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$wrong_session$;
SET LOCAL test.session='10000000-0000-4000-8000-000000000082';
DO $independent$
BEGIN
 IF (public.route_training_slot(auth.uid(),'claim','20000000-0000-4000-8000-000000000081',1)->>'ok')
    IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Independent account blocked'; END IF;
END
$independent$;

RESET ROLE;
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000000082';
DO $erasure$
BEGIN
 IF (SELECT count(*) FROM runnit_private.route_training_slots)<>1
 OR EXISTS(SELECT 1 FROM runnit_private.route_training_slots WHERE user_id='00000000-0000-4000-8000-000000000082')
 THEN RAISE EXCEPTION 'Erasure leaked training state or affected another account'; END IF;
END
$erasure$;
UPDATE runnit_private.route_training_slots SET expires_at=clock_timestamp()-interval '1 second';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000081';
SET LOCAL test.session='10000000-0000-4000-8000-000000000081';
DO $expired$
DECLARE
 attempt uuid:='20000000-0000-4000-8000-000000000081';
 replacement uuid:=gen_random_uuid();
 denied jsonb:='{"ok":false,"generation":null,"ttl_ms":0}';
BEGIN
 IF runnit_session_private.can_enter_duel() IS NOT TRUE
 OR public.route_training_slot(auth.uid(),'claim',attempt,2) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'renew',attempt,2) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'probe',NULL,NULL)
      IS DISTINCT FROM '{"ok":true,"generation":3,"ttl_ms":0}'::jsonb
 THEN RAISE EXCEPTION 'Expired lease did not retire'; END IF;
 IF (public.route_training_slot(auth.uid(),'claim',replacement,3)->>'ok') IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Replacement attempt rejected'; END IF;
 IF public.route_training_slot(auth.uid(),'release',attempt,2) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Delayed release cancelled a newer training'; END IF;
 IF public.route_training_slot(auth.uid(),'release',replacement,3)
     IS DISTINCT FROM '{"ok":true,"generation":3,"ttl_ms":0}'::jsonb
 THEN RAISE EXCEPTION 'Release failed'; END IF;
 IF public.route_training_slot(auth.uid(),'release',replacement,3) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'claim',replacement,3) IS DISTINCT FROM denied
 OR runnit_session_private.can_enter_duel() IS NOT TRUE
 THEN RAISE EXCEPTION 'Released attempt revived'; END IF;
END
$expired$;
-- A headerless 951 host still starts a supported challenge after release.
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,50,'open');
DO $duel$
BEGIN
 IF public.route_training_slot(auth.uid(),'probe',NULL,NULL)
    IS DISTINCT FROM '{"ok":false,"generation":null,"ttl_ms":0}'::jsonb
 THEN RAISE EXCEPTION 'Training allowed during existing duel'; END IF;
END
$duel$;
RESET ROLE;
ROLLBACK;
\echo [route-training] private grants, cancellation, recovery, expiry and 951 admission passed
