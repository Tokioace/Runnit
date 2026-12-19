BEGIN;
\ir beta_ranking_guard.sql
\ir beta_elo.sql
\ir regional_elo.sql
\ir regional_records.sql
INSERT INTO public.runner_ranking_regions VALUES
 ('00000000-0000-4000-8000-000000000011','DE','osm:R:1','Alpha city'),
 ('00000000-0000-4000-8000-000000000012','GR','osm:R:2','Beta city');
DO $boundary$
DECLARE s timestamptz := '2026-01-01 00:00:00+00';
BEGIN
 IF runnit_private.beta_time_plausible(50,3334,s,s+interval '2 seconds') IS DISTINCT FROM true
 OR runnit_private.beta_time_plausible(50,3333,s,s+interval '2 seconds') IS DISTINCT FROM false
 OR runnit_private.beta_time_plausible(50,4000,s,s+interval '2 seconds') IS DISTINCT FROM true
 OR runnit_private.beta_time_plausible(50,4001,s,s+interval '2 seconds') IS DISTINCT FROM false
 OR runnit_private.beta_time_plausible(50,3334,s,s-interval '1 second') IS DISTINCT FROM false
 OR has_function_privilege('anon','runnit_private.beta_time_plausible(integer,integer,timestamptz,timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.beta_time_plausible(integer,integer,timestamptz,timestamptz)','EXECUTE')
 THEN RAISE EXCEPTION 'beta time boundary or ACL changed'; END IF;
END
$boundary$;
DO $acl$
BEGIN
 IF has_function_privilege('anon','runnit_private.beta_record_scores(integer)','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.beta_record_scores(integer)','EXECUTE')
 OR has_function_privilege('anon','runnit_private.replay_beta_elo()','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.replay_beta_elo()','EXECUTE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR has_schema_privilege('authenticated','runnit_private','USAGE') THEN
  RAISE EXCEPTION 'private Elo replay exposed';
 END IF;
END
$acl$;
DO $scope_acl$
BEGIN
 IF has_function_privilege('anon','runnit_private.validate_ranking_scope(text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.validate_ranking_scope(text,text,text)','EXECUTE') THEN
  RAISE EXCEPTION 'private scope helper exposed'; END IF;
END
$scope_acl$;
SET ROLE anon;
DO $scope_parity$
DECLARE v record;
BEGIN
 FOR v IN SELECT * FROM (VALUES
  (NULL::text,NULL::text,NULL::text),('unknown',NULL,NULL),('global','DE',NULL),('global',NULL,'osm:R:1'),
  ('country',NULL,NULL),('country','de',NULL),('country','DE','osm:R:1'),
  ('city','DE',NULL),('city','DE','fixture:1'),('city',NULL,'osm:R:1'),('city','DE','osm:R:1234567890123456789')
 ) AS cases(scope,country,city) LOOP
  BEGIN PERFORM public.list_beta_runnit_regional_elo(10,v.scope,v.country,v.city); RAISE EXCEPTION 'invalid Elo scope accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM public.list_beta_runnit_regional_records('wins',50,10,v.scope,v.country,v.city); RAISE EXCEPTION 'invalid record scope accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
END
$scope_parity$;
DO $parity$
BEGIN
 IF EXISTS (
 (SELECT * FROM public.list_beta_runnit_elo(100) EXCEPT SELECT * FROM public.list_beta_runnit_regional_elo(100,'global'))
 UNION ALL
 (SELECT * FROM public.list_beta_runnit_regional_elo(100,'global') EXCEPT SELECT * FROM public.list_beta_runnit_elo(100))
 ) THEN RAISE EXCEPTION 'global Elo mismatch'; END IF;
 BEGIN PERFORM public.list_beta_runnit_regional_elo(10,'city','DE',NULL); RAISE EXCEPTION 'invalid region accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.list_beta_runnit_elo(0); RAISE EXCEPTION 'invalid limit accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END
$parity$;
DO $records$
DECLARE metric text;
BEGIN
 FOREACH metric IN ARRAY ARRAY['times','speed','acceleration','wins','streak','duels'] LOOP
  IF EXISTS (
    (SELECT * FROM public.list_beta_runnit_records(metric,50,100)
     EXCEPT SELECT * FROM public.list_beta_runnit_regional_records(metric,50,100,'global'))
    UNION ALL
    (SELECT * FROM public.list_beta_runnit_regional_records(metric,50,100,'global')
     EXCEPT SELECT * FROM public.list_beta_runnit_records(metric,50,100))
  ) THEN RAISE EXCEPTION 'global record mismatch: %',metric; END IF;
 END LOOP;
 IF (SELECT count(*) FROM public.list_beta_runnit_regional_records('wins',50,10,'city','GR','osm:R:2'))<>1 THEN RAISE EXCEPTION 'missing regional record'; END IF;
 IF (SELECT rank_position FROM public.list_beta_runnit_regional_records('wins',50,10,'country','GR')) IS DISTINCT FROM 1::bigint THEN RAISE EXCEPTION 'wrong regional record rank'; END IF;
 IF EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_records('wins',50,10,'city','DE','osm:R:2')) THEN RAISE EXCEPTION 'wrong country record'; END IF;
END
$records$;
DO $t$ BEGIN
 IF (SELECT count(*) FROM public.list_beta_runnit_regional_elo(10,'global'))<>2 THEN RAISE EXCEPTION 'global missing'; END IF;
 IF (SELECT rating FROM public.list_beta_runnit_regional_elo(10,'city','GR','osm:R:2')) IS DISTINCT FROM 984 THEN RAISE EXCEPTION 'regional rating changed'; END IF;
 IF (SELECT rank_position FROM public.list_beta_runnit_regional_elo(10,'country','GR')) IS DISTINCT FROM 1::bigint THEN RAISE EXCEPTION 'regional rank wrong'; END IF;
 IF EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(10,'city','DE','osm:R:2')) THEN RAISE EXCEPTION 'wrong country match'; END IF;
 BEGIN PERFORM 1 FROM public.runner_ranking_regions; RAISE EXCEPTION 'guest membership read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
DO $t$ BEGIN
 IF (SELECT count(*) FROM public.runner_ranking_regions)<>1 THEN RAISE EXCEPTION 'foreign membership read'; END IF;
 UPDATE public.runner_ranking_regions SET country_code='US' WHERE user_id='00000000-0000-4000-8000-000000000012';
 IF FOUND THEN RAISE EXCEPTION 'foreign membership update'; END IF;
 DELETE FROM public.runner_ranking_regions WHERE user_id=auth.uid();
 IF EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(10,'country','DE')) THEN RAISE EXCEPTION 'withdrawal ignored'; END IF;
END $t$;
RESET ROLE;
-- Extend the isolated fixture with deterministic historical races.
-- Administrative fixture inserts bypass lifecycle triggers, never production.
SET LOCAL session_replication_role = replica;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,target_distance_m,start_at,status)
SELECT id::uuid,'00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012',50,
 statement_timestamp()+offset_seconds*interval '1 second','completed'
FROM (VALUES ('90000000-0000-4000-8000-000000000001',10),('90000000-0000-4000-8000-000000000002',30),('90000000-0000-4000-8000-000000000003',50)) v(id,offset_seconds);
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
SELECT d.id,u.id,CASE WHEN d.id='90000000-0000-4000-8000-000000000003' THEN 1
 WHEN d.id='90000000-0000-4000-8000-000000000001' AND u.id=d.host_user_id THEN 7000 ELSE 6000 END,
 d.start_at+interval '8 seconds'
FROM public.duels d CROSS JOIN public.users u
WHERE d.id IN ('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000003')
AND u.id IN (d.host_user_id,d.challenger_user_id);
SET LOCAL session_replication_role = origin;
SET ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000012',true);
DO $multi$
BEGIN
 IF EXISTS (
 (SELECT * FROM public.list_beta_runnit_elo(1) EXCEPT SELECT * FROM public.list_beta_runnit_regional_elo(1,'global'))
 UNION ALL
 (SELECT * FROM public.list_beta_runnit_regional_elo(1,'global') EXCEPT SELECT * FROM public.list_beta_runnit_elo(1))
 ) THEN RAISE EXCEPTION 'multi-race own-rank mismatch'; END IF;
 IF (SELECT rating FROM public.list_beta_runnit_elo(100) WHERE user_id=auth.uid()) IS DISTINCT FROM 1001
 OR (SELECT upset_wins FROM public.list_beta_runnit_elo(100) WHERE user_id=auth.uid()) IS DISTINCT FROM 1
 OR EXISTS(SELECT 1 FROM public.list_beta_runnit_elo(100) WHERE races_count<>3) THEN
 RAISE EXCEPTION 'unexpected upset, tie or invalid-race eligibility'; END IF;
END
$multi$;
RESET ROLE;
UPDATE public.users SET leaderboard_opt_in=false WHERE id='00000000-0000-4000-8000-000000000012';
SET ROLE authenticated;
DO $private$
BEGIN
 IF EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(100,'global') WHERE user_id=auth.uid())
 OR EXISTS(SELECT 1 FROM public.list_beta_runnit_elo(100) WHERE user_id=auth.uid()) THEN
 RAISE EXCEPTION 'opted-out Elo exposed'; END IF;
END
$private$;
RESET ROLE;
-- Opt-out must hide identity across every public ranking, including own-rank exceptions.
DO $privacy_matrix$
DECLARE actor_role text; metric text; distance integer;
 hidden uuid := '00000000-0000-4000-8000-000000000012';
 visible uuid := '00000000-0000-4000-8000-000000000011';
BEGIN
 FOREACH actor_role IN ARRAY ARRAY['anon','authenticated'] LOOP
  EXECUTE format('SET LOCAL ROLE %I',actor_role);
  BEGIN
   PERFORM 1 FROM public.list_beta_runnit_regional_records('times',75,1,'global');
   RAISE EXCEPTION 'retired distance accepted by list_beta_runnit_regional_records as %',actor_role;
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
   PERFORM 1 FROM public.list_beta_runnit_records('times',75,100);
   RAISE EXCEPTION 'retired distance accepted by list_beta_runnit_records as %',actor_role;
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
   PERFORM 1 FROM public.list_beta_duel_leaderboard(75,100);
   RAISE EXCEPTION 'retired distance accepted by list_beta_duel_leaderboard as %',actor_role;
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  FOREACH distance IN ARRAY ARRAY[50,60,100] LOOP
   IF EXISTS(SELECT 1 FROM public.list_beta_duel_leaderboard(distance,100) WHERE user_id=hidden) THEN
    RAISE EXCEPTION 'opted-out distance leaderboard exposed';
   END IF;
   FOREACH metric IN ARRAY ARRAY['times','speed','acceleration','wins','streak','duels'] LOOP
    IF EXISTS(SELECT 1 FROM public.list_beta_runnit_records(metric,distance,100) WHERE user_id=hidden)
    OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_records(metric,distance,1,'global') WHERE user_id=hidden)
    OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_records(metric,distance,1,'country','GR') WHERE user_id=hidden)
    OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_records(metric,distance,1,'city','GR','osm:R:2') WHERE user_id=hidden) THEN
     RAISE EXCEPTION 'opted-out record exposed: %',metric;
    END IF;
   END LOOP;
  END LOOP;
  IF EXISTS(SELECT 1 FROM public.list_beta_duel_leaderboard(NULL,100) WHERE user_id=hidden)
  OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(1,'country','GR') WHERE user_id=hidden)
  OR EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(1,'city','GR','osm:R:2') WHERE user_id=hidden)
  OR NOT EXISTS(SELECT 1 FROM public.list_beta_runnit_elo(100) WHERE user_id=visible AND races_count=3)
  OR NOT EXISTS(SELECT 1 FROM public.list_beta_runnit_records('duels',50,100) WHERE user_id=visible AND races_count=3) THEN
   RAISE EXCEPTION 'opt-out visibility or opponent history changed';
  END IF;
  RESET ROLE;
 END LOOP;
END
$privacy_matrix$;
UPDATE public.users SET leaderboard_opt_in=true WHERE id='00000000-0000-4000-8000-000000000012';
SET ROLE anon;
DO $restored$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_elo(10,'city','GR','osm:R:2') WHERE rating=1001 AND races_count=3)
 OR NOT EXISTS(SELECT 1 FROM public.list_beta_runnit_regional_records('duels',50,10,'city','GR','osm:R:2') WHERE races_count=3) THEN
  RAISE EXCEPTION 'opt-in restoration changed history';
 END IF;
END
$restored$;
RESET ROLE;
DO $rank_contract$
DECLARE actor_role text; cap integer; q text; bad boolean;
 suffix constant text := ') SELECT count(*) FILTER (WHERE rank_position<=$1) <> coalesce(max(rank_position) FILTER (WHERE rank_position<=$1),0) OR count(*)<>count(DISTINCT rank_position) OR count(*)<>count(DISTINCT user_id) OR count(*) FILTER (WHERE rank_position>$1)>1 OR coalesce(bool_or(rank_position>$1 AND user_id IS DISTINCT FROM auth.uid()),false) OR (count(*) FILTER (WHERE rank_position>$1)>0 AND count(*) FILTER (WHERE rank_position<=$1)<>$1) FROM rows';
BEGIN
 FOREACH actor_role IN ARRAY ARRAY['anon','authenticated'] LOOP
  EXECUTE format('SET LOCAL ROLE %I',actor_role);
  FOREACH cap IN ARRAY ARRAY[1,2,100] LOOP
   FOR q IN
    SELECT unnest(ARRAY[
     format('SELECT rank_position,user_id FROM public.list_beta_runnit_elo(%s)',cap),
     format('SELECT rank_position,user_id FROM public.list_beta_runnit_regional_elo(%s,''global'')',cap),
     format('SELECT rank_position,user_id FROM public.list_beta_runnit_regional_elo(%s,''country'',''GR'')',cap),
     format('SELECT rank_position,user_id FROM public.list_beta_duel_leaderboard(NULL,%s)',cap)])
    UNION ALL
    SELECT format('SELECT rank_position,user_id FROM public.list_beta_duel_leaderboard(%s,%s)',d,cap) FROM unnest(ARRAY[50,60,100]) d
    UNION ALL
    SELECT format('SELECT rank_position,user_id FROM public.list_beta_runnit_records(%L,%s,%s)',m,d,cap)
     FROM unnest(ARRAY['times','speed','acceleration','wins','streak','duels']) m CROSS JOIN unnest(ARRAY[50,60,100]) d
    UNION ALL
    SELECT format('SELECT rank_position,user_id FROM public.list_beta_runnit_regional_records(%L,%s,%s,%s)',m,d,cap,s)
     FROM unnest(ARRAY['times','speed','acceleration','wins','streak','duels']) m CROSS JOIN unnest(ARRAY[50,60,100]) d
     CROSS JOIN unnest(ARRAY['''global''','''city'',''GR'',''osm:R:2''']) s
   LOOP
    EXECUTE 'WITH rows AS ('||q||suffix INTO bad USING cap;
    IF bad THEN RAISE EXCEPTION 'invalid ranking top segment: %',q; END IF;
   END LOOP;
  END LOOP;
  RESET ROLE;
 END LOOP;
END
$rank_contract$;
ROLLBACK;
