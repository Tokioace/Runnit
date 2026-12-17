-- CI only. Loaded by test_sprint_restore.sh on the isolated restore, never
-- the source, the shared test database, or an operator-supplied target.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $restore$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users)<>2 OR (SELECT count(*) FROM public.duels)<>1
 OR (SELECT count(*) FROM public.duel_results)<>2 OR (SELECT count(*) FROM public.ghost_run_sessions)<>1
 OR NOT EXISTS(SELECT FROM public.ghost_run_sessions WHERE id='20000000-0000-4000-8000-000000000075'
                AND user_id='00000000-0000-4000-8000-000000000071' AND target_distance_m=75 AND elapsed_ms=12340)
 THEN RAISE EXCEPTION 'Missing isolated 951 recovery fixture'; END IF;
 PERFORM set_config('test.upgrade_restored_xid',pg_current_xact_id()::text,true);
END
$restore$;
\ir upgrade_sprint_slots_fixture.sql
\ir route_training_slots.sql
\ir private_courses.sql
\ir rival_contacts.sql
\ir rival_messages.sql
\ir rival_reports.sql
\ir rival_duel_plans.sql
\ir rival_duel_start.sql
\ir rival_inbox.sql
\ir rival_calendar.sql
\ir rival_crews.sql
\ir rival_crew_reporting.sql
\ir rival_crew_messages.sql
\ir shared_courses.sql
\ir duel_replay.sql
DO $guard$
BEGIN
 IF current_setting('test.upgrade_restored_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
 OR current_setting('runnit.sprint_upgrade_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
 THEN RAISE EXCEPTION 'Recovery upgrade lost transaction ownership'; END IF;
END
$guard$;
COMMIT;
