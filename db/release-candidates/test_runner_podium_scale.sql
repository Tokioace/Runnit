-- Only on the empty disposable PostGIS fixture used by test_runner_podium.sql.
-- Exercise a complete 10,000-place read with the actual eligibility rules.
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
SET LOCAL statement_timeout='90s';
INSERT INTO auth.users(id,email,raw_user_meta_data)
 SELECT md5('scale-'||n)::uuid,'scale-'||n||'@example.invalid',
  jsonb_build_object('display_name','Pilot'||lpad(n::text,5,'0'))
 FROM generate_series(1,10002) AS n;
-- Two valid results without consent must be absent from every page.
UPDATE public.users SET leaderboard_opt_in=(id NOT IN (md5('scale-10001')::uuid,md5('scale-10002')::uuid));
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT md5('pair-'||n)::uuid,md5('scale-'||(2*n-1))::uuid,md5('scale-'||(2*n))::uuid,
 ST_GeogFromText('SRID=4326;POINT(0 0)'),1,60,'completed',now()-interval '24 minutes',
 now()+interval '36 minutes',now()-interval '23 minutes',now()-interval '22 minutes',true,true
 FROM generate_series(1,5001) AS n;
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,distance_m,created_at)
 SELECT md5('pair-'||((n+1)/2))::uuid,md5('scale-'||n)::uuid,
 6000+n,60,now()-interval '21 minutes' FROM generate_series(1,10002) AS n;
ANALYZE public.users;
ANALYZE public.duels;
ANALYZE public.duel_results;
SET LOCAL test.actor='';
SET LOCAL ROLE anon;
DO $walk$
DECLARE start_at integer:=0; response jsonb; revision text; page_size integer; calls integer:=0;
 started timestamptz:=clock_timestamp();
BEGIN
 WHILE start_at<10000 LOOP
  page_size:=CASE WHEN start_at=0 THEN 100 ELSE 1000 END;
  response:=public.list_runnit_sprint_page(60,'global',NULL,NULL,start_at,page_size);
  revision:=coalesce(revision,response->>'revision');
  IF response->>'total' IS DISTINCT FROM '10000' OR response->>'max_page_size' IS DISTINCT FROM '1000'
   OR revision IS NULL OR response->>'revision' IS DISTINCT FROM revision
   OR jsonb_array_length(response->'rows') IS DISTINCT FROM least(page_size,10000-start_at)
   OR EXISTS(SELECT FROM jsonb_array_elements(response->'rows') WITH ORDINALITY AS r(item,n)
     WHERE (item->>'rank_position')::int IS DISTINCT FROM start_at+n
     OR (item->>'user_id')::uuid IS DISTINCT FROM md5('scale-'||(start_at+n))::uuid
     OR (item->>'metric_value')::int IS DISTINCT FROM 6000+start_at+n
     OR item->'look' IS DISTINCT FROM 'null'::jsonb)
  THEN RAISE EXCEPTION 'Invalid public ranking at offset %, total %',start_at,response->>'total'; END IF;
  calls:=calls+1;
  start_at:=start_at+jsonb_array_length(response->'rows');
 END LOOP;
 IF calls<>11 THEN RAISE EXCEPTION 'Unexpected number of requests'; END IF;
 RAISE NOTICE '10,000 ranks verified in % sequential calls taking %',calls,clock_timestamp()-started;
END
$walk$;
RESET ROLE;
ROLLBACK;
DO $verified$
BEGIN
 IF EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.duel_results)
 OR to_regclass('runnit_private.podium_looks') IS NOT NULL
 THEN RAISE EXCEPTION 'Scale fixture did not roll back'; END IF;
END
$verified$;
