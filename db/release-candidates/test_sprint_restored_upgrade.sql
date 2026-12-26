-- CI only. Loaded by test_sprint_restore.sh on the isolated restore, never
-- the source, the shared test database, or an operator-supplied target.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $restore$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='runnit_sprint_capability')
 OR (SELECT count(*) FROM public.users)<>2 OR (SELECT count(*) FROM public.duels)<>1
 OR (SELECT count(*) FROM public.duel_results)<>2 OR (SELECT count(*) FROM public.ghost_run_sessions)<>1
 OR NOT EXISTS(SELECT FROM public.ghost_run_sessions WHERE id='20000000-0000-4000-8000-000000000075'
                AND user_id='00000000-0000-4000-8000-000000000071' AND target_distance_m=75 AND elapsed_ms=12340)
 THEN RAISE EXCEPTION 'Missing isolated 951 recovery fixture'; END IF;
 PERFORM set_config('test.upgrade_restored_xid',pg_current_xact_id()::text,true);
END
$restore$;
\ir upgrade_sprint_slots.sql
-- Exercise the hosted default grant only inside the guarded restore.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;
\ir history_pair_batch.sql
\ir test_clock_in_transaction.sql
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM service_role;
DO $batch_access$
BEGIN
 IF has_function_privilege('service_role','public.get_duel_history_pairs(uuid[])','EXECUTE')
    OR has_function_privilege('service_role','public.duel_server_clock()','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.get_duel_history_pairs(uuid[])','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected clock or batch access after hosted default grants'; END IF;
END
$batch_access$;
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
-- Only the restored fixture. Exercise hosted grants and a partial rollback
-- while the old public sprint marker still succeeds.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;
\ir street_upload_capability.sql
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM service_role;
SET LOCAL ROLE anon;
DO $available$
BEGIN
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 THEN RAISE EXCEPTION 'No anonymous Street capability'; END IF;
END
$available$;
RESET ROLE;
-- Only this guarded synthetic restore. A partial rollback must revoke
-- approval even when all 16 public functions are still present.
CREATE FUNCTION pg_temp.check_contact_cleanup() RETURNS void LANGUAGE plpgsql AS $check$
BEGIN
 SET LOCAL ROLE anon;
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing private contact cleanup went undetected'; END IF;
 RESET ROLE;
END
$check$;
SAVEPOINT contact_cleanup;
ALTER TABLE runnit_private.rival_contacts DISABLE TRIGGER rival_messages_contact_changed;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
ALTER TABLE runnit_private.rival_contacts DISABLE TRIGGER rival_duel_plans_contact_changed;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
ALTER TABLE runnit_private.rival_duel_plans DISABLE TRIGGER rival_duel_retired;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
ALTER TABLE runnit_private.rival_contacts DISABLE TRIGGER rival_crews_contact_changed;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
ALTER TABLE runnit_private.rival_crew_guests DISABLE TRIGGER rotate_crew_revision;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
CREATE OR REPLACE TRIGGER rival_messages_contact_changed AFTER UPDATE ON runnit_private.rival_contacts
 FOR EACH ROW WHEN (OLD.accepted AND NOT NEW.accepted)
 EXECUTE FUNCTION runnit_private.purge_rival_messages();
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
CREATE OR REPLACE TRIGGER rival_crews_contact_changed AFTER UPDATE ON runnit_private.rival_contacts
 FOR EACH ROW EXECUTE FUNCTION runnit_private.retire_crew_pair();
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
CREATE OR REPLACE FUNCTION runnit_private.purge_rival_duel_plans()
 RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='pg_catalog'
 AS $stale$ BEGIN RETURN NULL; END $stale$;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
GRANT EXECUTE ON FUNCTION runnit_private.rotate_crew_revision() TO authenticated;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
ALTER TABLE runnit_private.rival_duel_arrivals DISABLE ROW LEVEL SECURITY;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
GRANT SELECT (body) ON runnit_private.rival_messages TO authenticated;
SELECT pg_temp.check_contact_cleanup();
ROLLBACK TO SAVEPOINT contact_cleanup;
RELEASE SAVEPOINT contact_cleanup;
SET LOCAL ROLE anon;
DO $cleanup_restored$
BEGIN
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 THEN RAISE EXCEPTION 'Street capability missing after contact cleanup recovery'; END IF;
END
$cleanup_restored$;
RESET ROLE;
\echo [street-contact] rejected 11 cleanup changes and confirmed recovery
SAVEPOINT missing_course;
ALTER FUNCTION public.save_private_course(uuid,uuid,text,jsonb,uuid) RENAME TO missing_private_course;
SET LOCAL ROLE anon;
DO $missing$
BEGIN
 IF public.runnit_sprint_capability() IS DISTINCT FROM 'runnit/sprint-60-v1'
 OR public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing course service was not detected'; END IF;
END
$missing$;
ROLLBACK TO SAVEPOINT missing_course;
RELEASE SAVEPOINT missing_course;
-- Recheck after installation. The 16 Street services alone cannot
-- establish that the authenticated lobby can read the shared clock.
SAVEPOINT clock_access;
ALTER FUNCTION public.duel_server_clock() RENAME TO unavailable_clock;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing duel clock went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT clock_access;
REVOKE EXECUTE ON FUNCTION public.duel_server_clock() FROM authenticated;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Unavailable duel clock went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT clock_access;
RELEASE SAVEPOINT clock_access;
-- Mutate only this isolated copy. The guest should see no marker on any drift.
CREATE FUNCTION pg_temp.check_finish_access() RETURNS void LANGUAGE plpgsql AS $check$
BEGIN
 SET LOCAL ROLE anon;
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Invalid finish service went undetected'; END IF;
 RESET ROLE;
END
$check$;
SAVEPOINT finish_access;
ALTER FUNCTION public.get_duel_results(uuid) RENAME TO unavailable_results;
SELECT pg_temp.check_finish_access();
ROLLBACK TO SAVEPOINT finish_access;
REVOKE EXECUTE ON FUNCTION public.get_duel_results(uuid) FROM authenticated;
SELECT pg_temp.check_finish_access();
ROLLBACK TO SAVEPOINT finish_access;
GRANT EXECUTE ON FUNCTION public.get_duel_results(uuid) TO anon;
SELECT pg_temp.check_finish_access();
ROLLBACK TO SAVEPOINT finish_access;
GRANT EXECUTE ON FUNCTION public.get_duel_results(uuid) TO authenticated WITH GRANT OPTION;
SELECT pg_temp.check_finish_access();
ROLLBACK TO SAVEPOINT finish_access;
ALTER FUNCTION public.get_duel_results(uuid) SECURITY INVOKER;
SELECT pg_temp.check_finish_access();
ROLLBACK TO SAVEPOINT finish_access;
CREATE FUNCTION public.get_duel_results(text) RETURNS text LANGUAGE sql AS 'SELECT NULL::text';
SELECT pg_temp.check_finish_access();
ROLLBACK TO SAVEPOINT finish_access;
-- Keep signature and grants intact while changing only the reviewed body.
DO $change$
DECLARE fn regprocedure := 'public.get_duel_results(uuid)'::regprocedure;
BEGIN
 EXECUTE replace(pg_get_functiondef(fn),'ORDER BY r.created_at ASC','ORDER BY r.created_at DESC');
END
$change$;
SELECT pg_temp.check_finish_access();
ROLLBACK TO SAVEPOINT finish_access;
RELEASE SAVEPOINT finish_access;
DROP FUNCTION pg_temp.check_finish_access();
\echo '[sprint-results] Missing, revoked, guest, delegable, invoker, overloaded and changed result RPCs rejected'
-- Only the isolated restore. Keep every public RPC in place, change
-- one dependency at a time and roll back the role together with the DDL.
SAVEPOINT training_access;
ALTER TABLE runnit_private.route_training_slots RENAME TO missing_slots;
SET LOCAL ROLE anon;
DO $training$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing training table went undetected'; END IF;
END
$training$;
ROLLBACK TO SAVEPOINT training_access;
ALTER TABLE runnit_private.route_training_slots RENAME COLUMN expires_at TO old_expiry;
SET LOCAL ROLE anon;
DO $training$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing expiry went undetected'; END IF;
END
$training$;
ROLLBACK TO SAVEPOINT training_access;
GRANT SELECT (binding) ON runnit_private.route_training_slots TO authenticated;
SET LOCAL ROLE anon;
DO $training$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Unexpected column access went undetected'; END IF;
END
$training$;
ROLLBACK TO SAVEPOINT training_access;
ALTER TABLE runnit_private.route_training_slots DISABLE ROW LEVEL SECURITY;
SET LOCAL ROLE anon;
DO $training$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing training RLS went undetected'; END IF;
END
$training$;
ROLLBACK TO SAVEPOINT training_access;
REVOKE EXECUTE ON FUNCTION runnit_session_private.can_enter_duel() FROM authenticated;
SET LOCAL ROLE anon;
DO $training$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing admission permission went undetected'; END IF;
END
$training$;
ROLLBACK TO SAVEPOINT training_access;
ALTER FUNCTION runnit_private.lock_race_actor() STABLE;
SET LOCAL ROLE anon;
DO $training$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Stale actor lock went undetected'; END IF;
END
$training$;
ROLLBACK TO SAVEPOINT training_access;
ALTER POLICY runnit_active_distance ON public.duels WITH CHECK (target_distance_m IN (50,60,100));
SET LOCAL ROLE anon;
DO $training$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing admission condition went undetected'; END IF;
END
$training$;
ROLLBACK TO SAVEPOINT training_access;
CREATE OR REPLACE FUNCTION runnit_session_private.can_enter_duel()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $stale$ BEGIN RETURN false; END $stale$;
SET LOCAL ROLE anon;
DO $training$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Stale admission implementation went undetected'; END IF;
END
$training$;
ROLLBACK TO SAVEPOINT training_access;
RELEASE SAVEPOINT training_access;
\echo [street-upload] rejected eight training storage, permission and duel admission changes
-- Only in this disposable restore. All 16 public RPCs remain in place.
-- Exercise the same anonymous call that runs before the signed upload.
SAVEPOINT course_access;
ALTER TABLE public.private_courses RENAME TO unavailable_courses;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing private course table went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
ALTER TABLE public.private_courses RENAME COLUMN points TO old_points;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing points column went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
ALTER TABLE public.private_courses DISABLE ROW LEVEL SECURITY;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Disabled course RLS went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
ALTER POLICY read_own_courses ON public.private_courses USING (user_id=(SELECT auth.uid()));
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing course session requirement went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
CREATE POLICY additional_read ON public.private_courses FOR SELECT TO authenticated USING (false);
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Additional course policy went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
REVOKE SELECT ON public.private_courses FROM authenticated;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Missing course read access went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
GRANT SELECT (points) ON public.private_courses TO anon;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Unexpected course column access went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
GRANT pg_write_all_data TO authenticated;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Inherited course write access went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
REVOKE EXECUTE ON FUNCTION runnit_session_private.has_live_session() FROM authenticated;
SET LOCAL ROLE anon;
DO $check$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Unavailable session check went undetected'; END IF;
END
$check$;
ROLLBACK TO SAVEPOINT course_access;
RELEASE SAVEPOINT course_access;
\echo [street-upload] rejected nine private course access changes with all 16 RPCs installed
-- The write RPC omits created_at. Keep every other part of the course
-- contract intact and exercise the upload gate without writing a route.
CREATE FUNCTION pg_temp.check_course_timestamp(fault text) RETURNS void LANGUAGE plpgsql AS $check$
BEGIN
 SET LOCAL ROLE anon;
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Private course timestamp drift went undetected: %',fault; END IF;
 RESET ROLE;
END
$check$;
SAVEPOINT course_timestamp;
ALTER TABLE public.private_courses ALTER COLUMN created_at DROP DEFAULT;
SELECT pg_temp.check_course_timestamp('missing default');
ROLLBACK TO SAVEPOINT course_timestamp;
ALTER TABLE public.private_courses ALTER COLUMN created_at SET DEFAULT now();
SELECT pg_temp.check_course_timestamp('transaction timestamp');
ROLLBACK TO SAVEPOINT course_timestamp;
ALTER TABLE public.private_courses ALTER COLUMN created_at DROP NOT NULL;
SELECT pg_temp.check_course_timestamp('nullable timestamp');
ROLLBACK TO SAVEPOINT course_timestamp;
-- PostgreSQL 17 requires replacing an ordinary column to make it generated.
ALTER TABLE public.private_courses DROP COLUMN created_at;
ALTER TABLE public.private_courses ADD COLUMN created_at timestamptz
 GENERATED ALWAYS AS ('2000-01-01 00:00:00+00'::timestamptz) STORED NOT NULL;
CREATE INDEX private_courses_owner_recent_idx ON public.private_courses(user_id,created_at DESC,id);
SELECT pg_temp.check_course_timestamp('generated timestamp');
ROLLBACK TO SAVEPOINT course_timestamp;
RELEASE SAVEPOINT course_timestamp;
DROP FUNCTION pg_temp.check_course_timestamp(text);
\echo [street-upload] rejected four private course timestamp changes with all 16 RPCs installed
SAVEPOINT unsafe_calendar;
GRANT EXECUTE ON FUNCTION public.rival_calendar(uuid) TO anon;
SET LOCAL ROLE anon;
DO $unsafe$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Invalid calendar grants were not detected'; END IF;
END
$unsafe$;
ROLLBACK TO SAVEPOINT unsafe_calendar;
RELEASE SAVEPOINT unsafe_calendar;
-- Same owner, grants, argument names, defaults and language. Only the
-- body differs. Never call either replacement in the disposable restore.
SAVEPOINT stale_body;
CREATE OR REPLACE FUNCTION public.save_private_course(
 p_user_id uuid, p_id uuid, p_name text, p_points jsonb, p_parent_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $stale$ BEGIN RETURN p_id; END $stale$;
SET LOCAL ROLE anon;
DO $public_drift$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Stale private course implementation went undetected'; END IF;
END
$public_drift$;
ROLLBACK TO SAVEPOINT stale_body;
CREATE OR REPLACE FUNCTION runnit_private.rival_messages(
 p_user_id uuid,p_action text,p_peer_id uuid,p_version uuid,p_client_id uuid,p_text text,p_before bigint
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
AS $stale$ BEGIN RETURN NULL; END $stale$;
SET LOCAL ROLE anon;
DO $delegate_drift$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'Stale implementation behind the messaging gate went undetected'; END IF;
END
$delegate_drift$;
ROLLBACK TO SAVEPOINT stale_body;
RELEASE SAVEPOINT stale_body;
SET LOCAL ROLE anon;
DO $recovered$
BEGIN
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 THEN RAISE EXCEPTION 'Street capability unavailable after restoring reviewed implementations'; END IF;
END
$recovered$;
RESET ROLE;
\echo [street-upload] rejected missing course, unsafe calendar access and stale public and private implementations
DO $guard$
DECLARE clock_state record; pair_state record;
BEGIN
 IF current_setting('test.upgrade_restored_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
 OR current_setting('runnit.sprint_upgrade_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
 THEN RAISE EXCEPTION 'Recovery upgrade lost transaction ownership'; END IF;
 SELECT * INTO STRICT clock_state FROM pg_temp.restored_clock;
 SELECT * INTO STRICT pair_state FROM pg_temp.restored_pair;
 IF clock_state.clock_status IS DISTINCT FROM 'matched' OR pair_state.pairs_match IS NOT TRUE
 THEN RAISE EXCEPTION 'Incomplete clock or pair RPCs: %, %',clock_state.clock_status,pair_state.pair_status; END IF;
END
$guard$;
COMMIT;
