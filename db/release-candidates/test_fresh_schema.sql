-- CI only: no production connection, no remote credentials, no real users.
-- Replays checked-in base schema + historical SQL + candidates together.
-- Supabase Auth functions/roles are modeled, NOT actual GoTrue or PostgREST.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database() <> 'runnit_schema_test' OR current_user <> 'postgres'
 OR to_regclass('auth.users') IS NOT NULL OR to_regclass('public.users') IS NOT NULL THEN
  RAISE EXCEPTION 'Fresh isolated database required';
 END IF;
END
$guard$;
-- Historical migrations may manage their own transactions. Replay them as-is.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}'::jsonb);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,not_after timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $fn$
 SELECT NULLIF(current_setting('test.actor',true),'')::uuid
$fn$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $fn$
 SELECT current_user::text
$fn$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $fn$
 SELECT jsonb_build_object('session_id',current_setting('test.session',true))
$fn$;
GRANT USAGE ON SCHEMA public,auth TO authenticated,anon;
CREATE PUBLICATION supabase_realtime;
\ir ../../supabase/schema.sql
\ir ../../supabase/duel_functions.sql
-- Explicit simulation of legacy app table grants, not a claim about a
-- particular hosted project's default ACL configuration.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users,public.ghost_runs,public.duels,public.duel_results TO authenticated,anon;
\ir ../../supabase/migrations/20261109_001_auth_privacy_hardening.sql
\ir ../../supabase/migrations/20261109_002_restrict_auth_trigger_rpc.sql
\ir ../../supabase/migrations/202611100001_guard_duel_cancellation.sql
\ir ../one_active_event_60min_lifecycle.sql
\ir ../../supabase/migrations/20261116_003_arcade_ready_ten_second_start.sql
\ir ../../supabase/migrations/20261116_004_abort_matched_duel.sql
\ir ../../supabase/migrations/20261116_005_complete_duel_for_both_players.sql
\ir ../../supabase/migrations/20261117_001_private_ghost_run_sessions.sql
\ir ../../supabase/migrations/20261118080546_runnit_revoke_unnecessary_truncate_grants_20261118.sql
-- Synthetic per-schema defaults, reversed by the existing historical migration.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
 GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES TO authenticated, anon;
\ir ../../supabase/migrations/20261118081519_runnit_revoke_app_dangerous_grants_and_postgres_defaults_20261118.sql
BEGIN;
CREATE TABLE public.runnit_default_acl_probe(id integer);
DO $default_acl$
BEGIN
 IF has_table_privilege('anon','public.runnit_default_acl_probe','TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
 OR has_table_privilege('authenticated','public.runnit_default_acl_probe','TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
 THEN RAISE EXCEPTION 'Historical per-schema default ACL revocation failed'; END IF;
END
$default_acl$;
ROLLBACK;
\ir ../../supabase/migrations/20261118091810_real_beta_duel_leaderboards_20261118.sql
\ir ../../supabase/migrations/20261118092355_real_beta_duel_leaderboards_20261118.sql
\ir ../../supabase/migrations/20261118092642_runnit_public_opt_in_beta_ranking_20261118.sql
\ir ../../supabase/migrations/20261118094751_sync_public_display_names_20261118.sql
\ir ../../supabase/migrations/20261118101752_beta_record_categories_20261118.sql
\ir ../../supabase/migrations/20261119_001_runner_stats_preferences.sql
-- Model historical column ACLs to verify that table-level REVOKE clears
-- the corresponding grants for all named roles. Synthetic, not hosted ACLs.
GRANT INSERT (time_ms), UPDATE (time_ms) ON public.duel_results TO authenticated;
GRANT INSERT (user_id) ON public.duel_results TO PUBLIC;
GRANT UPDATE (metrics_json) ON public.duel_results TO anon;
GRANT UPDATE (start_at) ON public.duels TO authenticated;
GRANT UPDATE (host_ready) ON public.duels TO PUBLIC;
GRANT UPDATE (challenger_ready) ON public.duels TO anon;
-- Model explicit historical function grants as well as default PUBLIC access.
GRANT EXECUTE ON FUNCTION public.guard_duel_cancellation() TO PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.runnit_duel_lifecycle_guard() TO anon, authenticated;
-- Model extra grants from historical defaults, not actual hosted ACLs.
GRANT SELECT(location), UPDATE(joined_at) ON public.users TO authenticated;
GRANT SELECT(city) ON public.users TO PUBLIC;
GRANT DELETE, TRUNCATE ON public.runner_stats_preferences TO authenticated;
GRANT UPDATE ON public.ghost_run_sessions TO authenticated;
GRANT INSERT(created_at) ON public.ghost_run_sessions TO PUBLIC, anon, authenticated;
GRANT SELECT ON public.ghost_runs TO PUBLIC;
GRANT INSERT(time_ms,city,user_id) ON public.ghost_runs TO PUBLIC, anon, authenticated;
-- Extra historical grants on the remaining race tables.
GRANT SELECT ON public.duels, public.duel_results TO PUBLIC;
GRANT DELETE, TRUNCATE, MAINTAIN ON public.duels TO authenticated;
GRANT REFERENCES, TRIGGER, MAINTAIN ON public.duel_results TO authenticated;
-- Execute the identical read-only operator preflight before candidate DDL.
\ir release_preflight_ci.sql
\if :preflight_preflight_pass
\else
  \echo Baseline preflight failed
  SELECT 1/0;
\endif
-- Negative control: a synthetic orphan must prevent release.
BEGIN;
INSERT INTO public.users(id,username) VALUES('90000000-0000-4000-8000-000000000001','Synthetic orphan');
\ir release_preflight_ci.sql
\if :preflight_preflight_pass
  \echo Orphan unexpectedly passed preflight
  SELECT 1/0;
\endif
ROLLBACK;
-- Marker exists only in this disposable schema fixture.
CREATE SCHEMA runnit_rehearsal_fixture;
REVOKE ALL ON SCHEMA runnit_rehearsal_fixture FROM PUBLIC,anon,authenticated;
-- Compare the actual baseline catalog rather than assuming that an
-- IF NOT EXISTS index was first introduced by this release.
CREATE TEMP VIEW release_catalog_snapshot AS
 WITH relations AS (
   SELECT c.oid,c.relname,c.relkind,c.relacl,c.relrowsecurity,c.relforcerowsecurity
   FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname IN ('public','runnit_private','runnit_session_private')
     AND c.relname IN ('users','duels','duel_results','ghost_runs','ghost_run_sessions',
       'runner_stats_preferences','account_deletion_requests','archived_personal_duel_times','runner_ranking_regions')
 ), functions AS (
   SELECT p.oid,n.nspname,p.proname,p.proacl,pg_get_functiondef(p.oid) AS definition
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE p.prokind IN ('f','p') AND (
     n.nspname IN ('runnit_private','runnit_session_private')
     OR (n.nspname='public' AND p.proname IN ('join_duel','ready_for_duel','abort_duel',
       'submit_duel_result','get_duel_results','get_duel_history_pairs','get_top_ghost_runs',
       'guard_duel_cancellation','runnit_duel_lifecycle_guard','handle_new_auth_user','get_duels_nearby',
       'list_beta_duel_leaderboard','list_beta_runnit_records','list_beta_runnit_elo','list_beta_runnit_regional_elo','list_beta_runnit_regional_records')))
 )
 SELECT jsonb_build_object(
   'schemas',(SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n.oid),'[]'::jsonb)
     FROM pg_namespace n WHERE n.nspname IN ('runnit_private','runnit_session_private')),
   'relations',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.oid),'[]'::jsonb) FROM relations r),
   'columns',(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.attrelid,a.attnum),'[]'::jsonb)
     FROM pg_attribute a WHERE a.attrelid IN (SELECT oid FROM relations) AND a.attnum>0),
   'indexes',(SELECT coalesce(jsonb_agg(jsonb_build_object('oid',i.indexrelid,'definition',pg_get_indexdef(i.indexrelid)) ORDER BY i.indexrelid),'[]'::jsonb)
     FROM pg_index i WHERE i.indrelid IN (SELECT oid FROM relations)),
   'constraints',(SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.oid),'[]'::jsonb)
     FROM pg_constraint c WHERE c.conrelid IN (SELECT oid FROM relations)),
   'policies',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.oid),'[]'::jsonb)
     FROM pg_policy p WHERE p.polrelid IN (SELECT oid FROM relations)),
   'triggers',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.oid),'[]'::jsonb)
     FROM pg_trigger t WHERE t.tgrelid IN (SELECT oid FROM relations)),
   'functions',(SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.oid),'[]'::jsonb) FROM functions f)
 ) AS catalog;
CREATE TEMP TABLE release_catalog_before AS SELECT catalog FROM release_catalog_snapshot;
-- Run all six candidates as one transaction and verify restoration.
\ir release_bundle/rehearse-rollback.sql
\ir release_preflight_ci.sql
\if :preflight_preflight_pass
\else
  \echo Atomic rollback did not restore preflight
  SELECT 1/0;
\endif
DO $rollback$
BEGIN
 IF to_regclass('public.duels_active_challenger_idx') IS NOT NULL THEN
  RAISE EXCEPTION 'Active challenger index survived release rollback';
 END IF;
 IF to_regclass('public.duel_results_owner_recent_idx') IS NOT NULL THEN
  RAISE EXCEPTION 'Owner history index survived release rollback';
 END IF;
 IF to_regprocedure('public.get_duel_history_pairs(uuid[])') IS NOT NULL THEN
  RAISE EXCEPTION 'History batch RPC survived rollback';
 END IF;
 IF (SELECT catalog FROM release_catalog_snapshot)
    IS DISTINCT FROM (SELECT catalog FROM release_catalog_before) THEN
   RAISE EXCEPTION 'Rollback changed baseline catalog: %',
     (SELECT string_agg(a.key, ', ' ORDER BY a.key)
      FROM jsonb_each((SELECT catalog FROM release_catalog_before)) a
      JOIN jsonb_each((SELECT catalog FROM release_catalog_snapshot)) b USING (key)
      WHERE a.value IS DISTINCT FROM b.value);
 END IF;
END
$rollback$;
DROP TABLE release_catalog_before;
DROP VIEW release_catalog_snapshot;
-- Install exactly the same payload with COMMIT, then run existing tests.
\ir release_bundle/rehearse-install.sql
DO $owner_index$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_index i
  WHERE i.indexrelid=to_regclass('public.duel_results_owner_recent_idx')
   AND i.indrelid='public.duel_results'::regclass AND i.indisvalid
   AND NOT i.indisunique AND i.indpred IS NULL
   AND pg_get_indexdef(i.indexrelid) =
    'CREATE INDEX duel_results_owner_recent_idx ON public.duel_results USING btree (user_id, created_at DESC)') THEN
  RAISE EXCEPTION 'Owner history index not installed as reviewed';
 END IF;
END
$owner_index$;
DO $challenger_index$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_index i
  WHERE i.indexrelid=to_regclass('public.duels_active_challenger_idx')
   AND i.indrelid='public.duels'::regclass AND i.indisvalid
   AND NOT i.indisunique AND i.indpred IS NOT NULL
   AND pg_get_indexdef(i.indexrelid) =
    'CREATE INDEX duels_active_challenger_idx ON public.duels USING btree (challenger_user_id) WHERE ((challenger_user_id IS NOT NULL) AND (status = ANY (ARRAY[''open''::text, ''matched''::text])))'
   AND NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conindid=i.indexrelid)) THEN
  RAISE EXCEPTION 'Active challenger index not installed as reviewed';
 END IF;
 IF to_regclass('public.runnit_test_duels_open_location_gix') IS NOT NULL THEN
  RAISE EXCEPTION 'Unselected spatial experiment installed';
 END IF;
END
$challenger_index$;
-- The test-only admin helper is deliberately outside the six-candidate bundle.
\ir test_only_erasure_gate.sql
-- Start a separate transaction AFTER migration replay so SET LOCAL and
-- transaction-local synthetic JWT claims remain active until ROLLBACK.
BEGIN;
DO $catalog$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['users','duels','duel_results','ghost_runs','ghost_run_sessions',
  'runner_stats_preferences','account_deletion_requests','archived_personal_duel_times','runner_ranking_regions'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.'||tab) AND c.relrowsecurity)
     OR NOT EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=to_regclass('public.'||tab)
       AND p.polname='runnit_live_session' AND NOT p.polpermissive)
     OR has_table_privilege('anon','public.'||tab,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
     OR has_any_column_privilege('anon','public.'||tab,'SELECT,INSERT,UPDATE,REFERENCES') THEN
    RAISE EXCEPTION 'Protected table or grants mismatch: %',tab;
  END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
   AND schemaname='public' AND tablename='duels') THEN RAISE EXCEPTION 'Realtime table missing'; END IF;
 IF EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
   AND schemaname='public' AND tablename IN ('users','duel_results','ghost_runs',
   'ghost_run_sessions','runner_stats_preferences','account_deletion_requests',
   'archived_personal_duel_times','runner_ranking_regions'))
 THEN RAISE EXCEPTION 'Private application table in Realtime publication'; END IF;
 IF NOT public.runnit_test_erasure_gate() THEN RAISE EXCEPTION 'Erasure gate missing'; END IF;
 IF NOT has_table_privilege('service_role','public.runner_ranking_regions','SELECT') THEN RAISE EXCEPTION 'Operator cannot verify ranking membership'; END IF;
 IF has_function_privilege('anon','runnit_private.replay_beta_elo()','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.replay_beta_elo()','EXECUTE')
 OR has_function_privilege('anon','public.join_duel(uuid)','EXECUTE')
 OR has_function_privilege('anon','public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.runnit_test_erasure_gate()','EXECUTE')
 OR has_column_privilege('authenticated','public.users','location','SELECT')
 OR has_column_privilege('authenticated','public.duels','start_at','INSERT')
 OR has_table_privilege('authenticated','public.duel_results','INSERT,UPDATE,DELETE')
 OR has_any_column_privilege('authenticated','public.duel_results','INSERT,UPDATE')
 OR has_any_column_privilege('anon','public.duel_results','INSERT,UPDATE')
 OR has_any_column_privilege('anon','public.duels','UPDATE')
 OR has_table_privilege('authenticated','public.duels','UPDATE')
 OR NOT has_column_privilege('authenticated','public.duels','status','UPDATE')
 OR EXISTS (SELECT 1 FROM pg_attribute c
   WHERE c.attrelid='public.duels'::regclass AND c.attnum>0 AND NOT c.attisdropped
     AND c.attname<>'status'
     AND has_column_privilege('authenticated',c.attrelid,c.attnum,'UPDATE')) THEN
   RAISE EXCEPTION 'Unexpected application privilege';
 END IF;
END
$catalog$;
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
   ('runnit_session_private.has_live_session()',false,true),
   ('public.runnit_test_erasure_gate()',false,false)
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
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000011','alpha@example.invalid','{"display_name":"Alpha"}'),
 ('00000000-0000-4000-8000-000000000012','beta@example.invalid','{"display_name":"Beta"}'),
 ('00000000-0000-4000-8000-000000000013','third@example.invalid','{}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000011',NULL),
 ('10000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000012',NULL),
 ('10000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000013',NULL);
DO $profile$
BEGIN
 IF (SELECT count(*) FROM public.users)<>3 OR
    NOT EXISTS(SELECT 1 FROM public.users WHERE username='Runnit-Läufer') OR
    EXISTS(SELECT 1 FROM public.users WHERE leaderboard_opt_in) THEN
  RAISE EXCEPTION 'Fresh profile trigger or privacy default failed';
 END IF;
END
$profile$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000011',true);
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),ST_GeogFromText('SRID=4326;POINT(0 0)'),1,50,'open') RETURNING id AS duel_id \gset
SELECT set_config('test.duel',:'duel_id',true);
DO $column_writes$
BEGIN
 BEGIN
  UPDATE public.duels SET start_at=statement_timestamp() WHERE id=current_setting('test.duel')::uuid;
  RAISE EXCEPTION 'Client start clock update accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE public.duels SET host_ready=true WHERE id=current_setting('test.duel')::uuid;
  RAISE EXCEPTION 'Client ready update accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.duel_results(duel_id,user_id,time_ms) VALUES(current_setting('test.duel')::uuid,auth.uid(),6000);
  RAISE EXCEPTION 'Direct result insert accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$column_writes$;
DO $nearby$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.get_duels_nearby(0,0,1) WHERE id=current_setting('test.duel')::uuid) THEN
  RAISE EXCEPTION 'PostGIS nearby lookup failed';
 END IF;
END
$nearby$;
-- Positive control for the current nickname/consent update and goal upsert.
UPDATE public.users SET username='Alpha fixture',leaderboard_opt_in=true WHERE id=auth.uid();
INSERT INTO public.runner_stats_preferences(user_id,weekly_distance_goal_m) VALUES(auth.uid(),3000);
INSERT INTO public.runner_stats_preferences(user_id,weekly_distance_goal_m) VALUES(auth.uid(),5000)
 ON CONFLICT(user_id) DO UPDATE SET weekly_distance_goal_m=excluded.weekly_distance_goal_m;
DO $profile_owner$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND username='Alpha fixture' AND leaderboard_opt_in)
 OR NOT EXISTS(SELECT 1 FROM public.runner_stats_preferences WHERE user_id=auth.uid() AND weekly_distance_goal_m=5000)
 THEN RAISE EXCEPTION 'Legitimate profile or Stats write denied'; END IF;
 BEGIN
  PERFORM location FROM public.users WHERE id=auth.uid();
  RAISE EXCEPTION 'Private location read allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE public.users SET joined_at=now() WHERE id=auth.uid();
  RAISE EXCEPTION 'Server profile timestamp write allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.users(id,username) VALUES(auth.uid(),'Forbidden');
  RAISE EXCEPTION 'Direct profile creation allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$profile_owner$;
INSERT INTO public.account_deletion_requests(user_id) VALUES(auth.uid());
INSERT INTO public.runner_ranking_regions(user_id,country_code,city_id,city_name) VALUES(auth.uid(),'DE','osm:R:1','Fixture city');
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000012',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000012',true);
DO $privacy$
DECLARE affected integer;
BEGIN
 UPDATE public.users SET username='Forbidden' WHERE id='00000000-0000-4000-8000-000000000011';
 GET DIAGNOSTICS affected = ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'Outsider updated profile'; END IF;
 UPDATE public.runner_stats_preferences SET weekly_distance_goal_m=1000
   WHERE user_id='00000000-0000-4000-8000-000000000011';
 GET DIAGNOSTICS affected = ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'Outsider updated Stats goal'; END IF;
 BEGIN
  INSERT INTO public.runner_stats_preferences(user_id,weekly_distance_goal_m)
    VALUES('00000000-0000-4000-8000-000000000011',1000);
  RAISE EXCEPTION 'Outsider inserted Stats goal';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.runner_stats_preferences) OR EXISTS(SELECT 1 FROM public.account_deletion_requests) OR EXISTS(SELECT 1 FROM public.runner_ranking_regions) THEN
  RAISE EXCEPTION 'Cross-account private data exposed';
 END IF;
END
$privacy$;
SELECT public.join_duel(:'duel_id');
SELECT public.ready_for_duel(:'duel_id');
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000011',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000011',true);
SELECT public.ready_for_duel(:'duel_id');
DO $ready$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.duels WHERE id=current_setting('test.duel')::uuid
   AND host_ready AND challenger_ready AND start_at>statement_timestamp()) THEN
  RAISE EXCEPTION 'Combined readiness failed';
 END IF;
 BEGIN
  PERFORM public.submit_duel_result(current_setting('test.duel')::uuid,6000);
  RAISE EXCEPTION 'Premature result accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END
$ready$;
SELECT public.abort_duel(:'duel_id');
-- Positive control: normal host cancellation still uses status-only UPDATE.
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),ST_GeogFromText('SRID=4326;POINT(0 0)'),1,50,'open') RETURNING id AS cancel_id \gset
UPDATE public.duels SET status='cancelled' WHERE id=:'cancel_id';
SELECT set_config('test.cancel',:'cancel_id',true);
DO $cancel$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.duels WHERE id=current_setting('test.cancel')::uuid AND status='cancelled') THEN
  RAISE EXCEPTION 'Host cancellation no longer works';
 END IF;
END
$cancel$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='10000000-0000-4000-8000-000000000011';
SET LOCAL ROLE authenticated;
DO $stale$
BEGIN
 IF EXISTS(SELECT 1 FROM public.get_duels_nearby(0,0,1))
 OR EXISTS(SELECT 1 FROM public.duel_results)
 OR EXISTS(SELECT 1 FROM public.ghost_runs)
 OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 OR EXISTS(SELECT 1 FROM public.users) OR EXISTS(SELECT 1 FROM public.duels)
   OR EXISTS(SELECT 1 FROM public.runner_stats_preferences) OR EXISTS(SELECT 1 FROM public.account_deletion_requests) OR EXISTS(SELECT 1 FROM public.runner_ranking_regions) THEN
  RAISE EXCEPTION 'Revoked session still has access';
 END IF;
 BEGIN
  INSERT INTO public.runner_ranking_regions(user_id,country_code) VALUES(auth.uid(),'DE');
  RAISE EXCEPTION 'Revoked session wrote ranking membership';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$stale$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $public$
BEGIN
 IF EXISTS(SELECT 1 FROM public.list_beta_duel_leaderboard(50,10)) THEN
  RAISE EXCEPTION 'Unexpected public rank from aborted duel';
 END IF;
END
$public$;
RESET ROLE;
ROLLBACK;
\echo Fresh schema and combined release candidates passed
