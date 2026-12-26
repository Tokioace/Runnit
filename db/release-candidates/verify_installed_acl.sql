-- Read-only catalog assertions for the reviewed, fully installed candidate.
-- No application row reads/writes, DDL, role changes, or fixture dependency.
-- Execute only on an approved beta project as a trusted operator; fail fast.
-- Not a migration or proof of effective RLS/API behavior.
-- Check exact RPC signatures and effective role grants after combined replay.
-- Public opt-in ranking is intentional; the session predicate is needed by
-- authenticated RLS in its non-exposed schema. Neither is a public helper leak.
DO $rpc_acl$
DECLARE entry record; fn oid;
BEGIN
 FOR entry IN SELECT * FROM (VALUES
   ('public.join_duel(uuid)',false,true),
   ('public.ready_for_duel(uuid)',false,true),
   ('public.abort_duel(uuid)',false,true),
   ('public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',false,true),
   ('public.get_duel_results(uuid)',false,true),
   ('public.get_duel_history_pairs(uuid[])',false,true),
   ('public.get_top_ghost_runs(text,integer)',false,true),
   ('public.get_duels_nearby(double precision,double precision,double precision)',false,true),
   ('public.list_beta_duel_leaderboard(integer,integer)',true,true),
   ('public.list_beta_runnit_records(text,integer,integer)',true,true),
   ('public.list_beta_runnit_elo(integer)',true,true),
   ('public.list_beta_runnit_regional_elo(integer,text,text,text)',true,true),
   ('public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)',true,true),
   ('public.handle_new_auth_user()',false,false),
   ('public.guard_duel_cancellation()',false,false),
   ('public.runnit_duel_lifecycle_guard()',false,false),
   ('runnit_private.guard_profile_erasure()',false,false),
   ('runnit_private.beta_time_plausible(integer,integer,timestamptz,timestamptz)',false,false),
   ('runnit_private.beta_eligible_duels()',false,false),
   ('runnit_private.beta_eligible_pairs()',false,false),
   ('runnit_private.beta_eligible_performances()',false,false),
   ('runnit_private.beta_record_scores(integer)',false,false),
   ('runnit_private.replay_beta_elo()',false,false),
   ('runnit_private.submit_duel_result_core(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',false,false),
   ('runnit_session_private.can_enter_duel()',false,true),
   ('runnit_session_private.supports_sprint_60()',false,true),
   ('runnit_session_private.has_live_session()',false,true)
 ) AS expected(signature,anon_execute,authenticated_execute) LOOP
   fn := to_regprocedure(entry.signature);
   IF fn IS NULL THEN RAISE EXCEPTION 'Missing RPC or helper: %',entry.signature; END IF;
   IF has_function_privilege('anon',fn,'EXECUTE') IS DISTINCT FROM entry.anon_execute
      OR has_function_privilege('authenticated',fn,'EXECUTE') IS DISTINCT FROM entry.authenticated_execute
      OR EXISTS(SELECT 1 FROM pg_proc p,
        LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
        WHERE p.oid=fn AND acl.grantee=0 AND acl.privilege_type='EXECUTE')
   THEN RAISE EXCEPTION 'Unexpected EXECUTE grant: %',entry.signature; END IF;
   -- No alternate overload of any listed application function/helper should
   -- silently bypass the reviewed signature.
   IF (SELECT count(*) FROM pg_proc p JOIN pg_proc expected_fn
       ON p.pronamespace=expected_fn.pronamespace AND p.proname=expected_fn.proname
       WHERE expected_fn.oid=fn)<>1 THEN
     RAISE EXCEPTION 'Unexpected RPC/helper overload: %',entry.signature;
   END IF;
 END LOOP;
 IF has_schema_privilege('anon','runnit_private','USAGE')
    OR has_schema_privilege('authenticated','runnit_private','USAGE')
    OR has_schema_privilege('anon','runnit_session_private','USAGE')
    OR NOT has_schema_privilege('authenticated','runnit_session_private','USAGE')
    OR has_schema_privilege('authenticated','runnit_session_private','CREATE')
 THEN RAISE EXCEPTION 'Unexpected private schema grant'; END IF;
END
$rpc_acl$;
-- Effective client permissions, including inherited PUBLIC and column grants.
DO $private_acl$
DECLARE col record; expected record;
BEGIN
 FOR expected IN SELECT * FROM (VALUES
   ('users',false,false,false,false),
   ('duels',true,false,false,false),
   ('duel_results',true,false,false,false),
   ('ghost_runs',true,false,false,false),
   ('ghost_run_sessions',true,false,false,true),
   ('runner_stats_preferences',true,true,true,false),
   ('account_deletion_requests',false,false,false,false),
   ('archived_personal_duel_times',true,false,false,false),
   ('runner_ranking_regions',true,true,true,true)
 ) AS v(tab,can_select,can_insert,can_update,can_delete) LOOP
   IF has_table_privilege('authenticated','public.'||expected.tab,'SELECT') IS DISTINCT FROM expected.can_select
   OR has_table_privilege('authenticated','public.'||expected.tab,'INSERT') IS DISTINCT FROM expected.can_insert
   OR has_table_privilege('authenticated','public.'||expected.tab,'UPDATE') IS DISTINCT FROM expected.can_update
   OR has_table_privilege('authenticated','public.'||expected.tab,'DELETE') IS DISTINCT FROM expected.can_delete
   OR has_table_privilege('authenticated','public.'||expected.tab,'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   THEN RAISE EXCEPTION 'Application table ACL mismatch: %',expected.tab; END IF;
   FOR col IN SELECT attname,attnum FROM pg_attribute
    WHERE attrelid=to_regclass('public.'||expected.tab) AND attnum>0 AND NOT attisdropped LOOP
     IF has_column_privilege('authenticated','public.'||expected.tab,col.attnum,'SELECT')
       IS DISTINCT FROM (expected.can_select
         OR (expected.tab='users' AND col.attname IN ('id','username','leaderboard_opt_in'))
         OR (expected.tab='account_deletion_requests' AND col.attname IN ('user_id','requested_at')))
     OR has_column_privilege('authenticated','public.'||expected.tab,col.attnum,'INSERT')
       IS DISTINCT FROM (expected.can_insert
         OR (expected.tab='duels' AND col.attname IN ('host_user_id','location','max_distance_km','target_distance_m','status'))
         OR (expected.tab='ghost_run_sessions' AND col.attname IN ('id','user_id','target_distance_m','run_state','elapsed_ms','observed_distance_m','steps_count',
           'gps_accepted','gps_rejected','motion_samples','motion_gaps','max_speed_mps','motion_permission','interrupted','source','max_accel_mps2'))
         OR (expected.tab='account_deletion_requests' AND col.attname='user_id'))
     OR has_column_privilege('authenticated','public.'||expected.tab,col.attnum,'UPDATE')
       IS DISTINCT FROM (expected.can_update
         OR (expected.tab='users' AND col.attname IN ('username','leaderboard_opt_in'))
         OR (expected.tab='duels' AND col.attname='status'))
     OR has_column_privilege('authenticated','public.'||expected.tab,col.attnum,'REFERENCES')
     THEN RAISE EXCEPTION 'Application column ACL mismatch: %.%',expected.tab,col.attname; END IF;
   END LOOP;
 END LOOP;
END
$private_acl$;
