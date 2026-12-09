-- CI-only cleanup after the committed fixture has been reverified.
-- Remove exactly the synthetic account through the reviewed Auth FK cascade.
DO $partial_cleanup$
DECLARE removed integer;
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regclass('pg_temp.partial_rows_before') IS NULL
 OR (SELECT evidence FROM partial_beta_rows)
    IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 OR (SELECT count(*) FROM auth.users)<>1
 OR NOT EXISTS(SELECT 1 FROM auth.users
  WHERE id='90000000-0000-4000-8000-000000000081' AND email='partial-beta@example.invalid')
 OR EXISTS(SELECT 1 FROM public.duels) OR EXISTS(SELECT 1 FROM public.duel_results)
 OR EXISTS(SELECT 1 FROM public.ghost_runs)
 THEN RAISE EXCEPTION 'Unexpected committed partial fixture; cleanup refused'; END IF;
 DELETE FROM auth.users WHERE id='90000000-0000-4000-8000-000000000081';
 GET DIAGNOSTICS removed=ROW_COUNT;
 IF removed<>1 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM auth.sessions)
 OR EXISTS(SELECT 1 FROM public.users) OR EXISTS(SELECT 1 FROM public.account_deletion_requests)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 OR EXISTS(SELECT 1 FROM public.runner_ranking_regions)
 OR EXISTS(SELECT 1 FROM public.runner_stats_preferences)
 OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.duels) OR EXISTS(SELECT 1 FROM public.duel_results)
 OR EXISTS(SELECT 1 FROM public.ghost_runs)
 THEN RAISE EXCEPTION 'Committed partial fixture cascade did not restore empty data'; END IF;
END
$partial_cleanup$;
