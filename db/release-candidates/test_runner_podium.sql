-- Disposable full-schema fixture only, after test_route_slot_race.sh.
-- Both the optional candidate and all synthetic accounts roll back.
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
\ir runner_podium.sql

DO $acl$
DECLARE role_name text;
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='runnit_private.podium_looks'::regclass)
 OR EXISTS(SELECT FROM pg_policy WHERE polrelid='runnit_private.podium_looks'::regclass)
 THEN RAISE EXCEPTION 'Unexpected podium policy'; END IF;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_table_privilege(role_name,'runnit_private.podium_looks','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  OR has_function_privilege(role_name,'runnit_private.withdraw_podium_look()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.valid_podium_look(jsonb)','EXECUTE')
  OR has_function_privilege(role_name,'public.runnit_podium_look(uuid,text,jsonb)','EXECUTE')<>(role_name='authenticated')
  OR has_function_privilege(role_name,'public.list_runnit_sprint_page(integer,text,text,text,integer)','EXECUTE')<>(role_name<>'service_role')
  THEN RAISE EXCEPTION 'Unexpected podium grants for %',role_name; END IF;
 END LOOP;
END
$acl$;

-- 282 finishers, one of whom has opted out. #283 has no race.
INSERT INTO auth.users(id,email,raw_user_meta_data)
 SELECT md5('podium-'||n)::uuid,'podium-'||n||'@example.invalid',
        jsonb_build_object('display_name','Pilot'||lpad(n::text,3,'0'))
 FROM generate_series(1,283) AS n;
INSERT INTO auth.sessions(id,user_id,not_after)
 SELECT md5('podium-session-'||n)::uuid,md5('podium-'||n)::uuid,NULL
 FROM unnest(ARRAY[1,280,282,283]) AS n;
UPDATE public.users SET leaderboard_opt_in=(id<>md5('podium-282')::uuid);
INSERT INTO public.runner_ranking_regions(user_id,country_code,city_id,city_name)
 SELECT md5('podium-'||n)::uuid,'DE',CASE WHEN n<4 THEN 'osm:R:1' ELSE 'osm:R:2' END,'Fixture'
 FROM unnest(ARRAY[1,2,3,280,282]) AS n;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT md5('podium-pair-'||n)::uuid,md5('podium-'||(2*n-1))::uuid,md5('podium-'||(2*n))::uuid,
 ST_GeogFromText('SRID=4326;POINT(0 0)'),1,60,'completed',now()-interval '24 minutes',
 now()+interval '36 minutes',now()-interval '23 minutes',now()-interval '22 minutes',true,true
 FROM generate_series(1,141) AS n;
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,distance_m,created_at)
 SELECT md5('podium-pair-'||((n+1)/2))::uuid,md5('podium-'||n)::uuid,
 6000+CASE WHEN n=100 THEN 99 ELSE n END,60,now()-interval '21 minutes'
 FROM generate_series(1,282) AS n;

SET LOCAL test.actor='';
SET LOCAL ROLE anon;
DO $pages$
DECLARE a jsonb; b jsonb; c jsonb; expected jsonb; bad integer;
BEGIN
 a:=public.list_runnit_sprint_page(60,'global',NULL,NULL,0);
 b:=public.list_runnit_sprint_page(60,'global',NULL,NULL,100);
 c:=public.list_runnit_sprint_page(60,'global',NULL,NULL,200);
 SELECT jsonb_agg(to_jsonb(r)||'{"look":null}'::jsonb ORDER BY r.rank_position) INTO expected
 FROM public.list_beta_runnit_regional_records('times',60,100,'global') r;
 IF a->'rows' IS DISTINCT FROM expected OR a->>'total' IS DISTINCT FROM '281'
 OR a->>'revision' IS NULL OR a->>'revision' !~ '^[0-9a-f]{32}$' OR a->'revision' IS DISTINCT FROM b->'revision'
 OR a->'revision' IS DISTINCT FROM c->'revision' OR jsonb_array_length(b->'rows')<>100
 OR b#>>'{rows,0,rank_position}' IS DISTINCT FROM '101' OR jsonb_array_length(c->'rows')<>81
 OR c#>>'{rows,79,user_id}' IS DISTINCT FROM md5('podium-280')::uuid::text
 OR public.list_runnit_sprint_page(60,'global',NULL,NULL,300)->'rows' IS DISTINCT FROM '[]'::jsonb
 OR public.list_runnit_sprint_page(50,'global',NULL,NULL,0)->'rows' IS DISTINCT FROM '[]'::jsonb
 OR public.list_runnit_sprint_page(100,'global',NULL,NULL,0)->'rows' IS DISTINCT FROM '[]'::jsonb
 OR public.list_runnit_sprint_page(60,'country','DE',NULL,0)->>'total' IS DISTINCT FROM '4'
 THEN RAISE EXCEPTION 'Public page or eligibility mismatch'; END IF;
 FOREACH bad IN ARRAY ARRAY[-100,1,NULL] LOOP
  BEGIN PERFORM public.list_runnit_sprint_page(60,'global',NULL,NULL,bad);
   RAISE EXCEPTION 'Invalid offset accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 BEGIN PERFORM public.list_runnit_sprint_page(75,'global',NULL,NULL,0);
  RAISE EXCEPTION 'Retired distance accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.list_runnit_sprint_page(60,'city','DE',NULL,0);
  RAISE EXCEPTION 'Missing city accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('test.podium_revision',a->>'revision',true);
END
$pages$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $owner$
DECLARE actor uuid; outfit jsonb:='[1,8,5,9,5,2,8,7,6,7,5,5]'; empty_look jsonb:='{"look":null}';
 page jsonb; malformed jsonb; n integer;
BEGIN
 FOREACH n IN ARRAY ARRAY[280,1,282,283] LOOP
  actor:=md5('podium-'||n)::uuid;
  PERFORM set_config('test.actor',actor::text,true);
  PERFORM set_config('test.session',md5('podium-session-'||n)::uuid::text,true);
  IF public.runnit_podium_look(actor,'read',NULL) IS DISTINCT FROM empty_look
  THEN RAISE EXCEPTION 'Implicit sharing'; END IF;
  BEGIN PERFORM public.runnit_podium_look(md5('podium-2')::uuid,'read',NULL);
   RAISE EXCEPTION 'Cross-account read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.runnit_podium_look(md5('podium-2')::uuid,'share',outfit);
   RAISE EXCEPTION 'Cross-account write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF n=282 THEN
   BEGIN PERFORM public.runnit_podium_look(actor,'share',outfit);
    RAISE EXCEPTION 'Opt-out ignored'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
   CONTINUE;
  END IF;
  FOREACH malformed IN ARRAY ARRAY['{}','[]','null','[1,9,5,9,5,2,8,7,6,7,5,5]',
     '[1,8,5,"9",5,2,8,7,6,7,5,5]','[1,8,5,9,5,2,8,7,6,7,5,5,0]']::jsonb[] LOOP
   BEGIN PERFORM public.runnit_podium_look(actor,'share',malformed);
    RAISE EXCEPTION 'Invalid look accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  END LOOP;
  IF public.runnit_podium_look(actor,'share',outfit) IS DISTINCT FROM jsonb_build_object('look',outfit)
  THEN RAISE EXCEPTION 'Share failed'; END IF;
  IF public.runnit_podium_look(actor,'read',NULL)->'look' IS DISTINCT FROM outfit
  THEN RAISE EXCEPTION 'Owner read failed'; END IF;
  page:=public.list_runnit_sprint_page(60,'global',NULL,NULL,0);
  IF n=280 THEN
   IF page->>'revision' IS DISTINCT FROM current_setting('test.podium_revision')
   OR jsonb_array_length(page->'rows')<>100
   OR public.list_runnit_sprint_page(60,'global',NULL,NULL,200)#>'{rows,79,look}' IS DISTINCT FROM 'null'::jsonb
   OR public.list_runnit_sprint_page(60,'city','DE','osm:R:2',0)#>'{rows,0,look}' IS DISTINCT FROM outfit
   THEN RAISE EXCEPTION 'Off-podium consent leak or regional rank error'; END IF;
  ELSIF n=1 THEN
   IF page->>'revision'=current_setting('test.podium_revision') OR page#>'{rows,0,look}' IS DISTINCT FROM outfit
   THEN RAISE EXCEPTION 'Shared leader missing'; END IF;
   IF public.runnit_podium_look(actor,'remove',NULL) IS DISTINCT FROM empty_look
   THEN RAISE EXCEPTION 'Removal failed'; END IF;
   IF public.list_runnit_sprint_page(60,'global',NULL,NULL,100)->>'revision' IS DISTINCT FROM current_setting('test.podium_revision')
   THEN RAISE EXCEPTION 'Old consent survived removal'; END IF;
   PERFORM public.runnit_podium_look(actor,'share',outfit);
  END IF;
 END LOOP;
 PERFORM set_config('test.session',md5('podium-session-1')::uuid::text,true);
 BEGIN PERFORM public.runnit_podium_look(actor,'read',NULL);
  RAISE EXCEPTION 'Mismatched session accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$owner$;
RESET ROLE;
SET LOCAL test.actor='';
SET LOCAL ROLE anon;
DO $guest$
DECLARE page jsonb:=public.list_runnit_sprint_page(60,'global',NULL,NULL,0);
BEGIN
 IF page#>'{rows,0,look}' IS DISTINCT FROM '[1,8,5,9,5,2,8,7,6,7,5,5]'::jsonb
 OR page#>'{rows,1,look}' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'Unexpected guest podium'; END IF;
END
$guest$;
RESET ROLE;
UPDATE public.users SET leaderboard_opt_in=false WHERE id=md5('podium-1')::uuid;
UPDATE public.users SET leaderboard_opt_in=true WHERE id=md5('podium-1')::uuid;
DELETE FROM auth.users WHERE id=md5('podium-283')::uuid;
DO $cleanup$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.podium_looks WHERE user_id IN (md5('podium-1')::uuid,md5('podium-283')::uuid))
 OR public.list_runnit_sprint_page(60,'global',NULL,NULL,0)#>'{rows,0,look}' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'Revoked or erased consent restored'; END IF;
END
$cleanup$;
ROLLBACK;
DO $rolled_back$
BEGIN
 IF to_regclass('runnit_private.podium_looks') IS NOT NULL
 OR to_regprocedure('public.list_runnit_sprint_page(integer,text,text,text,integer)') IS NOT NULL
 OR to_regprocedure('public.runnit_podium_look(uuid,text,jsonb)') IS NOT NULL
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.duels)
 OR EXISTS(SELECT FROM public.duel_results)
 THEN RAISE EXCEPTION 'Podium fixture rollback incomplete'; END IF;
END
$rolled_back$;
\echo [podium] 283 accounts, 281 places, regions, opt-in, revocation, erasure and rollback passed
