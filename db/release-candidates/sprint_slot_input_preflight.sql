-- Legacy 951 input to build-sprint-slot-upgrade.py, PostgreSQL 17 only.
-- One catalog snapshot. Require one row and every boolean true. Any error,
-- missing result or failed check means stop. No application function calls.
-- This does not test exclusive lock acquisition, the explicit transaction
-- marker, write success, active races, device submissions or release approval.
-- The actual guarded upgrade repeats its checks under lock.
WITH expected(signature,hash,occurrences) AS (
 VALUES
   ('runnit_session_private.has_live_session()','f75b026a80ff0514d09994bcc7bb94567ca69f63eb2ea9143fde81959e420842',0),
   ('public.join_duel(uuid)','2c9adc111e911d5f676c35abb1756a081bd4fdb67c98a835889398209efb0ed5',0),
   ('public.ready_for_duel(uuid)','14bf55172ec45f3cc68b2b9a0e92e4312f0b491ce2182d9ee43353a1fdb9105f',0),
   ('public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)','143db5872dc16b5d499d760e496bbdac345f537acfa4ea55b143354983c0198c',1),
   ('public.list_beta_duel_leaderboard(integer,integer)','57f166517a8d6504c6979b77d33adf5b2f44756d8b595934a38eb8691beddb48',2),
   ('public.list_beta_runnit_records(text,integer,integer)','c67f56b6c99c6435b09023d1bce90788634eec9233f466e0502ebde7d799e3f2',2),
   ('public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)','17b02217826acf2f7ff85132865f65d97bb4ddee50d9d4e24390533ccb7bd4d8',2),
   ('public.list_beta_runnit_elo(integer)','3710b036d8867eb78f152c0867841691794d7476ecd8b0a73e87eee33c700b4f',1),
   ('public.list_beta_runnit_regional_elo(integer,text,text,text)','947fd2e935f72bdbbb87f50986cc4549815a6c3ea1beff4626530a0426477c1b',1)
), roles AS (
 SELECT pg_catalog.to_regrole('authenticated')::oid AS app,pg_catalog.to_regrole('anon')::oid AS guest,
        pg_catalog.to_regnamespace('runnit_session_private')::oid AS session_schema
), checked AS (
 SELECT pg_catalog.split_part(pg_catalog.split_part(e.signature,'(',1),'.',2) AS rpc,
   CASE WHEN p.prokind='f' AND p.prosecdef
    -- STRICT skips the body for optional sensor, distance or region inputs.
    AND (NOT p.proisstrict OR p.proname NOT IN ('submit_duel_result','list_beta_duel_leaderboard',
      'list_beta_runnit_regional_records','list_beta_runnit_regional_elo'))
    AND (pg_catalog.split_part(e.signature,'(',1)<>'public.submit_duel_result' OR p.provolatile='v')
    AND p.proowner=current_user::regrole AND p.prolang=(SELECT oid FROM pg_catalog.pg_language WHERE lanname='plpgsql')
    AND (SELECT pg_catalog.count(*) FROM pg_catalog.pg_proc other WHERE other.pronamespace=p.pronamespace AND other.proname=p.proname)=1
    AND NOT EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a WHERE a.grantee=0)
    AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex')=e.hash
    AND r.app IS NOT NULL AND r.guest IS NOT NULL
    AND pg_catalog.has_function_privilege(r.guest,p.oid,'EXECUTE')=pg_catalog.starts_with(e.signature,'public.list_beta_')
    AND pg_catalog.has_function_privilege(r.app,p.oid,'EXECUTE')
   THEN CASE WHEN e.occurrences=0 THEN true ELSE
    pg_catalog.cardinality(pg_catalog.string_to_array(p.prosrc,'(50, 75, 100)'))=1+spacing.spaced_count
    AND pg_catalog.cardinality(pg_catalog.string_to_array(p.prosrc,'(50,75,100)'))=1+e.occurrences-spacing.spaced_count
    AND pg_catalog.cardinality(pg_catalog.string_to_array(pg_catalog.pg_get_functiondef(p.oid),p.prosrc))=2
   END ELSE false END IS TRUE AS ok
 FROM expected e CROSS JOIN roles r
 CROSS JOIN LATERAL (VALUES (CASE WHEN pg_catalog.split_part(e.signature,'(',1) IN
     ('public.list_beta_runnit_records','public.list_beta_runnit_regional_records') THEN 1 ELSE 0 END)) spacing(spaced_count)
 LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure(e.signature)
), session_tables AS (
 SELECT pg_catalog.to_regclass('public.'||tab) AS id
 FROM pg_catalog.unnest(ARRAY['users','duels','duel_results','ghost_runs','ghost_run_sessions',
  'runner_stats_preferences','account_deletion_requests','archived_personal_duel_times','runner_ranking_regions']) AS tabs(tab)
), duel_acl AS (
 -- Only the two direct, non-delegable 951 table grants can be narrowed.
 -- Inherited rights could survive revocation. Check them independently.
 SELECT (pg_catalog.has_table_privilege(r.app,d.id,'SELECT')
   AND NOT pg_catalog.has_table_privilege(r.app,d.id,'INSERT,UPDATE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN,DELETE WITH GRANT OPTION')
   AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c CROSS JOIN LATERAL pg_catalog.aclexplode(c.relacl) a
     WHERE c.oid=d.id AND a.privilege_type='DELETE' AND a.grantee<>r.app
       AND CASE WHEN a.grantee=0 THEN true ELSE pg_catalog.pg_has_role(r.app,a.grantee,'USAGE') END)
   AND NOT pg_catalog.has_any_column_privilege(r.app,d.id,'SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION')
   AND NOT pg_catalog.has_table_privilege(r.guest,d.id,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   AND NOT pg_catalog.has_any_column_privilege(r.guest,d.id,'SELECT,INSERT,UPDATE,REFERENCES')
   AND (SELECT pg_catalog.count(*) FILTER(WHERE attname IN ('host_user_id','location','max_distance_km','target_distance_m','status'))=5
     AND pg_catalog.bool_and((pg_catalog.has_column_privilege(r.app,d.id,attnum,'SELECT')
       AND NOT pg_catalog.has_column_privilege(r.app,d.id,attnum,'REFERENCES')
       AND pg_catalog.has_column_privilege(r.app,d.id,attnum,'INSERT')=
         (attname IN ('host_user_id','location','max_distance_km','target_distance_m','status'))
       AND pg_catalog.has_column_privilege(r.app,d.id,attnum,'UPDATE')=(attname='status')) IS TRUE)
     FROM pg_catalog.pg_attribute WHERE attrelid=d.id AND attnum>0 AND NOT attisdropped)
 ) IS TRUE AS duel_client_acl
 FROM roles r CROSS JOIN (SELECT 'public.duels'::regclass::oid AS id) d
), training_acl AS (
 SELECT (NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c CROSS JOIN LATERAL pg_catalog.aclexplode(c.relacl) a
     WHERE c.oid=g.id AND a.privilege_type='INSERT' AND a.grantee<>r.app
       AND CASE WHEN a.grantee=0 THEN true ELSE pg_catalog.pg_has_role(r.app,a.grantee,'USAGE') END)
   AND pg_catalog.has_table_privilege('authenticated',g.id,'SELECT')
   AND pg_catalog.has_table_privilege('authenticated',g.id,'DELETE')
   AND NOT pg_catalog.has_table_privilege('authenticated',g.id,'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN,DELETE WITH GRANT OPTION')
   AND NOT pg_catalog.has_any_column_privilege('authenticated',g.id,'UPDATE,REFERENCES,SELECT WITH GRANT OPTION')
   AND NOT pg_catalog.has_table_privilege('anon',g.id,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   AND NOT pg_catalog.has_any_column_privilege('anon',g.id,'SELECT,INSERT,UPDATE,REFERENCES')
   AND (SELECT pg_catalog.count(*) FILTER (WHERE attname='created_at' AND atttypid='timestamptz'::regtype
                                  AND attnotnull AND atthasdef
          AND EXISTS(SELECT 1 FROM pg_catalog.pg_attrdef ad WHERE ad.adrelid=g.id AND ad.adnum=attnum
            AND pg_catalog.pg_get_expr(ad.adbin,ad.adrelid)='now()'))=1
        AND pg_catalog.count(*) FILTER (WHERE attname=ANY(g.required))=pg_catalog.cardinality(g.required)
        AND pg_catalog.bool_and((CASE WHEN pg_catalog.has_table_privilege(r.app,g.id,'INSERT') THEN
          -- A table grant masks column drift, including inherited timestamp access.
          NOT EXISTS (SELECT 1 FROM pg_catalog.aclexplode(attacl) a WHERE a.privilege_type='INSERT'
            AND CASE WHEN a.grantee=0 THEN true ELSE pg_catalog.pg_has_role(r.app,a.grantee,'USAGE') END)
          ELSE pg_catalog.has_column_privilege(r.app,g.id,attnum,'INSERT') =
            (attname=ANY(g.required) OR attname='max_accel_mps2') END
          AND NOT pg_catalog.has_column_privilege('authenticated',g.id,attnum,'INSERT WITH GRANT OPTION')) IS TRUE)
     FROM pg_catalog.pg_attribute WHERE attrelid=g.id AND attnum>0 AND NOT attisdropped)
 ) IS TRUE AS training_writes
 FROM roles r CROSS JOIN (SELECT 'public.ghost_run_sessions'::regclass::oid AS id,
   ARRAY['id','user_id','target_distance_m','run_state','elapsed_ms','observed_distance_m',
    'steps_count','gps_accepted','gps_rejected','motion_samples','motion_gaps','max_speed_mps',
    'motion_permission','interrupted','source']::name[] AS required) g
)
SELECT
 (current_user='postgres' AND pg_catalog.current_setting('transaction_isolation')='read committed'
   AND pg_catalog.has_any_column_privilege(current_user,pg_catalog.to_regclass('auth.sessions'),'UPDATE')
   AND pg_catalog.has_any_column_privilege(current_user,pg_catalog.to_regclass('public.users'),'UPDATE')) IS TRUE AS operator_context,
 (r.app IS NOT NULL AND r.guest IS NOT NULL AND r.session_schema IS NOT NULL
   AND NOT pg_catalog.has_schema_privilege(r.guest,r.session_schema,'USAGE')
   AND pg_catalog.has_schema_privilege(r.app,r.session_schema,'USAGE')
   AND NOT pg_catalog.has_schema_privilege(r.app,r.session_schema,'CREATE')
   AND (SELECT duel_client_acl FROM duel_acl)
   AND (SELECT training_writes FROM training_acl)) IS TRUE AS session_schema_acl,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc WHERE
           (pronamespace=r.session_schema AND proname IN ('supports_sprint_60','can_enter_duel'))
           OR (pronamespace=pg_catalog.to_regnamespace('public') AND proname='runnit_sprint_capability')) AS no_slot_helpers,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc WHERE pronamespace IN (pg_catalog.to_regnamespace('runnit_private'),pg_catalog.to_regnamespace('public'))
           AND proname IN ('submit_duel_result_core','beta_eligible_pairs','beta_record_scores')) AS inline_baseline,
 NOT EXISTS(SELECT 1 FROM pg_catalog.pg_policy WHERE polrelid IN (pg_catalog.to_regclass('public.duels'),pg_catalog.to_regclass('public.ghost_run_sessions'))
           AND polname IN ('runnit_active_distance','runnit_compatible_read')) AS no_distance_policies,
 EXISTS(SELECT 1 FROM pg_catalog.pg_constraint c
   WHERE c.conrelid=pg_catalog.to_regclass('public.ghost_run_sessions') AND c.contype='c' AND c.convalidated
   AND c.conname='ghost_run_sessions_target_distance_m_check'
   AND pg_catalog.regexp_replace(pg_catalog.pg_get_expr(c.conbin,c.conrelid),'[[:space:]]','','g')
     ='(target_distance_m=ANY(ARRAY[50,75,100]))') AS ghost_history_domain,
 (SELECT pg_catalog.count(*) FROM pg_catalog.pg_trigger t WHERE t.tgrelid=pg_catalog.to_regclass('public.duels')
     AND NOT t.tgisinternal AND t.tgenabled IN ('O','A') AND t.tgqual IS NULL
     AND t.tgnargs=0 AND pg_catalog.cardinality(t.tgattr)=0
     AND (t.tgname,t.tgfoid,t.tgtype) IN (
      ('guard_duel_cancellation',pg_catalog.to_regprocedure('public.guard_duel_cancellation()'),19),
      ('runnit_duel_lifecycle_guard',pg_catalog.to_regprocedure('public.runnit_duel_lifecycle_guard()'),23)))=2 AS duel_triggers,
 EXISTS(SELECT 1 FROM pg_catalog.pg_index i WHERE i.indrelid=pg_catalog.to_regclass('public.duels')
     AND i.indexrelid=pg_catalog.to_regclass('public.duels_one_inflight_host_uidx') AND i.indisvalid AND i.indisunique AND i.indisready
     AND pg_catalog.pg_get_indexdef(i.indexrelid)='CREATE UNIQUE INDEX duels_one_inflight_host_uidx ON public.duels USING btree (host_user_id) WHERE ((host_user_id IS NOT NULL) AND (status = ANY (ARRAY[''open''::text, ''matched''::text])))') AS inflight_host_index,
 (SELECT pg_catalog.count(*) FROM pg_catalog.pg_roles
     WHERE rolname IN ('anon','authenticated') AND NOT rolsuper AND NOT rolbypassrls)=2
 AND (SELECT pg_catalog.count(*) FROM session_tables s JOIN pg_catalog.pg_class c ON c.oid=s.id
   JOIN pg_catalog.pg_policy p ON p.polrelid=s.id WHERE c.relrowsecurity
       AND p.polname='runnit_live_session' AND NOT p.polpermissive
       AND p.polcmd='*' AND p.polroles=ARRAY[r.app]
       AND pg_catalog.regexp_replace(pg_catalog.pg_get_expr(p.polqual,p.polrelid),'[[:space:]]','','g')
         ='(SELECTrunnit_session_private.has_live_session()AShas_live_session)'
       AND pg_catalog.regexp_replace(pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid),'[[:space:]]','','g')
         ='(SELECTrunnit_session_private.has_live_session()AShas_live_session)')=9 AS live_session_rls,
 EXISTS(SELECT 1 FROM checked WHERE rpc='has_live_session' AND ok) AS has_live_session,
 EXISTS(SELECT 1 FROM checked WHERE rpc='join_duel' AND ok) AS join_duel,
 EXISTS(SELECT 1 FROM checked WHERE rpc='ready_for_duel' AND ok) AS ready_for_duel,
 EXISTS(SELECT 1 FROM checked WHERE rpc='submit_duel_result' AND ok) AS submit_duel_result,
 EXISTS(SELECT 1 FROM checked WHERE rpc='list_beta_duel_leaderboard' AND ok) AS list_beta_duel_leaderboard,
 EXISTS(SELECT 1 FROM checked WHERE rpc='list_beta_runnit_records' AND ok) AS list_beta_runnit_records,
 EXISTS(SELECT 1 FROM checked WHERE rpc='list_beta_runnit_regional_records' AND ok) AS list_beta_runnit_regional_records,
 EXISTS(SELECT 1 FROM checked WHERE rpc='list_beta_runnit_elo' AND ok) AS list_beta_runnit_elo,
 EXISTS(SELECT 1 FROM checked WHERE rpc='list_beta_runnit_regional_elo' AND ok) AS list_beta_runnit_regional_elo
FROM roles r;
