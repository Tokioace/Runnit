-- Only the restarted, isolated 951 recovery copy. Use the installed RPCs.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $fixture$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.duels)<>1 OR (SELECT count(*) FROM public.ghost_run_sessions)<>2
 OR EXISTS(SELECT FROM public.private_courses) OR EXISTS(SELECT FROM runnit_private.shared_courses)
 THEN RAISE EXCEPTION 'Expected restarted synthetic recovery copy'; END IF;
END
$fixture$;
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $courses$
DECLARE
 owner_id constant uuid:='00000000-0000-4000-8000-000000000071';
 reader_id constant uuid:='00000000-0000-4000-8000-000000000072';
 owner_session constant text:='10000000-0000-4000-8000-000000000071';
 reader_session constant text:='10000000-0000-4000-8000-000000000072';
 course constant uuid:='20000000-0000-4000-8000-000000000071';
 link constant uuid:='30000000-0000-4000-8000-000000000071';
 path constant jsonb:='[[0,0],[0.001,0]]';
 denied constant jsonb:='{"ok":false,"items":[]}';
 empty_set constant jsonb:='{"ok":true,"items":[]}';
 mapping constant jsonb:=jsonb_build_object('ok',true,'items',jsonb_build_array(
   jsonb_build_object('id',link,'course_id',course)));
 original public.private_courses; visible jsonb;
BEGIN
 PERFORM set_config('test.actor',owner_id::text,true);
 PERFORM set_config('test.session',owner_session,true);
 IF auth.uid() IS DISTINCT FROM owner_id OR runnit_session_private.has_live_session() IS NOT TRUE
 THEN RAISE EXCEPTION 'Missing restored course owner session'; END IF;

 -- Free routes retain their measured length independently of sprint slots.
 IF public.save_private_course(owner_id,course,'Path A',path) IS DISTINCT FROM course
 THEN RAISE EXCEPTION 'Course save failed'; END IF;
 SELECT * INTO STRICT original FROM public.private_courses WHERE user_id=owner_id AND id=course;
 IF original.name IS DISTINCT FROM 'Path A' OR original.points IS DISTINCT FROM path
 OR abs(original.meters-111.1949266)>0.00001 OR original.parent_id IS NOT NULL
 THEN RAISE EXCEPTION 'Invalid private course readback'; END IF;
 IF public.save_private_course(owner_id,course,'Path A',path) IS DISTINCT FROM course
 THEN RAISE EXCEPTION 'Course retry failed'; END IF;
 BEGIN
  PERFORM public.save_private_course(owner_id,course,'Path A','[[0,0],[0,0.001]]');
  RAISE EXCEPTION 'Retry replaced the original geometry';
 EXCEPTION WHEN unique_violation THEN NULL; END;

 PERFORM set_config('test.actor',reader_id::text,true);
 PERFORM set_config('test.session',reader_session,true);
 IF auth.uid() IS DISTINCT FROM reader_id OR runnit_session_private.has_live_session() IS NOT TRUE
 THEN RAISE EXCEPTION 'Missing restored reader session'; END IF;
 IF EXISTS(SELECT FROM public.private_courses) OR public.shared_courses('list') IS DISTINCT FROM empty_set
 OR public.shared_courses('get',course) IS DISTINCT FROM denied
 OR public.shared_courses('publish',link,course) IS DISTINCT FROM denied
 OR public.delete_private_course(reader_id,course) IS NOT FALSE
 THEN RAISE EXCEPTION 'Foreign private course accessible'; END IF;
 BEGIN
  PERFORM public.delete_private_course(owner_id,course);
  RAISE EXCEPTION 'Reader deleted the owner course';
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM IS DISTINCT FROM 'Login required' THEN RAISE; END IF;
 END;

 -- A stale session cannot use even an exact retry to confirm a private path.
 PERFORM set_config('test.actor',owner_id::text,true);
 IF runnit_session_private.has_live_session() IS NOT FALSE OR EXISTS(SELECT FROM public.private_courses)
 OR public.shared_courses('publish',link,course) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Mismatched session gained course access'; END IF;
 BEGIN
  PERFORM public.save_private_course(owner_id,course,'Path A',path);
  RAISE EXCEPTION 'Mismatched session confirmed private path';
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM IS DISTINCT FROM 'Login required' THEN RAISE; END IF;
 END;
 PERFORM set_config('test.session',owner_session,true);
 IF (SELECT count(*) FROM public.private_courses)<>1
 OR NOT EXISTS(SELECT FROM public.private_courses c WHERE c IS NOT DISTINCT FROM original)
 THEN RAISE EXCEPTION 'Retry or account switch changed the private course'; END IF;
 IF public.shared_courses('publish',link,course) IS DISTINCT FROM mapping
 THEN RAISE EXCEPTION 'Course publication failed'; END IF;
 IF public.shared_courses('publish',link,course) IS DISTINCT FROM mapping
 THEN RAISE EXCEPTION 'Publication retry changed link'; END IF;

 -- Compare the entire projection to exclude private identifiers and metadata.
 visible:=jsonb_build_object('ok',true,'items',jsonb_build_array(
   jsonb_build_object('id',link,'name','Path A','points',path,'meters',original.meters)));
 PERFORM set_config('test.actor',reader_id::text,true);
 PERFORM set_config('test.session',reader_session,true);
 IF EXISTS(SELECT FROM public.private_courses) OR public.shared_courses('mine') IS DISTINCT FROM empty_set
 OR public.shared_courses('list') IS DISTINCT FROM visible OR public.shared_courses('get',link) IS DISTINCT FROM visible
 OR public.shared_courses('withdraw',link) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Incorrect reader access to shared course'; END IF;
 -- The same private ID in another account must survive owner deletion.
 IF public.save_private_course(reader_id,course,'Path B','[[0,0],[0,0.002]]') IS DISTINCT FROM course
 THEN RAISE EXCEPTION 'Private course ID was not scoped to its account'; END IF;

 PERFORM set_config('test.actor',owner_id::text,true);
 PERFORM set_config('test.session',owner_session,true);
 IF public.shared_courses('withdraw',link) IS DISTINCT FROM empty_set
 THEN RAISE EXCEPTION 'Withdrawal failed'; END IF;
 IF public.shared_courses('withdraw',link) IS DISTINCT FROM empty_set
 OR public.shared_courses('mine') IS DISTINCT FROM empty_set
 OR public.shared_courses('publish',link,course) IS DISTINCT FROM denied
 OR NOT EXISTS(SELECT FROM public.private_courses c WHERE c IS NOT DISTINCT FROM original)
 THEN RAISE EXCEPTION 'Withdrawal retry changed source or revived link'; END IF;
 PERFORM set_config('test.actor',reader_id::text,true);
 PERFORM set_config('test.session',reader_session,true);
 IF public.shared_courses('list') IS DISTINCT FROM empty_set OR public.shared_courses('get',link) IS DISTINCT FROM denied
 OR public.shared_courses('publish',link,course) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Reader recovered or reused a withdrawn link'; END IF;

 PERFORM set_config('test.actor',owner_id::text,true);
 PERFORM set_config('test.session',owner_session,true);
 IF public.delete_private_course(owner_id,course) IS NOT TRUE THEN RAISE EXCEPTION 'Delete failed'; END IF;
 IF public.delete_private_course(owner_id,course) IS NOT FALSE THEN RAISE EXCEPTION 'Delete retry failed'; END IF;
 BEGIN
  PERFORM public.save_private_course(owner_id,course,'Path A',path);
  RAISE EXCEPTION 'Late retry restored a deleted course';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 IF EXISTS(SELECT FROM public.private_courses) THEN RAISE EXCEPTION 'Deleted course still visible'; END IF;
 PERFORM set_config('test.actor',reader_id::text,true);
 PERFORM set_config('test.session',reader_session,true);
 IF (SELECT count(*) FROM public.private_courses)<>1 OR NOT EXISTS(SELECT FROM public.private_courses
    WHERE user_id=reader_id AND id=course AND name='Path B' AND points='[[0,0],[0,0.002]]'::jsonb)
 THEN RAISE EXCEPTION 'Deletion affected the independent course'; END IF;
END
$courses$;
ROLLBACK;
\echo [street-courses] restored private paths, account isolation, sharing, withdrawal and deletion passed
