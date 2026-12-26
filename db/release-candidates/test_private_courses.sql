-- Disposable PostGIS CI after test_fresh_schema.sql. Roll back candidate and data.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT 1 FROM auth.sessions) THEN
  RAISE EXCEPTION 'Fresh isolated schema required';
 END IF;
END
$guard$;
\ir private_courses.sql
DO $acl$
DECLARE role_name text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF has_table_privilege(role_name,'runnit_private.course_keys','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  OR has_function_privilege(role_name,'runnit_private.lock_course_owner(uuid)','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.course_meters(jsonb)','EXECUTE')
  OR has_table_privilege(role_name,'public.private_courses','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  OR has_table_privilege(role_name,'public.private_courses','SELECT')<>(role_name='authenticated')
  OR has_function_privilege(role_name,'public.save_private_course(uuid,uuid,text,jsonb,uuid)','EXECUTE')<>(role_name='authenticated')
  OR has_function_privilege(role_name,'public.delete_private_course(uuid,uuid)','EXECUTE')<>(role_name='authenticated')
  THEN RAISE EXCEPTION 'Unexpected private course ACL for %',role_name; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
           AND tablename IN ('private_courses','course_keys'))
 THEN RAISE EXCEPTION 'Private course publication'; END IF;
END
$acl$;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000071','path-a@example.invalid','{"display_name":"PathA"}'),
 ('00000000-0000-4000-8000-000000000072','path-b@example.invalid','{"display_name":"PathB"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000071',NULL),
 ('10000000-0000-4000-8000-000000000072','00000000-0000-4000-8000-000000000072',NULL);
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $owner$
DECLARE root uuid:='20000000-0000-4000-8000-000000000071';
 child uuid:='20000000-0000-4000-8000-000000000072';
 path jsonb:='[[0,0],[0.001,0]]'; original public.private_courses;
BEGIN
 IF public.save_private_course(auth.uid(),root,' A ',path) IS DISTINCT FROM root
 THEN RAISE EXCEPTION 'Missing save acknowledgement'; END IF;
 SELECT * INTO STRICT original FROM public.private_courses WHERE id=root AND user_id=auth.uid();
 IF original.name<>'A' OR original.points<>path OR original.parent_id IS NOT NULL
 OR abs(original.meters-111.1949266)>0.00001
 THEN RAISE EXCEPTION 'Wrong route readback'; END IF;
 IF public.save_private_course(auth.uid(),root,'A',path) IS DISTINCT FROM root
 THEN RAISE EXCEPTION 'Missing retry acknowledgement'; END IF;
 PERFORM public.save_private_course(auth.uid(),child,'Loop','[[0,0],[0.001,0],[0,0]]',root);
 IF NOT EXISTS(SELECT 1 FROM public.private_courses c WHERE c.id=child AND c.parent_id=root
               AND abs(c.meters-2*original.meters)<0.00001)
 THEN RAISE EXCEPTION 'Version or loop distance missing'; END IF;
 BEGIN
  PERFORM public.save_private_course(auth.uid(),root,'Different',path);
  RAISE EXCEPTION 'Reused key changed title';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  PERFORM public.save_private_course(auth.uid(),root,'A','[[0,0],[0,0.001]]');
  RAISE EXCEPTION 'Reused key changed equal-length geometry';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  PERFORM public.save_private_course(auth.uid(),child,'Loop','[[0,0],[0.001,0],[0,0]]');
  RAISE EXCEPTION 'Reused key changed parent';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 IF (SELECT count(*) FROM public.private_courses)<>2
 OR NOT EXISTS(SELECT 1 FROM public.private_courses c WHERE c IS NOT DISTINCT FROM original)
 THEN RAISE EXCEPTION 'Original changed or duplicated'; END IF;
END
$owner$;

DO $invalid$
DECLARE path jsonb; title text; key_id uuid:='20000000-0000-4000-8000-000000000073';
 long_path jsonb;
BEGIN
 SELECT jsonb_agg(jsonb_build_array(0,n*0.00003) ORDER BY n) INTO long_path FROM generate_series(1,2048) n;
 FOR path IN SELECT * FROM (VALUES
   (NULL::jsonb),('null'),('{}'),('[]'),('[[0,0]]'),('[[0,0],false]'),('[[0,0],[1,null]]'),
   ('[[0,0],["0.001",0]]'),('[[0,0],[0.001,0,5]]'),('[[0,0],[0.001]]'),
   ('[[180,0],[180.001,0]]'),('[[0,-85],[0,-85.001]]'),
   ('[[0,0],[0,0.00001],[0,0.001]]'),('[[0,0],[0,0.0004]]'),('[[0,0],[0,0.45]]'),
   (long_path||'[[0,0.062]]'::jsonb)) bad(input)
 LOOP
  BEGIN
   PERFORM public.save_private_course(auth.uid(),key_id,'Invalid',path);
   RAISE EXCEPTION 'Invalid path accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 FOREACH title IN ARRAY ARRAY[NULL,'','   ',E'line\nbreak',repeat('x',65)] LOOP
  BEGIN
   PERFORM public.save_private_course(auth.uid(),key_id,title,'[[0,0],[0.001,0]]');
   RAISE EXCEPTION 'Invalid title accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 BEGIN
  PERFORM public.save_private_course(auth.uid(),key_id,'Self',long_path,key_id);
  RAISE EXCEPTION 'Circular parent accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.save_private_course(auth.uid(),'00000000-0000-0000-0000-000000000000','Invalid ID',long_path);
  RAISE EXCEPTION 'Non-v4 ID accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.save_private_course(auth.uid(),key_id,repeat('y',64),long_path);
 IF NOT EXISTS(SELECT 1 FROM public.private_courses WHERE id=key_id AND jsonb_array_length(points)=2048)
 THEN RAISE EXCEPTION 'Valid path truncated'; END IF;
END
$invalid$;

SET LOCAL test.actor='00000000-0000-4000-8000-000000000072';
SET LOCAL test.session='10000000-0000-4000-8000-000000000072';
DO $other$
DECLARE first_owner uuid:='00000000-0000-4000-8000-000000000071';
 root uuid:='20000000-0000-4000-8000-000000000071';
 child uuid:='20000000-0000-4000-8000-000000000072';
 path jsonb:='[[0,0],[0,0.001]]';
BEGIN
 IF EXISTS(SELECT 1 FROM public.private_courses) OR public.delete_private_course(auth.uid(),root) IS NOT FALSE
 THEN RAISE EXCEPTION 'Foreign version exposed'; END IF;
 BEGIN
  PERFORM public.save_private_course(first_owner,root,'Other',path);
  RAISE EXCEPTION 'Stale owner accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.delete_private_course(first_owner,root);
  RAISE EXCEPTION 'Deletion allowed across accounts';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.save_private_course(auth.uid(),root,'Other',path,child);
  RAISE EXCEPTION 'Foreign parent accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- A key belonging to another account must not disclose a conflict.
 PERFORM public.save_private_course(auth.uid(),root,'Other',path);
 IF (SELECT count(*) FROM public.private_courses)<>1 THEN RAISE EXCEPTION 'Owner isolation failed'; END IF;
END
$other$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
-- Still using the second account's session.
DO $stale$
BEGIN
 IF EXISTS(SELECT 1 FROM public.private_courses) THEN RAISE EXCEPTION 'Session mismatch disclosed paths'; END IF;
 BEGIN
  PERFORM public.save_private_course(auth.uid(),gen_random_uuid(),'Test','[[0,0],[0.001,0]]');
  RAISE EXCEPTION 'Session mismatch saved path';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.delete_private_course(auth.uid(),'20000000-0000-4000-8000-000000000071');
  RAISE EXCEPTION 'Session mismatch removed path';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$stale$;
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $remove$
DECLARE root uuid:='20000000-0000-4000-8000-000000000071';
 child uuid:='20000000-0000-4000-8000-000000000072';
BEGIN
 IF public.delete_private_course(auth.uid(),root) IS NOT TRUE THEN RAISE EXCEPTION 'Delete failed'; END IF;
 IF public.delete_private_course(auth.uid(),root) IS NOT FALSE THEN RAISE EXCEPTION 'Delete replay changed data'; END IF;
 IF EXISTS(SELECT 1 FROM public.private_courses WHERE id=root)
 OR (SELECT count(*) FROM public.private_courses)<>2 THEN RAISE EXCEPTION 'Wrong version deleted'; END IF;
 PERFORM public.save_private_course(auth.uid(),child,'Loop','[[0,0],[0.001,0],[0,0]]',root);
 BEGIN
  PERFORM public.save_private_course(auth.uid(),gen_random_uuid(),'New','[[0,0],[0.001,0]]',root);
  RAISE EXCEPTION 'Deleted parent accepted for new version';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.save_private_course(auth.uid(),root,'A','[[0,0],[0.001,0]]');
  RAISE EXCEPTION 'Deleted course resurrected by late retry';
 EXCEPTION WHEN unique_violation THEN NULL; END;
END
$remove$;
RESET ROLE;
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000000071';
DO $erasure$
BEGIN
 IF (SELECT count(*) FROM runnit_private.course_keys)<>1
 OR (SELECT count(*) FROM public.private_courses)<>1
 OR NOT EXISTS(SELECT 1 FROM public.private_courses WHERE user_id='00000000-0000-4000-8000-000000000072'
               AND id='20000000-0000-4000-8000-000000000071' AND name='Other')
 THEN RAISE EXCEPTION 'Account erasure did not preserve the independent account'; END IF;
END
$erasure$;
ROLLBACK;
\echo [private-courses] geometry, versioning, replay, privacy, deletion and account erasure passed
