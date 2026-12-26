-- Shared, transaction-scoped seed for the rollback and restore probes.
-- Only synthetic RPC bodies and accounts. Never include in a release bundle.
DO $guard_seed$
BEGIN
 IF current_database() NOT IN ('runnit_schema_test','runnit_951_source')
 OR current_setting('test.seed_951',true) IS DISTINCT FROM current_database()
 OR current_user<>'postgres' OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions)
 OR EXISTS(SELECT FROM public.users) OR EXISTS(SELECT FROM public.duels)
 OR EXISTS(SELECT FROM public.duel_results) OR EXISTS(SELECT FROM public.ghost_run_sessions)
 THEN RAISE EXCEPTION 'Isolated empty 951 fixture required'; END IF;
END
$guard_seed$;
-- Model the observed legacy ACL on the synthetic fixture only.
GRANT DELETE ON TABLE public.duels TO authenticated;
-- Replace the fresh column grants with 951's table-wide permission.
-- Otherwise the old fixture could mask a missing re-grant on upgrade.
REVOKE INSERT ON TABLE public.ghost_run_sessions FROM authenticated;
GRANT INSERT ON TABLE public.ghost_run_sessions TO authenticated;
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
 ddl:=replace(ddl,E'  v_session_end timestamptz;\n','');
 ddl:=regexp_replace(ddl,'  -- Join lock guard[.].*?  -- End Join lock guard[.]\n','');
 ddl:=replace(ddl,'clock_timestamp()', 'statement_timestamp()');
 ddl:=replace(ddl,'
     OR v_duel.target_distance_m IS NULL OR v_duel.target_distance_m NOT IN (50,60,100)','');
 ddl:=regexp_replace(ddl,'  IF v_duel.target_distance_m = 60 AND NOT .*?  END IF;\n','');
 ddl:=regexp_replace(ddl,'  IF NOT runnit_session_private.can_enter_duel.*?  END IF;\n','');
 EXECUTE ddl;
 ddl:=pg_get_functiondef('public.ready_for_duel(uuid)'::regprocedure);
 ddl:=replace(ddl,E'  v_session_end timestamptz;\n  v_decision_at timestamptz;\n','');
 ddl:=regexp_replace(ddl,'  -- Ready lock guard[.].*?  -- End Ready lock guard[.]\n','');
 ddl:=replace(ddl,'then v_decision_at + interval','then statement_timestamp() + interval');
 ddl:=regexp_replace(ddl,'  if v_duel.target_distance_m = 60 and not .*?  end if;\n','');
 ddl:=regexp_replace(ddl,'  if v_duel.target_distance_m is null or .*?  end if;\n','');
 EXECUTE ddl;

 FOR item IN SELECT * FROM (VALUES
 ('submit_duel_result',$submit_duel_result$
DECLARE
  v_actor uuid := auth.uid();
  v_duel public.duels;
  v_result public.duel_results;
BEGIN
 IF NOT runnit_session_private.has_live_session() THEN
  RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
 END IF;
 -- No writes. A missing synthetic duel only exercises the distance list.
 SELECT * INTO v_duel FROM public.duels WHERE id=p_duel_id FOR UPDATE;
 IF NOT FOUND THEN
  v_duel.target_distance_m:=p_distance_m;
 ELSIF v_actor IS DISTINCT FROM v_duel.host_user_id
    AND v_actor IS DISTINCT FROM v_duel.challenger_user_id THEN
  RAISE EXCEPTION 'Not a duel participant' USING ERRCODE='42501';
 END IF;
  SELECT * INTO v_result FROM public.duel_results
   WHERE duel_id=p_duel_id AND user_id=v_actor;
  IF FOUND THEN RETURN v_result; END IF;
 IF v_duel.target_distance_m NOT IN (50,75,100) THEN RAISE EXCEPTION 'Distance' USING ERRCODE='23514'; END IF;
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
$list_beta_runnit_regional_records$),
 ('list_beta_runnit_elo',$list_beta_runnit_elo$
BEGIN
 IF 60 NOT IN (50,75,100) THEN RAISE EXCEPTION 'Elo eligibility'; END IF;
 RETURN;
END;
$list_beta_runnit_elo$),
 ('list_beta_runnit_regional_elo',$list_beta_runnit_regional_elo$
BEGIN
 IF 60 NOT IN (50,75,100) THEN RAISE EXCEPTION 'Regional Elo eligibility'; END IF;
 RETURN;
END;
$list_beta_runnit_regional_elo$)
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
