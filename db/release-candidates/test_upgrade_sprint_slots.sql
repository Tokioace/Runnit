-- Disposable PostGIS after test_fresh_schema.sql. Never use hosted function
-- bodies or user data. The six RPCs in test_seed_951.sql are synthetic guard probes,
-- not implementations of ranking, performance validation or score storage.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='runnit_sprint_capability')
 OR EXISTS(SELECT 1 FROM public.duels) OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 THEN RAISE EXCEPTION 'Fresh isolated sprint fixture required'; END IF;
END
$guard$;
SET LOCAL test.seed_951='runnit_schema_test';
\ir test_seed_951.sql
CREATE TEMP VIEW sprint_snapshot AS
SELECT
 (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_proc p
  WHERE pronamespace IN ('public'::regnamespace,'runnit_session_private'::regnamespace)
  AND proname IN ('join_duel','ready_for_duel','submit_duel_result','list_beta_duel_leaderboard',
  'list_beta_runnit_records','list_beta_runnit_regional_records','list_beta_runnit_elo','list_beta_runnit_regional_elo',
  'has_live_session','supports_sprint_60','can_enter_duel','runnit_sprint_capability',
  'runnit_duel_lifecycle_guard')) AS functions,
 (SELECT jsonb_agg(to_jsonb(t) ORDER BY oid) FROM pg_trigger t WHERE tgrelid='public.duels'::regclass) AS triggers,
 (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_policy p WHERE polrelid IN
  ('public.duels'::regclass,'public.ghost_run_sessions'::regclass)) AS policies,
 (SELECT jsonb_agg(to_jsonb(c) ORDER BY oid) FROM pg_constraint c
  WHERE conrelid='public.ghost_run_sessions'::regclass) AS constraints,
 (SELECT to_jsonb(relacl) FROM pg_class WHERE oid='public.duels'::regclass) AS duel_acl,
 (SELECT jsonb_object_agg(attname,attacl) FROM pg_attribute
  WHERE attrelid='public.duels'::regclass AND attnum>0 AND NOT attisdropped) AS duel_columns,
 (SELECT pg_get_expr(adbin,adrelid) FROM pg_attrdef d JOIN pg_attribute a
  ON a.attrelid=d.adrelid AND a.attnum=d.adnum
  WHERE adrelid='public.ghost_run_sessions'::regclass AND attname='created_at') AS training_timestamp_default,
 (SELECT to_jsonb(relacl) FROM pg_class WHERE oid='public.ghost_run_sessions'::regclass) AS training_acl,
 (SELECT jsonb_object_agg(attname,attacl) FROM pg_attribute
  WHERE attrelid='public.ghost_run_sessions'::regclass AND attnum>0 AND NOT attisdropped) AS training_columns,
 (SELECT jsonb_agg(to_jsonb(d) ORDER BY id) FROM public.duels d) AS races,
 (SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM public.duel_results r) AS finishes,
 (SELECT jsonb_agg(to_jsonb(u) ORDER BY id) FROM public.users u) AS profiles,
 (SELECT jsonb_agg(to_jsonb(u) ORDER BY id) FROM auth.users u) AS accounts,
 (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM auth.sessions s) AS logins,
 (SELECT jsonb_agg(to_jsonb(g) ORDER BY id) FROM public.ghost_run_sessions g) AS runs;
CREATE TEMP TABLE sprint_before AS SELECT * FROM sprint_snapshot;
-- The generated statement must share our transaction, including all of
-- its local settings. A nested COMMIT would invalidate this savepoint.
CREATE TEMP TABLE sprint_caller AS SELECT pg_current_xact_id() AS caller_xid,
 coalesce(current_setting('runnit.sprint_upgrade_xid',true),'') AS previous_marker;
\ir sprint_slot_input_fixture.sql
-- Keep both names and the coarse catalog flags intact. A trigger scoped to
-- just one column or a unique key covering only open lobbies is insufficient.
CREATE FUNCTION pg_temp.expect_lifecycle_refusal(index_ok boolean,triggers_ok boolean)
RETURNS void LANGUAGE plpgsql AS $lifecycle$
DECLARE prior jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM sprint_input_report
               WHERE inflight_host_index=index_ok AND duel_triggers=triggers_ok)
 OR (SELECT duel_lifecycle FROM sprint_fixture_transition) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Lifecycle drift escaped catalog checks'; END IF;
 SELECT to_jsonb(s) INTO STRICT prior FROM sprint_snapshot s;
 BEGIN
  EXECUTE (SELECT candidate FROM sprint_refusal_sql);
  RAISE EXCEPTION 'Upgrade accepted incomplete duel protection';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'Duel lifecycle enforcement missing' THEN RAISE; END IF;
 END;
 IF (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM prior
 OR coalesce(current_setting('runnit.sprint_upgrade_xid',true),'') IS DISTINCT FROM (SELECT previous_marker FROM sprint_caller)
 THEN RAISE EXCEPTION 'Refused lifecycle probe changed the fixture'; END IF;
END
$lifecycle$;
SAVEPOINT lifecycle_probe;
ALTER INDEX public.duels_one_inflight_host_uidx RENAME TO test_original_host_index;
CREATE UNIQUE INDEX duels_one_inflight_host_uidx ON public.duels(host_user_id)
 WHERE host_user_id IS NOT NULL AND status='open';
SELECT pg_temp.expect_lifecycle_refusal(false,true);
ROLLBACK TO SAVEPOINT lifecycle_probe;
CREATE OR REPLACE TRIGGER guard_duel_cancellation BEFORE UPDATE OF host_ready ON public.duels
 FOR EACH ROW EXECUTE FUNCTION public.guard_duel_cancellation();
SELECT pg_temp.expect_lifecycle_refusal(true,false);
ROLLBACK TO SAVEPOINT lifecycle_probe;
CREATE OR REPLACE TRIGGER runnit_duel_lifecycle_guard BEFORE INSERT OR UPDATE ON public.duels
 FOR EACH ROW EXECUTE FUNCTION public.runnit_duel_lifecycle_guard('unexpected');
SELECT pg_temp.expect_lifecycle_refusal(true,false);
ROLLBACK TO SAVEPOINT lifecycle_probe;
RELEASE SAVEPOINT lifecycle_probe;
DO $recovered$
BEGIN
 IF (SELECT inflight_host_index AND duel_triggers FROM sprint_input_report) IS DISTINCT FROM true
 OR (SELECT duel_lifecycle FROM sprint_fixture_transition) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Original lifecycle guards not restored'; END IF;
END
$recovered$;
\echo [sprint-lifecycle] narrow index, partial trigger and unexpected arguments rejected before changes
-- The input catalog passed. A lobby can still arrive before the upgrade
-- takes its lock. Exercise the generated statement, not a copy of its IF.
CREATE FUNCTION pg_temp.expect_busy(phase text, meters integer)
RETURNS void LANGUAGE plpgsql AS $busy$
DECLARE race uuid; prior jsonb;
BEGIN
 INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,meters,'open') RETURNING id INTO race;
 IF phase='matched' THEN
  UPDATE public.duels SET status='matched',challenger_user_id='00000000-0000-4000-8000-000000000072'
   WHERE id=race;
 END IF;
 IF NOT EXISTS(SELECT FROM public.duels WHERE id=race AND status=phase AND target_distance_m=meters)
 THEN RAISE EXCEPTION 'Missing synthetic active duel'; END IF;
 SELECT to_jsonb(s) INTO STRICT prior FROM sprint_snapshot s;
 BEGIN
  EXECUTE (SELECT candidate FROM sprint_refusal_sql);
  RAISE EXCEPTION 'Upgrade accepted an unresolved duel';
 EXCEPTION WHEN SQLSTATE 'RN951' THEN NULL;
 END;
 IF (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM prior
 OR coalesce(current_setting('runnit.sprint_upgrade_xid',true),'') IS DISTINCT FROM (SELECT previous_marker FROM sprint_caller)
 THEN RAISE EXCEPTION 'Refused upgrade changed the fixture'; END IF;
END
$busy$;
SAVEPOINT active_probe;
SELECT pg_temp.expect_busy('open',75);
ROLLBACK TO SAVEPOINT active_probe;
SELECT pg_temp.expect_busy('matched',50);
ROLLBACK TO SAVEPOINT active_probe;
RELEASE SAVEPOINT active_probe;
\echo [sprint-input] open 75 m and matched 50 m blocked under lock
-- One distance list does not determine the RPC's access policy. Force
-- each mismatch through the exact generator and reject any partial edits.
CREATE FUNCTION pg_temp.expect_sprint_acl_refusal(signature text)
RETURNS void LANGUAGE plpgsql AS $refusal$
DECLARE prior jsonb;
BEGIN
 SELECT to_jsonb(s) INTO STRICT prior FROM sprint_snapshot s;
 BEGIN
  EXECUTE (SELECT candidate FROM sprint_refusal_sql);
  RAISE EXCEPTION 'Upgrade accepted changed RPC privileges';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'Unexpected sprint RPC or grants: '||signature THEN RAISE; END IF;
 END;
 IF (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM prior
 OR coalesce(current_setting('runnit.sprint_upgrade_xid',true),'') IS DISTINCT FROM (SELECT previous_marker FROM sprint_caller)
 THEN RAISE EXCEPTION 'Rejected ACL changed the fixture'; END IF;
END
$refusal$;
SAVEPOINT check_elo_acl;
REVOKE EXECUTE ON FUNCTION public.list_beta_runnit_elo(integer) FROM anon;
SELECT pg_temp.expect_sprint_acl_refusal('public.list_beta_runnit_elo(integer)');
ROLLBACK TO SAVEPOINT check_elo_acl;
REVOKE EXECUTE ON FUNCTION public.list_beta_runnit_regional_elo(integer,text,text,text) FROM anon;
SELECT pg_temp.expect_sprint_acl_refusal('public.list_beta_runnit_regional_elo(integer,text,text,text)');
ROLLBACK TO SAVEPOINT check_elo_acl;
GRANT EXECUTE ON FUNCTION public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb) TO anon;
SELECT pg_temp.expect_sprint_acl_refusal('public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)');
ROLLBACK TO SAVEPOINT check_elo_acl;
ALTER FUNCTION public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb) STABLE;
SELECT pg_temp.expect_sprint_acl_refusal('public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)');
ROLLBACK TO SAVEPOINT check_elo_acl;
RELEASE SAVEPOINT check_elo_acl;
-- Change only the null-input flag, leaving each pinned body untouched.
CREATE FUNCTION pg_temp.expect_strict_refusal(upgraded boolean)
RETURNS void LANGUAGE plpgsql AS $strict_probe$
DECLARE signature text; rpc text; flags jsonb;
BEGIN
 FOREACH signature IN ARRAY ARRAY[
   'public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',
   'public.list_beta_duel_leaderboard(integer,integer)',
   'public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)',
   'public.list_beta_runnit_regional_elo(integer,text,text,text)'
 ] LOOP
  rpc:=split_part(split_part(signature,'(',1),'.',2);
  EXECUTE 'ALTER FUNCTION '||signature||' STRICT';
  IF upgraded THEN
   IF (SELECT distance_result_and_ranking_rpcs FROM sprint_fixture_transition) IS DISTINCT FROM false
   THEN RAISE EXCEPTION 'STRICT % passed postflight',rpc; END IF;
  ELSE
   SELECT to_jsonb(s) INTO STRICT flags FROM sprint_fixture_input s;
   IF (flags->rpc) IS DISTINCT FROM 'false'::jsonb
    OR (SELECT count(*) FROM jsonb_each(flags) WHERE value='true'::jsonb)<>17
   THEN RAISE EXCEPTION 'Wrong preflight result for STRICT %',rpc; END IF;
   PERFORM pg_temp.expect_sprint_acl_refusal(signature);
  END IF;
  EXECUTE 'ALTER FUNCTION '||signature||' CALLED ON NULL INPUT';
 END LOOP;
END
$strict_probe$;
SAVEPOINT strict_input;
SELECT pg_temp.expect_strict_refusal(false);
ROLLBACK TO SAVEPOINT strict_input;
RELEASE SAVEPOINT strict_input;
\echo [sprint-elo-acl] two restricted readers, exposed and nonvolatile finish rejected
-- Even an overload created after the input check must abort the entire upgrade.
SAVEPOINT capability_collision;
CREATE FUNCTION public.runnit_sprint_capability(integer) RETURNS text LANGUAGE sql AS $$SELECT 'existing'::text$$;
DO $collision$
DECLARE prior jsonb;
BEGIN
 SELECT to_jsonb(s) INTO STRICT prior FROM sprint_snapshot s;
 BEGIN
  EXECUTE (SELECT candidate FROM sprint_refusal_sql);
  RAISE EXCEPTION 'Upgrade accepted an overloaded capability';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'Unexpected sprint baseline, role or private schema access' THEN RAISE; END IF;
 END;
 IF (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM prior
 OR public.runnit_sprint_capability(1) IS DISTINCT FROM 'existing'
 OR to_regprocedure('public.runnit_sprint_capability()') IS NOT NULL
 THEN RAISE EXCEPTION 'Capability collision changed the fixture'; END IF;
END
$collision$;
ROLLBACK TO SAVEPOINT capability_collision;
RELEASE SAVEPOINT capability_collision;
-- The read-only 951 report must catch each deviation independently.
-- Still run the actual locked upgrade to model drift after a clean report.
CREATE FUNCTION pg_temp.expect_client_acl_refusal(expected_message text)
RETURNS void LANGUAGE plpgsql AS $client_acl$
DECLARE prior jsonb;
BEGIN
 IF (SELECT session_schema_acl FROM sprint_input_report) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Client privilege drift escaped preflight'; END IF;
 SELECT to_jsonb(s) INTO STRICT prior FROM sprint_snapshot s;
 BEGIN
  EXECUTE (SELECT candidate FROM sprint_refusal_sql);
  RAISE EXCEPTION 'Upgrade accepted client privilege drift';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN
  IF SQLERRM IS DISTINCT FROM expected_message THEN RAISE; END IF;
 END;
 IF (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM prior
 OR pg_current_xact_id() IS DISTINCT FROM (SELECT caller_xid FROM sprint_caller)
 OR coalesce(current_setting('runnit.sprint_upgrade_xid',true),'') IS DISTINCT FROM (SELECT previous_marker FROM sprint_caller)
 THEN RAISE EXCEPTION 'Rejected client privileges changed the fixture'; END IF;
END
$client_acl$;
SAVEPOINT client_acl;
GRANT SELECT (location) ON TABLE public.duels TO anon;
SELECT pg_temp.expect_client_acl_refusal('Unexpected duel client privileges');
ROLLBACK TO SAVEPOINT client_acl;
GRANT INSERT (start_at) ON TABLE public.duels TO authenticated;
SELECT pg_temp.expect_client_acl_refusal('Unexpected duel client privileges');
ROLLBACK TO SAVEPOINT client_acl;
REVOKE UPDATE (status) ON TABLE public.duels FROM authenticated;
SELECT pg_temp.expect_client_acl_refusal('Unexpected duel client privileges');
ROLLBACK TO SAVEPOINT client_acl;
GRANT UPDATE (status) ON TABLE public.duels TO authenticated WITH GRANT OPTION;
SELECT pg_temp.expect_client_acl_refusal('Unexpected duel client privileges');
ROLLBACK TO SAVEPOINT client_acl;
GRANT SELECT (elapsed_ms) ON TABLE public.ghost_run_sessions TO anon;
SELECT pg_temp.expect_client_acl_refusal('Unexpected training write privileges');
ROLLBACK TO SAVEPOINT client_acl;
REVOKE SELECT ON TABLE public.ghost_run_sessions FROM authenticated;
SELECT pg_temp.expect_client_acl_refusal('Unexpected training write privileges');
ROLLBACK TO SAVEPOINT client_acl;
REVOKE DELETE ON TABLE public.ghost_run_sessions FROM authenticated;
SELECT pg_temp.expect_client_acl_refusal('Unexpected training write privileges');
ROLLBACK TO SAVEPOINT client_acl;
ALTER TABLE public.ghost_run_sessions ALTER COLUMN created_at SET DEFAULT now()+interval '1 day';
SELECT pg_temp.expect_client_acl_refusal('Unexpected training write privileges');
ROLLBACK TO SAVEPOINT client_acl;
GRANT DELETE ON TABLE public.duels TO authenticated WITH GRANT OPTION;
SELECT pg_temp.expect_client_acl_refusal('Unexpected duel client privileges');
ROLLBACK TO SAVEPOINT client_acl;
GRANT INSERT ON TABLE public.ghost_run_sessions TO authenticated WITH GRANT OPTION;
SELECT pg_temp.expect_client_acl_refusal('Unexpected training write privileges');
ROLLBACK TO SAVEPOINT client_acl;
GRANT INSERT (created_at) ON TABLE public.ghost_run_sessions TO authenticated;
SELECT pg_temp.expect_client_acl_refusal('Unexpected training write privileges');
ROLLBACK TO SAVEPOINT client_acl;
RELEASE SAVEPOINT client_acl;
-- Revoking a direct table grant cannot remove a privilege inherited
-- through another role. The candidate must refuse the residual access.
SAVEPOINT inherited_training;
CREATE ROLE runnit_fixture_training_writer NOLOGIN;
GRANT INSERT (created_at) ON TABLE public.ghost_run_sessions TO runnit_fixture_training_writer;
GRANT runnit_fixture_training_writer TO authenticated;
DO $inherited_training$
BEGIN
 IF NOT pg_has_role('authenticated','runnit_fixture_training_writer','USAGE')
 THEN RAISE EXCEPTION 'Missing inherited training fixture'; END IF;
 PERFORM pg_temp.expect_client_acl_refusal('Unexpected training write privileges');
END
$inherited_training$;
ROLLBACK TO SAVEPOINT inherited_training;
RELEASE SAVEPOINT inherited_training;
DO $client_restored$
BEGIN
 IF (SELECT session_schema_acl FROM sprint_input_report) IS DISTINCT FROM true
 OR (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM (SELECT to_jsonb(b) FROM sprint_before b)
 THEN RAISE EXCEPTION 'Client probes did not restore the 951 fixture'; END IF;
END
$client_restored$;
\echo [sprint-client-acl] twelve client privilege and timestamp changes refused without side effects
SAVEPOINT before_upgrade;
\ir upgrade_sprint_slots_fixture.sql
DO $preserved$
DECLARE prior record; upgraded record;
BEGIN
 IF has_table_privilege('authenticated','public.duels','DELETE')
 OR (SELECT duel_client_acl FROM sprint_fixture_transition) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Sprint upgrade failed to restrict legacy duel grants'; END IF;
 IF has_table_privilege('authenticated','public.ghost_run_sessions','INSERT')
 OR has_column_privilege('authenticated','public.ghost_run_sessions','created_at','INSERT')
 OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.ghost_run_sessions'::regclass
           AND attnum>0 AND NOT attisdropped AND attname='max_accel_mps2'
           AND NOT has_column_privilege('authenticated',attrelid,attnum,'INSERT'))
 THEN RAISE EXCEPTION 'Unexpected training write privileges'; END IF;
 IF pg_current_xact_id() IS DISTINCT FROM (SELECT caller_xid FROM sprint_caller)
 OR current_setting('runnit.sprint_upgrade_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
 THEN RAISE EXCEPTION 'Sprint upgrade left its caller transaction'; END IF;
 IF (SELECT distance_result_and_ranking_rpcs FROM sprint_fixture_transition) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Installed synthetic ranking transition failed'; END IF;
 SELECT * INTO STRICT prior FROM sprint_before;
 SELECT * INTO STRICT upgraded FROM sprint_snapshot;
 IF prior.triggers IS DISTINCT FROM upgraded.triggers OR prior.runs IS DISTINCT FROM upgraded.runs
 OR prior.races IS DISTINCT FROM upgraded.races OR prior.finishes IS DISTINCT FROM upgraded.finishes
 OR prior.accounts IS DISTINCT FROM upgraded.accounts OR prior.logins IS DISTINCT FROM upgraded.logins
 OR prior.profiles IS DISTINCT FROM upgraded.profiles
 OR NOT upgraded.policies @> prior.policies
 OR jsonb_array_length(upgraded.policies)<>jsonb_array_length(prior.policies)+4
 OR NOT upgraded.functions @> (SELECT jsonb_agg(f - 'prosrc') FROM jsonb_array_elements(prior.functions) f)
 OR jsonb_array_length(upgraded.functions)<>jsonb_array_length(prior.functions)+3
 OR has_function_privilege('anon','runnit_session_private.can_enter_duel()','EXECUTE')
 OR has_function_privilege('anon','runnit_session_private.supports_sprint_60()','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected upgrade side effects'; END IF;
END
$preserved$;
SAVEPOINT strict_output;
SELECT pg_temp.expect_strict_refusal(true);
ROLLBACK TO SAVEPOINT strict_output;
RELEASE SAVEPOINT strict_output;
DO $capability_acl$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.runnit_sprint_capability()')
   AND p.prokind='f' AND NOT p.prosecdef AND p.provolatile='s' AND p.proowner='postgres'::regrole
   AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='sql')
   AND p.prorettype='text'::regtype AND NOT p.proretset AND p.proconfig=ARRAY['search_path=pg_catalog']
   AND p.prosrc=$body$SELECT 'runnit/sprint-60-v1'::text$body$
   AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee<>p.proowner AND (a.grantee NOT IN ('anon'::regrole,'authenticated'::regrole) OR a.is_grantable)))
 THEN RAISE EXCEPTION 'Unexpected sprint capability signature or grants'; END IF;
END
$capability_acl$;
SAVEPOINT capability_drift;
REVOKE EXECUTE ON FUNCTION public.runnit_sprint_capability() FROM anon;
DO $drift_capability$
BEGIN
 IF (SELECT distance_result_and_ranking_rpcs FROM sprint_fixture_transition) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Missing guest capability passed sprint postflight'; END IF;
END
$drift_capability$;
ROLLBACK TO SAVEPOINT capability_drift;
RELEASE SAVEPOINT capability_drift;
-- A distance-only or weakened finish must not pass the combined postflight.
SAVEPOINT finish_drift;
DO $finish_drift$
DECLARE ddl text;
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT ddl FROM pg_proc p
 WHERE p.pronamespace='public'::regnamespace AND p.proname='submit_duel_result';
 EXECUTE replace(ddl,'v_session_end <= clock_timestamp()', 'v_session_end <= statement_timestamp()');
 IF (SELECT distance_result_and_ranking_rpcs FROM sprint_fixture_transition) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Weakened session check passed sprint postflight'; END IF;
END
$finish_drift$;
ROLLBACK TO SAVEPOINT finish_drift;
RELEASE SAVEPOINT finish_drift;
-- The separate partial-beta rehearsal does not run the legacy inline RPC
-- upgrade. Exercise the exact Street dependencies here before undoing it.
CREATE TEMP TABLE sprint_street_before AS
 SELECT to_jsonb(s) AS snapshot,c.function_status AS contracts,to_jsonb(t) AS transition_checks
 FROM sprint_snapshot s CROSS JOIN sprint_street_contract c CROSS JOIN sprint_fixture_transition t;
DO $street_absent$
BEGIN
 IF (SELECT all_signatures_match FROM sprint_street_contract) IS DISTINCT FROM false
 OR (SELECT count(*) FROM sprint_street_before,LATERAL jsonb_each_text(contracts))<>16
 OR EXISTS(SELECT FROM sprint_street_before,LATERAL jsonb_each_text(contracts)
           WHERE value IS DISTINCT FROM 'missing-signature')
 THEN RAISE EXCEPTION 'Unexpected Street API before combined upgrade'; END IF;
 IF (SELECT count(*) FROM sprint_street_before,LATERAL jsonb_each(transition_checks))<>16
 OR EXISTS(SELECT FROM sprint_street_before,LATERAL jsonb_each(transition_checks)
           WHERE value IS DISTINCT FROM to_jsonb(key NOT IN ('private_courses','training_slot_guards')))
 THEN RAISE EXCEPTION 'Unexpected sprint checks before Street upgrade'; END IF;
END
$street_absent$;
SAVEPOINT street_upgrade;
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
DO $street_installed$
BEGIN
 IF (SELECT all_signatures_match FROM sprint_street_contract) IS DISTINCT FROM true
 THEN
  -- The expected predicates use the PostgreSQL 17 catalog rendering.
  -- Report only synthetic trigger definitions if that rendering changes.
  IF (SELECT function_status->>'rival_contacts' FROM sprint_street_contract)='contact-cleanup' THEN
   RAISE NOTICE 'Synthetic cleanup triggers %',(SELECT jsonb_agg(pg_get_triggerdef(oid) ORDER BY tgname)
    FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN
     ('runnit_private.rival_contacts'::regclass,'runnit_private.rival_duel_plans'::regclass,
      'runnit_private.rival_crew_guests'::regclass));
  END IF;
  RAISE EXCEPTION 'Street API after sprint upgrade: %',(SELECT function_status FROM sprint_street_contract);
 END IF;
 IF (SELECT count(*) FROM sprint_fixture_transition t,LATERAL jsonb_each(to_jsonb(t))
     WHERE value='true'::jsonb)<>16
 THEN RAISE EXCEPTION 'Combined upgrade failed sprint checks: %',(SELECT to_jsonb(t) FROM sprint_fixture_transition t); END IF;
 -- Route slots and private matching intentionally replace can_enter_duel
 -- and the lifecycle guard. Rows, triggers, constraints and policies stay.
 IF pg_current_xact_id() IS DISTINCT FROM (SELECT caller_xid FROM sprint_caller)
 OR (SELECT to_jsonb(s)-'functions' FROM sprint_snapshot s)
    IS DISTINCT FROM (SELECT snapshot-'functions' FROM sprint_street_before)
 THEN RAISE EXCEPTION 'Combined upgrade changed sprint evidence or transaction'; END IF;
END
$street_installed$;
-- Exercise the exact inventory before installation, after installation
-- and with reversible configuration drift in the synthetic 951 upgrade.
DO $before$
BEGIN
 IF NOT EXISTS(SELECT FROM pair_preflight WHERE NOT pairs_match
    AND pair_status->>'duel_replay'='missing-signature'
    AND pair_status->>'get_duel_history_pairs'='matched') THEN
   RAISE EXCEPTION 'Unexpected pair preflight before installation: %',(SELECT pair_status FROM pair_preflight);
 END IF;
END
$before$;
\ir duel_replay.sql
SAVEPOINT pair_contract;
DO $installed$
BEGIN
 IF NOT EXISTS(SELECT FROM pair_preflight WHERE pairs_match) THEN
   RAISE EXCEPTION 'Incompatible pair RPCs: %',(SELECT pair_status FROM pair_preflight);
 END IF;
END
$installed$;
REVOKE EXECUTE ON FUNCTION public.duel_replay(uuid,uuid,text,jsonb) FROM authenticated;
ALTER FUNCTION public.get_duel_history_pairs(uuid[]) VOLATILE;
DO $drift$
BEGIN
 IF NOT EXISTS(SELECT FROM pair_preflight WHERE NOT pairs_match
    AND pair_status->>'duel_replay'='unexpected-grants'
    AND pair_status->>'get_duel_history_pairs'='incompatible') THEN
   RAISE EXCEPTION 'Missing privileges or wrong volatility went undetected';
 END IF;
END
$drift$;
ROLLBACK TO SAVEPOINT pair_contract;
-- Temporary drift on this isolated fixture. The app can still call both
-- RPCs, but a transferable grant and an unrelated reader must both fail.
GRANT EXECUTE ON FUNCTION public.duel_replay(uuid,uuid,text,jsonb) TO authenticated WITH GRANT OPTION;
GRANT EXECUTE ON FUNCTION public.get_duel_history_pairs(uuid[]) TO pg_monitor;
DO $delegation$
BEGIN
 IF NOT EXISTS(SELECT FROM pair_preflight WHERE NOT pairs_match
    AND pair_status->>'duel_replay'='unexpected-grants'
    AND pair_status->>'get_duel_history_pairs'='unexpected-grants') THEN
   RAISE EXCEPTION 'Delegation or unrelated reader went undetected';
 END IF;
END
$delegation$;
ROLLBACK TO SAVEPOINT pair_contract;
ALTER FUNCTION public.duel_replay(uuid,uuid,text,jsonb) SECURITY INVOKER;
ALTER FUNCTION public.get_duel_history_pairs(uuid[]) RESET search_path;
DO $boundary$
BEGIN
 IF NOT EXISTS(SELECT FROM pair_preflight WHERE NOT pairs_match
    AND pair_status->>'duel_replay'='unsafe-definition'
    AND pair_status->>'get_duel_history_pairs'='unsafe-definition') THEN
   RAISE EXCEPTION 'Unexpected execution role or search path went undetected';
 END IF;
END
$boundary$;
ROLLBACK TO SAVEPOINT pair_contract;
RELEASE SAVEPOINT pair_contract;
SET LOCAL ROLE authenticated;
DO $street_owner$
BEGIN
 IF public.duel_replay(auth.uid(),current_setting('test.history')::uuid,'take',NULL)
      IS DISTINCT FROM '{"state":"closed","mine":null,"peer":null}'::jsonb
 THEN RAISE EXCEPTION 'Historical race unexpectedly yielded a replay'; END IF;
 IF public.route_training_slot(auth.uid(),'probe',NULL,NULL)
      IS DISTINCT FROM '{"ok":true,"generation":1,"ttl_ms":0}'::jsonb
 OR (SELECT results FROM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]))
      IS DISTINCT FROM current_setting('test.previous_pair')::jsonb
 OR NOT EXISTS(SELECT FROM public.ghost_run_sessions WHERE target_distance_m=75 AND elapsed_ms=12340)
 THEN RAISE EXCEPTION 'Existing runner lost training access or historical results'; END IF;
END
$street_owner$;
RESET ROLE;
-- Two independent logins for the host. A capability header changes
-- compatible reads only. It cannot grant a session or free a race slot.
INSERT INTO auth.sessions(id,user_id,not_after) VALUES
 ('10000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000071',NULL);
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,60,'open') RETURNING id AS mixed_id \gset
SET LOCAL test.mixed_race=:'mixed_id';
SET LOCAL test.actor='00000000-0000-4000-8000-000000000072';
SET LOCAL test.session='10000000-0000-4000-8000-000000000072';
DO $mixed_peer$
DECLARE race uuid:=current_setting('test.mixed_race')::uuid; lobby public.duels;
BEGIN
 PERFORM public.join_duel(race);
 lobby:=public.ready_for_duel(race);
 IF lobby.challenger_ready IS NOT TRUE OR lobby.host_ready IS NOT FALSE OR lobby.start_at IS NOT NULL
 THEN RAISE EXCEPTION 'Peer started the race without the host'; END IF;
END
$mixed_peer$;

SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000073';
SET LOCAL request.headers='{"x-client-info":"supabase-js-web/legacy"}';
DO $mixed_951$
DECLARE race uuid:=current_setting('test.mixed_race')::uuid;
 denied constant jsonb:='{"ok":false,"generation":null,"ttl_ms":0}';
BEGIN
 IF runnit_session_private.has_live_session() IS NOT TRUE
 OR (SELECT results FROM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]))
      IS DISTINCT FROM current_setting('test.previous_pair')::jsonb
 OR NOT EXISTS(SELECT FROM public.ghost_run_sessions WHERE target_distance_m=75 AND elapsed_ms=12340)
 THEN RAISE EXCEPTION 'Second login lost its own historical results'; END IF;
 IF EXISTS(SELECT FROM public.duels WHERE id=race)
 OR runnit_session_private.can_enter_duel() IS NOT FALSE
 OR public.route_training_slot(auth.uid(),'probe',NULL,NULL) IS DISTINCT FROM denied
 OR public.route_training_slot(auth.uid(),'claim',gen_random_uuid(),1) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Hidden match exposed or race slot reused by second login'; END IF;
 BEGIN
  PERFORM public.ready_for_duel(race);
  RAISE EXCEPTION 'Legacy login confirmed the hidden match';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,50,'open');
  RAISE EXCEPTION 'Second login hosted a competing challenge';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$mixed_951$;

-- Expire only the second login and present the newer header on it.
RESET ROLE;
UPDATE auth.sessions SET not_after=statement_timestamp()-interval '1 minute'
 WHERE id='10000000-0000-4000-8000-000000000073' AND user_id='00000000-0000-4000-8000-000000000071';
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $mixed_expired$
BEGIN
 BEGIN
  PERFORM public.duel_replay(auth.uid(),current_setting('test.history')::uuid,'status',NULL);
  RAISE EXCEPTION 'Expired login queried replay state';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF runnit_session_private.supports_sprint_60() IS NOT TRUE
 OR runnit_session_private.has_live_session() IS NOT FALSE
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.ghost_run_sessions)
 THEN RAISE EXCEPTION 'Capability restored an expired login'; END IF;
 BEGIN
  PERFORM public.ready_for_duel(current_setting('test.mixed_race')::uuid);
  RAISE EXCEPTION 'Expired login confirmed the match';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.route_training_slot(auth.uid(),'probe',NULL,NULL);
  RAISE EXCEPTION 'Expired login probed training availability';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]);
  RAISE EXCEPTION 'Expired login recovered historical results';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$mixed_expired$;

SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $mixed_recovery$
DECLARE
 before_ready timestamptz;
 race uuid:=current_setting('test.mixed_race')::uuid; lobby public.duels;
BEGIN
 SELECT * INTO STRICT lobby FROM public.duels WHERE id=race AND host_user_id=auth.uid()
  AND target_distance_m=60 AND status='matched' AND challenger_ready AND NOT host_ready AND start_at IS NULL;
 before_ready:=clock_timestamp();
 lobby:=public.ready_for_duel(race);
 IF (lobby.start_at BETWEEN before_ready+interval '10 seconds' AND clock_timestamp()+interval '10 seconds') IS NOT TRUE
 OR (SELECT results FROM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]))
      IS DISTINCT FROM current_setting('test.previous_pair')::jsonb
 OR NOT EXISTS(SELECT FROM public.ghost_run_sessions WHERE target_distance_m=75 AND elapsed_ms=12340)
 THEN RAISE EXCEPTION 'First login lost its original start or historical results'; END IF;
 -- Simulate a headerless read, then authenticated REST recovery.
 PERFORM set_config('request.headers','{}',true);
 IF EXISTS(SELECT FROM public.duels WHERE id=race) THEN RAISE EXCEPTION 'Headerless countdown exposed'; END IF;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
 IF (SELECT start_at FROM public.duels WHERE id=race) IS DISTINCT FROM lobby.start_at
 THEN RAISE EXCEPTION 'First login could not recover the scheduled start'; END IF;
END
$mixed_recovery$;
RESET ROLE;
\echo [sprint-mixed] separate 951 and current logins, expiry, training lock and 60 m recovery verified
ROLLBACK TO SAVEPOINT street_upgrade;
RELEASE SAVEPOINT street_upgrade;
DO $street_restored$
BEGIN
 IF to_regclass('runnit_private.duel_replays') IS NOT NULL
 OR to_regclass('runnit_private.duel_replay_sweep') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pair_preflight WHERE NOT pairs_match
    AND pair_status->>'duel_replay'='missing-signature'
    AND pair_status->>'get_duel_history_pairs'='matched')
 THEN RAISE EXCEPTION 'Pair contract not restored after rollback'; END IF;
 IF pg_current_xact_id() IS DISTINCT FROM (SELECT caller_xid FROM sprint_caller)
 OR (SELECT function_status FROM sprint_street_contract) IS DISTINCT FROM (SELECT contracts FROM sprint_street_before)
 OR (SELECT to_jsonb(t) FROM sprint_fixture_transition t) IS DISTINCT FROM (SELECT transition_checks FROM sprint_street_before)
 OR (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM (SELECT snapshot FROM sprint_street_before)
 OR to_regclass('runnit_private.route_training_slots') IS NOT NULL
 OR to_regclass('public.private_courses') IS NOT NULL
 OR EXISTS(SELECT FROM pg_class WHERE relnamespace='runnit_private'::regnamespace AND relname ~ '^(rival_|shared_course)')
 THEN RAISE EXCEPTION 'Street rollback failed to restore upgraded sprint fixture'; END IF;
END
$street_restored$;
\echo [sprint-street] 16 missing, 16 matched, historical access and nested rollback verified
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $owner$
DECLARE distance integer;
BEGIN
 IF jsonb_array_length(current_setting('test.previous_pair')::jsonb) IS DISTINCT FROM 2
 OR (current_setting('test.previous_pair')::jsonb @> '[{"time_ms":12581},{"time_ms":12582}]') IS NOT TRUE
 OR (SELECT results FROM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]))
    IS DISTINCT FROM current_setting('test.previous_pair')::jsonb
 THEN RAISE EXCEPTION 'Existing pair changed during compatibility upgrade'; END IF;
 PERFORM public.list_beta_runnit_elo(1);
 PERFORM public.list_beta_runnit_regional_elo(1,'global',NULL,NULL);
 -- These synthetic readers signal a bad distance with P0001. The
 -- restored inline readers are checked separately for SQLSTATE 22023.
 BEGIN
  PERFORM public.list_beta_duel_leaderboard(75);
  RAISE EXCEPTION 'Retired distance accepted by duel leaderboard';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'Distance' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.list_beta_runnit_records('times',75);
  RAISE EXCEPTION 'Retired distance accepted by records';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'Distance' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.list_beta_runnit_regional_records('times',75);
  RAISE EXCEPTION 'Retired distance accepted by regional records';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'Distance' THEN RAISE; END IF;
 END;
 FOREACH distance IN ARRAY ARRAY[50,60,100] LOOP
  PERFORM public.list_beta_duel_leaderboard(distance);
  PERFORM public.list_beta_runnit_records('times',distance);
  PERFORM public.list_beta_runnit_regional_records('times',distance);
  PERFORM public.submit_duel_result(gen_random_uuid(),9000,p_distance_m=>distance);
 END LOOP;
 BEGIN
  PERFORM public.submit_duel_result(gen_random_uuid(),9000,p_distance_m=>80);
  RAISE EXCEPTION 'Non-sprint accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.ghost_run_sessions(user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
   steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
   VALUES(auth.uid(),75,'finished',12340,75,36,13,0,300,0,'granted');
  RAISE EXCEPTION 'New 75 m run accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,75,'open');
  RAISE EXCEPTION 'Archived distance accepted for a new lobby';
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END;
 INSERT INTO public.ghost_run_sessions(user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
  steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
  VALUES(auth.uid(),60,'finished',9000,60,32,12,0,100,0,'granted');
 IF (SELECT count(*) FROM public.ghost_run_sessions)<>2 THEN RAISE EXCEPTION 'Missing history'; END IF;
END
$owner$;
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,60,'open') RETURNING id AS race_id \gset
SET LOCAL test.race=:'race_id';
SET LOCAL request.headers='{}';
DO $legacy$
DECLARE previous public.duel_results;
BEGIN
 previous:=public.submit_duel_result(current_setting('test.history')::uuid,9000,p_distance_m=>50);
 IF previous.user_id IS DISTINCT FROM auth.uid() OR previous.time_ms IS DISTINCT FROM 12581
 THEN RAISE EXCEPTION 'Headerless retry lost the original result'; END IF;
 BEGIN
  PERFORM public.submit_duel_result(current_setting('test.race')::uuid,9000,p_distance_m=>50);
  RAISE EXCEPTION 'Legacy client bypassed the stored 60 m target';
 EXCEPTION WHEN check_violation THEN
  IF SQLERRM IS DISTINCT FROM 'Update RUNNIT for 60 m' THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM public.ghost_run_sessions)<>1
 OR NOT EXISTS(SELECT 1 FROM public.ghost_run_sessions WHERE target_distance_m=75 AND elapsed_ms=12340)
 OR EXISTS(SELECT 1 FROM public.duels WHERE id=current_setting('test.race')::uuid)
 OR (SELECT results FROM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]))
    IS DISTINCT FROM current_setting('test.previous_pair')::jsonb
 THEN RAISE EXCEPTION 'Legacy device history or recovery mismatch'; END IF;
END
$legacy$;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000072';
SET LOCAL test.session='10000000-0000-4000-8000-000000000072';
DO $join$
DECLARE race uuid:=current_setting('test.race')::uuid;
BEGIN
 BEGIN
  PERFORM public.join_duel(race);
  RAISE EXCEPTION 'Legacy join accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
 PERFORM public.join_duel(race);
 PERFORM public.ready_for_duel(race);
 IF (SELECT results FROM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]))
    IS DISTINCT FROM current_setting('test.previous_pair')::jsonb
 THEN RAISE EXCEPTION 'Challenger lost original pair during 60 m admission'; END IF;
 IF EXISTS(SELECT 1 FROM public.ghost_run_sessions) THEN RAISE EXCEPTION 'Cross-account history leak'; END IF;
 BEGIN
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,50,'open');
  RAISE EXCEPTION 'Occupied challenger hosted another duel';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.session','',true);
 BEGIN
  PERFORM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]);
  RAISE EXCEPTION 'Stale session read duel history';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.submit_duel_result(race,9000,p_distance_m=>60);
  RAISE EXCEPTION 'Stale session submitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$join$;
RESET ROLE;
ROLLBACK TO SAVEPOINT before_upgrade;
DO $restored$
BEGIN
 IF NOT has_table_privilege('authenticated','public.duels','DELETE')
 OR NOT has_table_privilege('authenticated','public.ghost_run_sessions','INSERT')
 OR NOT has_column_privilege('authenticated','public.ghost_run_sessions','created_at','INSERT')
 THEN RAISE EXCEPTION 'Legacy fixture grants were not restored'; END IF;
 IF pg_current_xact_id() IS DISTINCT FROM (SELECT caller_xid FROM sprint_caller)
 OR coalesce(current_setting('runnit.sprint_upgrade_xid',true),'') IS DISTINCT FROM (SELECT previous_marker FROM sprint_caller)
 THEN RAISE EXCEPTION 'Sprint rollback failed to restore caller transaction settings'; END IF;
 IF (SELECT distance_result_and_ranking_rpcs FROM sprint_fixture_transition) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Ranking transition remained active after rollback'; END IF;
 IF (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM (SELECT to_jsonb(b) FROM sprint_before b)
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='runnit_sprint_capability')
 OR (SELECT count(*) FROM public.duels)<>1 OR (SELECT count(*) FROM public.duel_results)<>2
 THEN RAISE EXCEPTION 'Sprint rollback left catalog or data changes'; END IF;
END
$restored$;
ROLLBACK;
\echo [sprint-upgrade] synthetic inline RPCs, accounts, legacy Ghost, paired history, compatibility and rollback verified
