-- Disposable PostGIS after test_route_slot_race.sh, before test_rival_duel_start_race.sh.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.duels)
 OR EXISTS(SELECT FROM public.duel_results) OR EXISTS(SELECT FROM public.archived_personal_duel_times)
 THEN RAISE EXCEPTION 'Fresh isolated schema required'; END IF;
END
$guard$;
\ir private_courses.sql
\ir rival_contacts.sql
\ir shared_courses.sql

DO $acl$
DECLARE role_name text; tbl text; rpc regprocedure:='public.shared_courses(text,uuid,uuid)'::regprocedure;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  FOREACH tbl IN ARRAY ARRAY['shared_courses','shared_course_keys','shared_course_reports'] LOOP
   IF has_table_privilege(role_name,'runnit_private.'||tbl,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename=tbl)
   OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('runnit_private.'||tbl)::regclass)
   OR EXISTS(SELECT FROM pg_policy WHERE polrelid=('runnit_private.'||tbl)::regclass)
   THEN RAISE EXCEPTION 'Unexpected exposure for % and %',role_name,tbl; END IF;
  END LOOP;
  IF has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
  OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND prosecdef AND 'search_path=pg_catalog'=ANY(proconfig)
    AND proargnames=ARRAY['p_action','p_id','p_course'] AND pronargdefaults=2
    AND prorettype='jsonb'::regtype AND NOT proretset AND NOT proisstrict AND provolatile='v')
  THEN RAISE EXCEPTION 'Incorrect RPC contract'; END IF;
 END LOOP;
END
$acl$;

INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000071','course-a@example.invalid','{"display_name":"PathA"}'),
 ('00000000-0000-4000-8000-000000000072','course-b@example.invalid','{"display_name":"PathB"}'),
 ('00000000-0000-4000-8000-000000000073','course-c@example.invalid','{"display_name":"PathC"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000071',NULL),
 ('10000000-0000-4000-8000-000000000072','00000000-0000-4000-8000-000000000072',NULL),
 ('10000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000073',NULL);
SET LOCAL test.denied='{"ok":false,"items":[]}';
SET LOCAL test.empty='{"ok":true,"items":[]}';
SET LOCAL test.root='20000000-0000-4000-8000-000000000071';
SET LOCAL test.child='20000000-0000-4000-8000-000000000072';
SET LOCAL test.link='30000000-0000-4000-8000-000000000071';
SET LOCAL test.replacement='30000000-0000-4000-8000-000000000072';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $owner$
DECLARE
 root uuid:=current_setting('test.root')::uuid; child uuid:=current_setting('test.child')::uuid;
 link uuid:=current_setting('test.link')::uuid;
 denied jsonb:=current_setting('test.denied')::jsonb; empty_set jsonb:=current_setting('test.empty')::jsonb;
 mapping jsonb:=jsonb_build_object('ok',true,'items',jsonb_build_array(jsonb_build_object('id',link,'course_id',child)));
 shape jsonb;
BEGIN
 PERFORM public.save_private_course(auth.uid(),root,'Private parent','[[0,0],[0.001,0]]');
 PERFORM public.save_private_course(auth.uid(),child,'Park','[[0,0],[0.001,0],[0,0]]',root);
 IF public.shared_courses('mine') IS DISTINCT FROM empty_set OR public.shared_courses('list') IS DISTINCT FROM empty_set
 OR public.shared_courses(NULL) IS DISTINCT FROM denied OR public.shared_courses('unknown',link) IS DISTINCT FROM denied
 OR public.shared_courses('publish',link) IS DISTINCT FROM denied
 OR public.shared_courses('publish',NULL,child) IS DISTINCT FROM denied
 OR public.shared_courses('publish',auth.uid(),child) IS DISTINCT FROM denied
 OR public.shared_courses('publish',child,child) IS DISTINCT FROM denied
 OR public.shared_courses('publish',root,child) IS DISTINCT FROM denied
 OR public.shared_courses('publish','30000000-0000-1000-8000-000000000071',child) IS DISTINCT FROM denied
 OR public.shared_courses('list',link) IS DISTINCT FROM denied OR public.shared_courses('get') IS DISTINCT FROM denied
 OR public.shared_courses('get',child) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Private path disclosed or invalid request admitted'; END IF;
 IF public.shared_courses('publish',link,child) IS DISTINCT FROM mapping THEN RAISE EXCEPTION 'Publish failed'; END IF;
 IF public.shared_courses('publish',link,child) IS DISTINCT FROM mapping
 OR public.shared_courses('mine') IS DISTINCT FROM jsonb_set(mapping,'{items,0,name}','"Park"')
 OR public.shared_courses('publish',link,root) IS DISTINCT FROM denied
 OR public.shared_courses('publish',gen_random_uuid(),child) IS DISTINCT FROM denied
 OR public.shared_courses('withdraw',link,child) IS DISTINCT FROM denied
 OR public.shared_courses('report',link) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Replay, version or ownership conflict'; END IF;
 SELECT jsonb_build_object('ok',true,'items',jsonb_build_array(jsonb_build_object(
   'id',link,'name',c.name,'points',c.points,'meters',c.meters))) INTO STRICT shape
 FROM public.private_courses c WHERE c.id=child;
 PERFORM set_config('test.visible',shape::text,true);
END
$owner$;

SET LOCAL test.actor='00000000-0000-4000-8000-000000000072';
DO $stale$
DECLARE denied jsonb:=current_setting('test.denied')::jsonb; link uuid:=current_setting('test.link')::uuid;
BEGIN
 IF public.shared_courses('list') IS DISTINCT FROM denied OR public.shared_courses('get',link) IS DISTINCT FROM denied
 OR public.shared_courses('report',link) IS DISTINCT FROM denied OR public.shared_courses('mine') IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Wrong session admitted'; END IF;
END
$stale$;
SET LOCAL test.session='10000000-0000-4000-8000-000000000072';
DO $reader$
DECLARE
 denied jsonb:=current_setting('test.denied')::jsonb; link uuid:=current_setting('test.link')::uuid;
 child uuid:=current_setting('test.child')::uuid; visible jsonb:=current_setting('test.visible')::jsonb;
BEGIN
 IF EXISTS(SELECT FROM public.private_courses)
 OR public.shared_courses('mine') IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR public.shared_courses('withdraw',link) IS DISTINCT FROM denied
 OR public.shared_courses('publish',gen_random_uuid(),child) IS DISTINCT FROM denied
 OR public.shared_courses('list') IS DISTINCT FROM visible OR public.shared_courses('get',link) IS DISTINCT FROM visible
 THEN RAISE EXCEPTION 'Invalid shared projection or foreign access'; END IF;
 -- Same private UUID, different account. Never expose or alter its twin.
 PERFORM public.save_private_course(auth.uid(),child,'Different','[[0,0],[0,0.002]]');
 IF public.shared_courses('publish',link,child) IS DISTINCT FROM denied
 OR public.shared_courses('get',link) IS DISTINCT FROM visible
 THEN RAISE EXCEPTION 'Link collision'; END IF;
END
$reader$;
RESET ROLE;

-- Exercise both directions without manufacturing a race or contact request.
INSERT INTO runnit_private.rival_contacts(lo,hi,revision_lo,stopped_lo,stopped_hi,accepted)
 VALUES('00000000-0000-4000-8000-000000000071',auth.uid(),gen_random_uuid(),true,false,false);
SET LOCAL ROLE authenticated;
DO $blocked$
DECLARE link uuid:=current_setting('test.link')::uuid;
BEGIN
 IF public.shared_courses('list') IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR public.shared_courses('get',link) IS DISTINCT FROM current_setting('test.denied')::jsonb
 OR public.shared_courses('report',link) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Owner block bypassed'; END IF;
END
$blocked$;
RESET ROLE;
UPDATE runnit_private.rival_contacts SET stopped_lo=false,stopped_hi=true,revision_hi=gen_random_uuid();
SET LOCAL ROLE authenticated;
DO $stopped$
DECLARE link uuid:=current_setting('test.link')::uuid;
BEGIN
 IF public.shared_courses('list') IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR public.shared_courses('get',link) IS DISTINCT FROM current_setting('test.denied')::jsonb
 OR public.shared_courses('report',link) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Reader block bypassed'; END IF;
END
$stopped$;
RESET ROLE;
UPDATE runnit_private.rival_contacts SET stopped_hi=false;
SET LOCAL ROLE authenticated;
DO $report$
DECLARE link uuid:=current_setting('test.link')::uuid; empty_set jsonb:=current_setting('test.empty')::jsonb;
BEGIN
 IF public.shared_courses('report',link) IS DISTINCT FROM empty_set THEN RAISE EXCEPTION 'Report failed'; END IF;
 IF public.shared_courses('report',link) IS DISTINCT FROM empty_set OR public.shared_courses('list') IS DISTINCT FROM empty_set
 OR public.shared_courses('get',link) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Report idempotence or hiding failed'; END IF;
END
$report$;
RESET ROLE;
DO $intake$
BEGIN
 IF (SELECT count(*) FROM runnit_private.shared_course_reports)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.shared_course_reports
   WHERE reporter_id=auth.uid() AND course_id=current_setting('test.child')::uuid)
 THEN RAISE EXCEPTION 'Missing or duplicate moderation reference'; END IF;
END
$intake$;
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000073';
SET LOCAL test.session='10000000-0000-4000-8000-000000000073';
DO $outside$
BEGIN
 IF public.shared_courses('list') IS DISTINCT FROM current_setting('test.visible')::jsonb
 THEN RAISE EXCEPTION 'Private report changed another reader'; END IF;
END
$outside$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $withdraw$
DECLARE
 link uuid:=current_setting('test.link')::uuid; fresh uuid:=current_setting('test.replacement')::uuid;
 child uuid:=current_setting('test.child')::uuid;
 denied jsonb:=current_setting('test.denied')::jsonb; empty_set jsonb:=current_setting('test.empty')::jsonb;
BEGIN
 IF public.shared_courses('withdraw',link) IS DISTINCT FROM empty_set THEN RAISE EXCEPTION 'Withdraw failed'; END IF;
 IF public.shared_courses('withdraw',link) IS DISTINCT FROM empty_set
 OR public.shared_courses('get',link) IS DISTINCT FROM denied
 OR public.shared_courses('publish',link,child) IS DISTINCT FROM denied
 OR public.shared_courses('mine') IS DISTINCT FROM empty_set
 THEN RAISE EXCEPTION 'Late retry republished a withdrawn link'; END IF;
 IF public.shared_courses('publish',fresh,child)->'ok' IS DISTINCT FROM 'true'::jsonb
 THEN RAISE EXCEPTION 'Explicit republish failed'; END IF;
 IF public.shared_courses('withdraw',link) IS DISTINCT FROM empty_set
 OR public.shared_courses('get',fresh)->'ok' IS DISTINCT FROM 'true'::jsonb
 THEN RAISE EXCEPTION 'Stale withdrawal affected new share'; END IF;
END
$withdraw$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000072';
SET LOCAL test.session='10000000-0000-4000-8000-000000000072';
DO $hidden$
BEGIN
 IF public.shared_courses('get',current_setting('test.replacement')::uuid) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'A new link bypassed reporting'; END IF;
END
$hidden$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
SELECT public.delete_private_course(auth.uid(),current_setting('test.child')::uuid);
RESET ROLE;
DO $removed$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.shared_courses) OR EXISTS(SELECT FROM runnit_private.shared_course_reports)
 OR (SELECT count(*) FROM public.private_courses)<>2
 THEN RAISE EXCEPTION 'Private deletion did not retire only its own share'; END IF;
END
$removed$;

SET LOCAL ROLE authenticated;
DO $page$
DECLARE version uuid; link uuid; latest uuid; items jsonb;
BEGIN
 FOR n IN 1..51 LOOP
  version:=gen_random_uuid(); link:=gen_random_uuid();
  PERFORM public.save_private_course(auth.uid(),version,'Park '||n,'[[0,0],[0,0.001]]');
  IF public.shared_courses('publish',link,version)->'ok' IS DISTINCT FROM 'true'::jsonb
  THEN RAISE EXCEPTION 'Missing publication'; END IF;
  latest:=link;
 END LOOP;
 items:=public.shared_courses('list')->'items';
 IF jsonb_array_length(items) IS DISTINCT FROM 50 OR items->0->>'id' IS DISTINCT FROM latest::text
 OR items->49->>'name' IS DISTINCT FROM 'Park 2'
 OR jsonb_array_length(public.shared_courses('mine')->'items') IS DISTINCT FROM 51
 THEN RAISE EXCEPTION 'Incorrect recent order, feed size or owner enumeration'; END IF;
 PERFORM set_config('test.latest',latest::text,true);
END
$page$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000072';
SET LOCAL test.session='10000000-0000-4000-8000-000000000072';
DO $filter$
DECLARE items jsonb;
BEGIN
 PERFORM public.shared_courses('report',current_setting('test.latest')::uuid);
 items:=public.shared_courses('list')->'items';
 IF jsonb_array_length(items) IS DISTINCT FROM 50 OR items->0->>'name' IS DISTINCT FROM 'Park 50'
 OR items->49->>'name' IS DISTINCT FROM 'Park 1' THEN RAISE EXCEPTION 'Filtered after page limit'; END IF;
END
$filter$;
RESET ROLE;
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000000071';
DO $erased$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.shared_courses) OR EXISTS(SELECT FROM runnit_private.shared_course_reports)
 OR EXISTS(SELECT FROM runnit_private.shared_course_keys WHERE owner_id IS NOT NULL)
 OR (SELECT count(*) FROM public.private_courses)<>1
 THEN RAISE EXCEPTION 'Account erasure or owner isolation failed'; END IF;
END
$erased$;
SET LOCAL ROLE authenticated;
DO $retired$
BEGIN
 IF public.shared_courses('publish',current_setting('test.latest')::uuid,current_setting('test.child')::uuid)
   IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'An erased link was reassigned'; END IF;
END
$retired$;
ROLLBACK;
\echo [shared-courses] opt-in, visibility, report, withdrawal, replay, projection, pagination and erasure passed
