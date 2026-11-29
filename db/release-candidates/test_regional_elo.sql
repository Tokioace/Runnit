BEGIN;
\ir beta_elo.sql
\ir regional_elo.sql
\ir regional_records.sql
\ir beta_ranking_guard.sql
INSERT INTO public.runner_ranking_regions VALUES
 ('00000000-0000-4000-8000-000000000011','DE','osm:R:1','Alpha city'),
 ('00000000-0000-4000-8000-000000000012','GR','osm:R:2','Beta city');
DO $acl$
BEGIN
 IF has_function_privilege('anon','runnit_private.replay_beta_elo()','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.replay_beta_elo()','EXECUTE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR has_schema_privilege('authenticated','runnit_private','USAGE') THEN
  RAISE EXCEPTION 'private Elo replay exposed';
 END IF;
END
$acl$;
SET ROLE anon;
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
ROLLBACK;
