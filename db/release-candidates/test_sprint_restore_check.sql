-- Only the digest of these synthetic, deterministically ordered rows is
-- compared in the caller. Never log the input or retain the dump.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL timezone='UTC';
DO $check$
BEGIN
 IF current_database() NOT IN ('runnit_951_source','runnit_951_restored')
 OR current_user<>'postgres' OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users)<>2 OR (SELECT count(*) FROM public.duels)<>1
 OR (SELECT count(*) FROM public.duel_results)<>2 OR (SELECT count(*) FROM public.ghost_run_sessions)<>1
 OR (SELECT count(*) FROM public.runner_stats_preferences)<>1
 OR to_regprocedure('runnit_session_private.supports_sprint_60()') IS NOT NULL
 OR has_function_privilege('anon','public.get_duel_history_pairs(uuid[])','EXECUTE')
 OR has_any_column_privilege('anon','public.ghost_run_sessions','SELECT')
 OR NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime'
                 AND schemaname='public' AND tablename='duels')
 OR EXISTS (SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime'
             AND tablename IN ('ghost_run_sessions','runner_stats_preferences'))
 THEN RAISE EXCEPTION 'Invalid 951 account fixture, permissions or publication'; END IF;
END
$check$;

SELECT to_jsonb(u) FROM auth.users u ORDER BY id;
SELECT to_jsonb(s) FROM auth.sessions s ORDER BY id;
SELECT to_jsonb(p) FROM public.users p ORDER BY id;
SELECT to_jsonb(d) FROM public.duels d ORDER BY id;
SELECT to_jsonb(r) FROM public.duel_results r ORDER BY id;
SELECT to_jsonb(g) FROM public.ghost_run_sessions g ORDER BY id;
SELECT to_jsonb(p) FROM public.runner_stats_preferences p ORDER BY user_id;
SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies
 WHERE schemaname='public' ORDER BY tablename,policyname;
SELECT table_name,grantee,privilege_type,is_grantable FROM information_schema.table_privileges
 WHERE table_schema='public' AND grantee IN ('anon','authenticated','service_role','PUBLIC')
 ORDER BY 1,2,3,4;

SELECT table_name,column_name,grantee,privilege_type,is_grantable
 FROM information_schema.column_privileges
 WHERE table_schema='public' AND grantee IN ('anon','authenticated','service_role','PUBLIC')
 ORDER BY 1,2,3,4,5;
SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class
 WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p')
 ORDER BY relname;

SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $owner$
BEGIN
 IF NOT EXISTS (SELECT FROM public.ghost_run_sessions WHERE user_id=auth.uid()
    AND target_distance_m=75 AND elapsed_ms=12340 AND steps_count=36)
 OR NOT EXISTS (SELECT FROM public.runner_stats_preferences
    WHERE user_id=auth.uid() AND weekly_distance_goal_m=3000)
 THEN RAISE EXCEPTION 'Owner lost archived training or weekly goal'; END IF;
END
$owner$;

SET LOCAL test.actor='00000000-0000-4000-8000-000000000072';
SET LOCAL test.session='10000000-0000-4000-8000-000000000072';
DO $peer$
DECLARE pair jsonb;
BEGIN
 SELECT results INTO STRICT pair FROM public.get_duel_history_pairs(
   ARRAY['30000000-0000-4000-8000-000000000075'::uuid]);
 IF jsonb_array_length(pair) IS DISTINCT FROM 2 OR NOT pair @>
    '[{"user_id":"00000000-0000-4000-8000-000000000071","time_ms":12581},
      {"user_id":"00000000-0000-4000-8000-000000000072","time_ms":12582}]'::jsonb
 OR EXISTS (SELECT FROM public.ghost_run_sessions)
 OR EXISTS (SELECT FROM public.runner_stats_preferences)
 THEN RAISE EXCEPTION 'Peer lost the paired finish or could read private training data'; END IF;
END
$peer$;
-- Replay the original account with the peer's session. A complete dump
-- must preserve the restrictive session checks, even on historical reads.
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
DO $mismatch$
BEGIN
 IF EXISTS (SELECT FROM public.ghost_run_sessions)
 OR EXISTS (SELECT FROM public.runner_stats_preferences)
 THEN RAISE EXCEPTION 'A mismatched login retained access after restore'; END IF;
 BEGIN
  PERFORM public.get_duel_history_pairs(ARRAY['30000000-0000-4000-8000-000000000075'::uuid]);
  RAISE EXCEPTION 'A mismatched login retrieved a historical pair';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END
$mismatch$;
ROLLBACK;
