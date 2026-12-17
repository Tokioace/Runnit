-- Disposable PostGIS after test_fresh_schema.sql. Never use hosted function
-- bodies or user data. The four inline RPCs below are synthetic guard probes,
-- not implementations of ranking, performance validation or score storage.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT 1 FROM public.duels) OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 THEN RAISE EXCEPTION 'Fresh isolated sprint fixture required'; END IF;
END
$guard$;
-- Remove dependent policies before rolling the two private functions back.
DROP POLICY runnit_active_distance ON public.duels;
DROP POLICY runnit_active_distance ON public.ghost_run_sessions;
DROP POLICY runnit_compatible_read ON public.duels;
DROP POLICY runnit_compatible_read ON public.ghost_run_sessions;
ALTER TABLE public.ghost_run_sessions
 DROP CONSTRAINT ghost_run_sessions_target_distance_m_check,
 ADD CONSTRAINT ghost_run_sessions_target_distance_m_check CHECK (target_distance_m IN (50,75,100));

-- Reverse only the documented changes to the checked-in Join and Ready
-- candidates. The upgrade verifies their exact pre-sprint body digests.
DO $previous$
DECLARE ddl text; item record;
BEGIN
 ddl:=pg_get_functiondef('public.join_duel(uuid)'::regprocedure);
 ddl:=replace(ddl,'clock_timestamp()', 'statement_timestamp()');
 ddl:=replace(ddl,'
     OR v_duel.target_distance_m IS NULL OR v_duel.target_distance_m NOT IN (50,60,100)','');
 ddl:=regexp_replace(ddl,'  IF v_duel.target_distance_m = 60 AND NOT .*?  END IF;\n','');
 ddl:=regexp_replace(ddl,'  IF NOT runnit_session_private.can_enter_duel.*?  END IF;\n','');
 EXECUTE ddl;
 ddl:=pg_get_functiondef('public.ready_for_duel(uuid)'::regprocedure);
 ddl:=regexp_replace(ddl,'  if v_duel.target_distance_m = 60 and not .*?  end if;\n','');
 ddl:=regexp_replace(ddl,'  if v_duel.target_distance_m is null or .*?  end if;\n','');
 EXECUTE ddl;

 FOR item IN SELECT * FROM (VALUES
 ('submit_duel_result',$submit_duel_result$
BEGIN
 IF NOT runnit_session_private.has_live_session() THEN
  RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
 END IF;
 IF p_distance_m NOT IN (50,75,100) THEN RAISE EXCEPTION 'Distance' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END;
$submit_duel_result$),
 ('list_beta_duel_leaderboard',$list_beta_duel_leaderboard$
BEGIN
 IF p_target_distance_m NOT IN (50,75,100) THEN RAISE EXCEPTION 'Distance'; END IF;
 IF p_target_distance_m IN (50,75,100) THEN RETURN; END IF;
 RAISE EXCEPTION 'Eligibility';
END;
$list_beta_duel_leaderboard$),
 ('list_beta_runnit_records',$list_beta_runnit_records$
BEGIN
 IF p_distance_m NOT IN (50, 75, 100) THEN RAISE EXCEPTION 'Distance'; END IF;
 IF p_distance_m IN (50,75,100) THEN RETURN; END IF;
 RAISE EXCEPTION 'Eligibility';
END;
$list_beta_runnit_records$),
 ('list_beta_runnit_regional_records',$list_beta_runnit_regional_records$
BEGIN
 IF p_distance_m NOT IN (50, 75, 100) THEN RAISE EXCEPTION 'Distance'; END IF;
 IF p_distance_m IN (50,75,100) THEN RETURN; END IF;
 RAISE EXCEPTION 'Regional eligibility';
END;
$list_beta_runnit_regional_records$)
 ) AS fixture(name,body) LOOP
   SELECT replace(pg_get_functiondef(p.oid),p.prosrc,item.body) INTO STRICT ddl
   FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname=item.name;
   EXECUTE ddl;
 END LOOP;
END
$previous$;
DROP FUNCTION runnit_session_private.can_enter_duel(), runnit_session_private.supports_sprint_60();
DROP FUNCTION runnit_private.submit_duel_result_core(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb),
 runnit_private.beta_eligible_pairs(), runnit_private.beta_record_scores(integer);
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000071','slot-a@example.invalid','{"display_name":"SlotA"}'),
 ('00000000-0000-4000-8000-000000000072','slot-b@example.invalid','{"display_name":"SlotB"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000071',NULL),
 ('10000000-0000-4000-8000-000000000072','00000000-0000-4000-8000-000000000072',NULL);
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
 steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
 VALUES('20000000-0000-4000-8000-000000000075',auth.uid(),75,'finished',12340,75,36,13,0,300,0,'granted');
RESET ROLE;
-- This completed pair predates the 60 m delta. Only the disposable fixture
-- may import such a row. Restore the lifecycle trigger before any probe.
SET LOCAL test.history='30000000-0000-4000-8000-000000000075';
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 VALUES(current_setting('test.history')::uuid,auth.uid(),'00000000-0000-4000-8000-000000000072',
 'SRID=4326;POINT(0 0)',1,75,'completed',now()-interval '2 hours',now()-interval '1 hour',
 now()-interval '119 minutes',now()-interval '118 minutes',true,true);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at,steps_count,distance_m)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds',v.steps,v.meters
 FROM public.duels d CROSS JOIN LATERAL
 (VALUES (d.host_user_id,12581,48,75.25),(d.challenger_user_id,12582,51,75.5)) v(runner,ms,steps,meters)
 WHERE d.id=current_setting('test.history')::uuid;
SET LOCAL ROLE authenticated;
SELECT set_config('test.previous_pair',results::text,true) IS NOT NULL AS pair_read
 FROM public.get_duel_history_pairs(ARRAY[current_setting('test.history')::uuid]);
RESET ROLE;
CREATE TEMP VIEW sprint_snapshot AS
SELECT
 (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_proc p
  WHERE pronamespace IN ('public'::regnamespace,'runnit_session_private'::regnamespace)
  AND proname IN ('join_duel','ready_for_duel','submit_duel_result','list_beta_duel_leaderboard',
  'list_beta_runnit_records','list_beta_runnit_regional_records','has_live_session','supports_sprint_60','can_enter_duel',
  'runnit_duel_lifecycle_guard')) AS functions,
 (SELECT jsonb_agg(to_jsonb(t) ORDER BY oid) FROM pg_trigger t WHERE tgrelid='public.duels'::regclass) AS triggers,
 (SELECT jsonb_agg(to_jsonb(p) ORDER BY oid) FROM pg_policy p WHERE polrelid IN
  ('public.duels'::regclass,'public.ghost_run_sessions'::regclass)) AS policies,
 (SELECT jsonb_agg(to_jsonb(c) ORDER BY oid) FROM pg_constraint c
  WHERE conrelid='public.ghost_run_sessions'::regclass) AS constraints,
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
SAVEPOINT before_upgrade;
\ir upgrade_sprint_slots_fixture.sql
DO $preserved$
DECLARE prior record; upgraded record;
BEGIN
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
 OR jsonb_array_length(upgraded.functions)<>jsonb_array_length(prior.functions)+2
 OR has_function_privilege('anon','runnit_session_private.can_enter_duel()','EXECUTE')
 OR has_function_privilege('anon','runnit_session_private.supports_sprint_60()','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected upgrade side effects'; END IF;
END
$preserved$;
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
 THEN RAISE EXCEPTION 'Street API after sprint upgrade: %',(SELECT function_status FROM sprint_street_contract); END IF;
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
DECLARE race uuid:=current_setting('test.mixed_race')::uuid; lobby public.duels;
BEGIN
 SELECT * INTO STRICT lobby FROM public.duels WHERE id=race AND host_user_id=auth.uid()
  AND target_distance_m=60 AND status='matched' AND challenger_ready AND NOT host_ready AND start_at IS NULL;
 lobby:=public.ready_for_duel(race);
 IF lobby.start_at IS DISTINCT FROM statement_timestamp()+interval '10 seconds'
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
 FOREACH distance IN ARRAY ARRAY[50,60,75,100] LOOP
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
BEGIN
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
 IF pg_current_xact_id() IS DISTINCT FROM (SELECT caller_xid FROM sprint_caller)
 OR coalesce(current_setting('runnit.sprint_upgrade_xid',true),'') IS DISTINCT FROM (SELECT previous_marker FROM sprint_caller)
 THEN RAISE EXCEPTION 'Sprint rollback failed to restore caller transaction settings'; END IF;
 IF (SELECT distance_result_and_ranking_rpcs FROM sprint_fixture_transition) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Ranking transition remained active after rollback'; END IF;
 IF (SELECT to_jsonb(s) FROM sprint_snapshot s) IS DISTINCT FROM (SELECT to_jsonb(b) FROM sprint_before b)
 OR (SELECT count(*) FROM public.duels)<>1 OR (SELECT count(*) FROM public.duel_results)<>2
 THEN RAISE EXCEPTION 'Sprint rollback left catalog or data changes'; END IF;
END
$restored$;
ROLLBACK;
\echo [sprint-upgrade] synthetic inline RPCs, accounts, legacy Ghost, paired history, compatibility and rollback verified
