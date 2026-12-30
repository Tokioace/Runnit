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
  OR has_function_privilege(role_name,'public.list_runnit_sprint_page(integer,text,text,text,integer,integer)','EXECUTE')<>(role_name<>'service_role')
  OR has_function_privilege(role_name,'public.list_runnit_record_page(text,text,text,text,integer,integer)','EXECUTE')<>(role_name<>'service_role')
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
-- Pilot 1 finishes W,W,L,W. Races (4), wins (3) and best streak (2)
-- must be distinct. None of these slower rematches changes a sprint time.
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT md5('podium-rematch-'||n)::uuid,md5('podium-1')::uuid,md5('podium-2')::uuid,
 ST_GeogFromText('SRID=4326;POINT(0 0)'),1,60,'completed',at_time,
 at_time+interval '60 minutes',at_time+interval '1 minute',at_time+interval '2 minutes',true,true
 FROM (SELECT n,now()-interval '24 minutes'+n*interval '4 minutes' AS at_time FROM generate_series(1,3) n) r;
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,distance_m,created_at,max_speed_mps,max_accel_mps2)
 SELECT md5('podium-pair-'||((n+1)/2))::uuid,md5('podium-'||n)::uuid,
 6000+CASE WHEN n=100 THEN 99 ELSE n END,60,now()-interval '21 minutes',
 15-(n-1)/100.0,60-(n-1)/10.0
 FROM generate_series(1,282) AS n;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,distance_m,created_at)
 SELECT d.id,md5('podium-'||player)::uuid,
 CASE WHEN (n=2)=(player=2) THEN 7000 ELSE 7200 END,60,d.start_at+interval '10 seconds'
 FROM generate_series(1,3) n JOIN public.duels d ON d.id=md5('podium-rematch-'||n)::uuid
 CROSS JOIN generate_series(1,2) player;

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
 IF a->>'max_page_size' IS DISTINCT FROM '1000'
 OR public.list_runnit_sprint_page(60,'global',NULL,NULL,100,1000)
    IS DISTINCT FROM jsonb_set(b,'{rows}',(b->'rows')||(c->'rows'))
 THEN RAISE EXCEPTION 'Expanded sprint window did not match the two pages'; END IF;
 FOREACH bad IN ARRAY ARRAY[0,101,1001,NULL] LOOP
  BEGIN PERFORM public.list_runnit_sprint_page(60,'global',NULL,NULL,100,bad);
   RAISE EXCEPTION 'Invalid sprint window accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM public.list_runnit_record_page('speed','global',NULL,NULL,100,bad);
   RAISE EXCEPTION 'Invalid record window accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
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
DO $record_pages$
DECLARE metric text; a jsonb; b jsonb; c jsonb; all_rows jsonb; expected jsonb;
 bad integer; place integer; invalid record;
BEGIN
 FOREACH metric IN ARRAY ARRAY['speed','acceleration','wins','streak','duels'] LOOP
  a:=public.list_runnit_record_page(metric,'global',NULL,NULL,0);
  b:=public.list_runnit_record_page(metric,'global',NULL,NULL,100);
  c:=public.list_runnit_record_page(metric,'global',NULL,NULL,200);
  IF a->>'max_page_size' IS DISTINCT FROM '1000'
   OR public.list_runnit_record_page(metric,'global',NULL,NULL,100,1000)
     IS DISTINCT FROM jsonb_set(b,'{rows}',(b->'rows')||(c->'rows'))
  THEN RAISE EXCEPTION 'Expanded record window mismatch for %',metric; END IF;
  all_rows:=(a->'rows')||(b->'rows')||(c->'rows');
  SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank_position) INTO expected
   FROM public.list_beta_runnit_regional_records(metric,50,100,'global') r;
  IF a->'rows' IS DISTINCT FROM expected OR a->'total' IS DISTINCT FROM '281'::jsonb
   OR a->>'revision' IS NULL OR a->>'revision' !~ '^[0-9a-f]{32}$'
   OR (a-'rows') IS DISTINCT FROM (b-'rows') OR (a-'rows') IS DISTINCT FROM (c-'rows')
   OR jsonb_array_length(b->'rows')<>100 OR jsonb_array_length(c->'rows')<>81
   OR public.list_runnit_record_page(metric,'global',NULL,NULL,300)->'rows' IS DISTINCT FROM '[]'::jsonb
   OR (SELECT count(DISTINCT item->>'user_id') FROM jsonb_array_elements(all_rows) item)<>281
   OR EXISTS(SELECT FROM jsonb_array_elements(all_rows) WITH ORDINALITY AS p(item,pos)
     WHERE (item->>'rank_position')::bigint IS DISTINCT FROM pos OR item ? 'look'
     OR (item->>'user_id')::uuid IN (md5('podium-282')::uuid,md5('podium-283')::uuid))
   OR (a#>>'{rows,0,metric_value}')::numeric IS DISTINCT FROM
     (CASE metric WHEN 'speed' THEN 15 WHEN 'acceleration' THEN 60 WHEN 'wins' THEN 3 WHEN 'streak' THEN 2 ELSE 4 END)
  THEN RAISE EXCEPTION 'Record paging or score mismatch for %',metric; END IF;
  PERFORM set_config('test.records_'||metric,a->>'revision',true);
  -- The existing regional RPC returns the viewer's own row beyond its
  -- first 100. Use that independent oracle on both sides of a page break.
  FOREACH place IN ARRAY ARRAY[100,101,280] LOOP
   PERFORM set_config('test.actor',all_rows->(place-1)->>'user_id',true);
   SELECT to_jsonb(r) INTO expected FROM public.list_beta_runnit_regional_records(metric,50,100,'global') r
    WHERE r.rank_position=place;
   IF expected IS NULL OR all_rows->(place-1) IS DISTINCT FROM expected
   THEN RAISE EXCEPTION 'Record row mismatch for % at %',metric,place; END IF;
  END LOOP;
  PERFORM set_config('test.actor','',true);
  SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank_position) INTO expected
   FROM public.list_beta_runnit_regional_records(metric,50,100,'country','DE',NULL) r;
  IF jsonb_array_length(expected)<>4 OR
   public.list_runnit_record_page(metric,'country','DE',NULL,0)->'rows' IS DISTINCT FROM expected
  THEN RAISE EXCEPTION 'Record country mismatch for %',metric; END IF;
  SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank_position) INTO expected
   FROM public.list_beta_runnit_regional_records(metric,50,100,'city','DE','osm:R:1') r;
  IF jsonb_array_length(expected)<>3 OR
   public.list_runnit_record_page(metric,'city','DE','osm:R:1',0)->'rows' IS DISTINCT FROM expected
  THEN RAISE EXCEPTION 'Record city mismatch for %',metric; END IF;
 END LOOP;
 SELECT jsonb_agg((to_jsonb(r)-'best_time_ms')||jsonb_build_object('metric_value',r.wins_count)
                 ORDER BY r.rank_position) INTO expected
  FROM public.list_beta_duel_leaderboard(NULL,100) r;
 IF public.list_runnit_record_page('wins','global',NULL,NULL,0)->'rows' IS DISTINCT FROM expected
 THEN RAISE EXCEPTION 'Global win standings diverged'; END IF;
 FOREACH bad IN ARRAY ARRAY[-100,1,99,101,NULL] LOOP
  BEGIN PERFORM public.list_runnit_record_page('wins','global',NULL,NULL,bad);
   RAISE EXCEPTION 'Invalid record offset accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 FOR invalid IN SELECT * FROM (VALUES
   ('times','global',NULL,NULL),('elo','global',NULL,NULL),(NULL,'global',NULL,NULL),
   ('duels',NULL,NULL,NULL),('wins','global','DE',NULL),('speed','country','de',NULL),
   ('streak','city','DE',NULL),('acceleration','city','DE','bad')
  ) args(metric_name,scope_name,country,city) LOOP
  BEGIN PERFORM public.list_runnit_record_page(invalid.metric_name,invalid.scope_name,invalid.country,invalid.city,0);
   RAISE EXCEPTION 'Invalid record parameters accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
END
$record_pages$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $owner$
DECLARE actor uuid; outfit jsonb:='[1,8,5,9,5,2,8,7,6,7,5,5]'; empty_look jsonb:='{"look":null}';
 page jsonb; malformed jsonb; n integer; metric text;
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
  IF n IN (280,1) THEN
   FOREACH metric IN ARRAY ARRAY['speed','acceleration','wins','streak','duels'] LOOP
    page:=public.list_runnit_record_page(metric,'global',NULL,NULL,0);
    IF page->>'revision' IS DISTINCT FROM current_setting('test.records_'||metric)
     OR jsonb_array_length(page->'rows')<>100
     OR EXISTS(SELECT FROM jsonb_array_elements(page->'rows') item WHERE item ? 'look')
     OR public.list_runnit_record_page(metric,'city','DE','osm:R:2',0)#>'{rows,0,look}' IS NOT NULL
    THEN RAISE EXCEPTION 'Record page disclosed look or appended own row for %',metric; END IF;
   END LOOP;
  END IF;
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
   IF public.list_runnit_record_page('wins','global',NULL,NULL,0)->>'revision' IS DISTINCT FROM current_setting('test.records_wins')
   THEN RAISE EXCEPTION 'Look removal changed public wins'; END IF;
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
SET LOCAL ROLE anon;
DO $optout$
DECLARE metric text; page jsonb;
BEGIN
 FOREACH metric IN ARRAY ARRAY['speed','acceleration','wins','streak','duels'] LOOP
  page:=public.list_runnit_record_page(metric,'global',NULL,NULL,0);
  IF page->>'total' IS DISTINCT FROM '280' OR page->>'revision'=current_setting('test.records_'||metric)
   OR EXISTS(SELECT FROM jsonb_array_elements(page->'rows') item WHERE item->>'user_id'=md5('podium-1')::uuid::text)
   OR public.list_runnit_record_page(metric,'city','DE','osm:R:1',0)->>'total' IS DISTINCT FROM '2'
  THEN RAISE EXCEPTION 'Ranking withdrawal ignored for %',metric; END IF;
 END LOOP;
END
$optout$;
RESET ROLE;
UPDATE public.users SET leaderboard_opt_in=true WHERE id=md5('podium-1')::uuid;
-- Missing, zero and above-limit peaks are excluded independently. Neither
-- sensor is required for duel counts, wins or streaks (including zero).
UPDATE public.duel_results SET
 max_speed_mps=CASE n WHEN 3 THEN NULL WHEN 4 THEN 0 WHEN 5 THEN 15.01 ELSE max_speed_mps END,
 max_accel_mps2=CASE n WHEN 5 THEN NULL WHEN 6 THEN 0 WHEN 7 THEN 60.01 ELSE max_accel_mps2 END
 FROM generate_series(3,7) n WHERE user_id=md5('podium-'||n)::uuid;
SET LOCAL ROLE anon;
DO $missing$
DECLARE metric text; page jsonb; expected jsonb;
BEGIN
 FOREACH metric IN ARRAY ARRAY['speed','acceleration','wins','streak','duels'] LOOP
  page:=public.list_runnit_record_page(metric,'global',NULL,NULL,0);
  SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank_position) INTO expected
   FROM public.list_beta_runnit_regional_records(metric,50,100,'global') r;
  IF page->'rows' IS DISTINCT FROM expected OR page->>'total' IS DISTINCT FROM
    (CASE WHEN metric IN ('speed','acceleration') THEN '278' ELSE '281' END)
   OR (metric IN ('wins','streak','duels') AND page->>'revision' IS DISTINCT FROM current_setting('test.records_'||metric))
  THEN RAISE EXCEPTION 'Invalid or missing sensors changed % eligibility',metric; END IF;
 END LOOP;
END
$missing$;
RESET ROLE;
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
 OR to_regprocedure('public.list_runnit_sprint_page(integer,text,text,text,integer,integer)') IS NOT NULL
 OR to_regprocedure('public.list_runnit_record_page(text,text,text,text,integer,integer)') IS NOT NULL
 OR to_regprocedure('public.runnit_podium_look(uuid,text,jsonb)') IS NOT NULL
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.duels)
 OR EXISTS(SELECT FROM public.duel_results)
 THEN RAISE EXCEPTION 'Podium fixture rollback incomplete'; END IF;
END
$rolled_back$;
\echo [podium] 283 accounts, 281 places, regions, opt-in, revocation, erasure and rollback passed
