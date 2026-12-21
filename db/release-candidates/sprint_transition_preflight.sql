-- 951 / sprint-60 transition. Single read-only operator snapshot (PostgreSQL 17).
-- Require postgres and the baseline public.duels table. Treat any error, unknown
-- schema or missing result as a failed check. Never interpret an RLS-filtered
-- result as evidence of an empty queue. Even expired but unreconciled lobbies
-- count. No user identifiers, locations, times, tokens or counts are returned.
-- No deployment authorization. Recheck under admission control at cutover.
-- Reconcile pending device submissions separately, including offline clients.
-- Test 951/new-client recovery, Realtime and availability to the same TestFlight
-- groups outside SQL. Legacy Solo/Ghost never claims a server training slot.
WITH roles AS (
 SELECT to_regrole('authenticated')::oid AS app, to_regrole('anon')::oid AS guest,
   current_user='postgres' AND NOT row_security_active('public.duels'::regclass)
   AND EXISTS(SELECT 1 FROM pg_class WHERE oid='public.duels'::regclass AND relkind='r') AS full_view
), races AS (
 SELECT
   count(*) FILTER(WHERE status='open' AND target_distance_m=75)=0 AS open_75_clear,
   count(*) FILTER(WHERE status='matched' AND target_distance_m=75)=0 AS matched_75_clear,
   count(*) FILTER(WHERE status='open' AND target_distance_m=60)=0 AS open_60_clear,
   count(*) FILTER(WHERE status='matched' AND target_distance_m=60)=0 AS matched_60_clear,
   count(*) FILTER(WHERE status IS NULL OR status NOT IN ('open','matched')
     OR target_distance_m IS NULL OR target_distance_m NOT IN (50,60,75,100))=0 AS active_domain_known
 FROM public.duels
 WHERE status IS NULL OR status NOT IN ('completed','cancelled','expired','abandoned')
), policies AS (
 SELECT c.relname,p.polname,p.polcmd,p.polpermissive,
   regexp_replace(pg_get_expr(p.polqual,p.polrelid),'[[:space:]]','','g') AS reading,
   regexp_replace(pg_get_expr(p.polwithcheck,p.polrelid),'[[:space:]]','','g') AS writing
 FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid CROSS JOIN roles r
 WHERE c.relnamespace=to_regnamespace('public') AND c.relkind='r' AND c.relrowsecurity
 AND p.polroles=ARRAY[r.app] AND c.relowner<>r.app
), guards AS (
 SELECT
   count(*) FILTER(WHERE relname IN ('users','duels','duel_results','ghost_runs','ghost_run_sessions',
    'runner_stats_preferences','account_deletion_requests','archived_personal_duel_times','runner_ranking_regions')
    AND polname='runnit_live_session' AND NOT polpermissive AND polcmd='*'
    AND reading='(SELECTrunnit_session_private.has_live_session()AShas_live_session)'
    AND writing=reading)=9 AS live_rls,
   count(*) FILTER(WHERE polname='runnit_active_distance' AND polcmd='a' AND NOT polpermissive
    AND writing=CASE relname
     WHEN 'duels' THEN '((target_distance_m=ANY(ARRAY[50,60,100]))AND((target_distance_m<>60)ORrunnit_session_private.supports_sprint_60())ANDrunnit_session_private.can_enter_duel())'
     WHEN 'ghost_run_sessions' THEN '(target_distance_m=ANY(ARRAY[50,60,100]))' END)=2 AS sprint_writes,
   count(*) FILTER(WHERE polname='runnit_compatible_read' AND polcmd='r' AND NOT polpermissive
    AND reading=CASE relname
     WHEN 'duels' THEN '((target_distance_mISDISTINCTFROM60)OR(status<>ALL(ARRAY[''open''::text,''matched''::text]))OR(SELECTrunnit_session_private.supports_sprint_60()ASsupports_sprint_60))'
     WHEN 'ghost_run_sessions' THEN '((target_distance_mISDISTINCTFROM60)OR(SELECTrunnit_session_private.supports_sprint_60()ASsupports_sprint_60))' END)=2 AS mixed_reads,
   count(*) FILTER(WHERE relname='private_courses' AND polname='read_own_courses' AND polcmd='r' AND polpermissive
    AND reading='((user_id=(SELECTauth.uid()ASuid))AND(SELECTrunnit_session_private.has_live_session()AShas_live_session))')=1 AS owner_read
 FROM policies
), expected(kind,signature,definer,app_exec,guest_exec,digest) AS (
 -- SHA-256 of UTF-8 pg_proc.prosrc for reviewed local candidates. No helper
 -- or RPC is called. A same-name stub or unexpected overload fails closed.
 VALUES
 ('session','runnit_session_private.has_live_session()',true,true,false,'f75b026a80ff0514d09994bcc7bb94567ca69f63eb2ea9143fde81959e420842'),
 ('header','runnit_session_private.supports_sprint_60()',false,true,false,'cb811d290849605b35bb2190260e732f0ae93e48509a91dd52a581103478efac'),
 ('entry','public.join_duel(uuid)',true,true,false,'724c9f529e914194774bb5951cdbd82b8d59c71ed529157e80c6b8aadb73a647'),
 ('entry','public.ready_for_duel(uuid)',true,true,false,'5a19bac27fdc68c8e697fd2459bbb8837943ee38c45bdf75186f3df68a2b2a06'),
 ('entry','public.abort_duel(uuid)',true,true,false,'1ccbc27ee89fe55ca5a5ac9d3b50890b46c4784482433d3e3fd02b622814983a'),
 ('slot','runnit_session_private.can_enter_duel()',true,true,false,'668d63899aefc2d3e4196aaf0897b72c31382a88f91e7fd9f4c314e4d6c5220f'),
 ('training','runnit_session_private.can_enter_duel()',true,true,false,'f857046685001914a85dc7d49c9fb64aa234f74151c23f3e85f029ae259f7a4d'),
 ('training','runnit_private.lock_race_actor()',false,false,false,'18b4b88b4eae840403f363c735a65a909b099afe216877fba1f740a9bbe5bc98'),
 ('training','public.route_training_slot(uuid,text,uuid,integer)',true,true,false,'19f3238e3ebb1305d79a1c5cb19f6cb3950d1a51ed2bd270deedc34c5f4386c5'),
 ('courses','runnit_private.course_meters(jsonb)',false,false,false,'9b550cd129e0850e6fc82bc933202d03cd5cf39518efb1644ec7b6ece21e60ef'),
 ('courses','runnit_private.lock_course_owner(uuid)',false,false,false,'466813a7d611014c128c7cc7ad2ed6d4cb3b6379b81941cfe89d33f0c9548f35'),
 ('courses','public.save_private_course(uuid,uuid,text,jsonb,uuid)',true,true,false,'f84bd45312407a1ef581b3209d1488ab0f1a85690173373489c51dcf7c54369b'),
 ('courses','public.delete_private_course(uuid,uuid)',true,true,false,'ed6bb2f0a446fc52c8fc9e9215d525e86b7d6b63939d2b807cdd4e12abf52ea2'),
 ('fresh','public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',true,true,false,'4b3be9507ffba6f033783e050e8790720192cdf48021a0c3c5a1796afc2e4243'),
 ('fresh','runnit_private.submit_duel_result_core(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',false,false,false,'ddbf72d614a9ce912c6eb2be06180eae5b2f9c49c0b3a79f2af519b78ca0b6f6'),
 ('fresh','runnit_private.beta_eligible_pairs()',false,false,false,'01c939ce16cb3fa495b23a79d372bb842aede028de7ac9dcdd5763971ceda409'),
 ('fresh','runnit_private.beta_record_scores(integer)',false,false,false,'95dd2005b7c03b54408b9cb391b92ae54fb16a68c53a8b631e80fd65e2868062'),
 ('fresh','public.list_beta_duel_leaderboard(integer,integer)',true,true,true,'6c2d0e4bdb89e374ae6820c3ed7964b1eecfd6844086e0b96fd178e58a161aa9'),
 ('fresh','public.list_beta_runnit_records(text,integer,integer)',true,true,true,'65f8e11bc9731ffba72e7ed088180ab544ad9d0917540cb4fab0d3122fe03915'),
 ('fresh','public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)',true,true,true,'ef8605237d606c4ef59a57bc3e926190b265cbe4ff147a5197fa60df7fa92d49'),
 ('fresh','runnit_private.replay_beta_elo()',false,false,false,'8d014900c03241c887eccee1eb27c13d377f9d864f7340b002d76f6fa0dcd291'),
 ('fresh','runnit_private.validate_ranking_scope(text,text,text)',false,false,false,'232e6ada5ca8e810c5f894dcec63db20df6129a7fdf8c3f0f886a811087018bd'),
 ('fresh','public.list_beta_runnit_elo(integer)',true,true,true,'e9dce5f322a71a229ec282cca9bbe977da8a208c17aa9ec658f3bf96fcf7dbf0'),
 ('fresh','public.list_beta_runnit_regional_elo(integer,text,text,text)',true,true,true,'8db4aea1f8fa4abbaffd4b35fd1018efd3437d4bcf58894d6ff697eff57b37be'),
 ('capability','public.runnit_sprint_capability()',false,true,true,'f812a05116787f6250401aec1c741dae58319499dc794ab6799af131c6c57807'),
 -- Pin the full upgraded inline finish, including session and first-write guards.
 -- Reverse only the three active distances in the five readers. A four-distance
 -- reader would contaminate rankings even if the UI hid its retired tab.
 ('inline','public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',true,true,false,'10e1dfe04d7cc5f8abe77b18f30de5819f43c3bfb9fd92abe3e66db3de54b74a'),
 ('inline','public.list_beta_duel_leaderboard(integer,integer)',true,true,true,'57f166517a8d6504c6979b77d33adf5b2f44756d8b595934a38eb8691beddb48'),
 ('inline','public.list_beta_runnit_records(text,integer,integer)',true,true,true,'c67f56b6c99c6435b09023d1bce90788634eec9233f466e0502ebde7d799e3f2'),
 ('inline','public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)',true,true,true,'17b02217826acf2f7ff85132865f65d97bb4ddee50d9d4e24390533ccb7bd4d8'),
 ('inline','public.list_beta_runnit_elo(integer)',true,true,true,'3710b036d8867eb78f152c0867841691794d7476ecd8b0a73e87eee33c700b4f'),
 ('inline','public.list_beta_runnit_regional_elo(integer,text,text,text)',true,true,true,'947fd2e935f72bdbbb87f50986cc4549815a6c3ea1beff4626530a0426477c1b')
), checked AS (
 SELECT kind, bool_and((
   p.prokind='f' AND p.prosecdef=e.definer AND p.proowner=to_regrole('postgres')
   AND has_function_privilege(r.app,p.oid,'EXECUTE')=app_exec
   AND has_function_privilege(r.guest,p.oid,'EXECUTE')=guest_exec
   AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0)
   AND NOT EXISTS(SELECT 1 FROM pg_proc q WHERE q.pronamespace=p.pronamespace AND q.proname=p.proname AND q.oid<>p.oid)
   AND (kind NOT IN ('slot','training','entry') OR p.provolatile='v')
   AND (kind<>'capability' OR (p.provolatile='s' AND p.prorettype='text'::regtype AND NOT p.proretset
     AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='sql')
     AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE a.grantee<>p.proowner AND (a.grantee NOT IN (r.app,r.guest) OR a.is_grantable))))
   AND (p.proname<>'submit_duel_result' OR p.provolatile='v')
   -- The fresh schema forwards nullable arguments to two private helpers.
   AND (NOT p.proisstrict OR p.proname NOT IN ('submit_duel_result','list_beta_duel_leaderboard',
     'list_beta_runnit_regional_records','list_beta_runnit_regional_elo',
     'submit_duel_result_core','validate_ranking_scope'))
   AND (kind='inline' OR p.proconfig=CASE WHEN kind='entry' THEN ARRAY['search_path=pg_catalog, public'] ELSE ARRAY['search_path=pg_catalog'] END)
   AND encode(sha256(convert_to(CASE WHEN kind<>'inline' OR p.proname='submit_duel_result' THEN p.prosrc
     WHEN cardinality(string_to_array(p.prosrc,'(50, 60, 100)'))=1+x.spaced_count
      -- Only the distance leaderboard repeats the compact list. Both
      -- record RPCs have a second, spaced list. Elo has no distance input.
      AND cardinality(string_to_array(p.prosrc,'(50,60,100)'))=
       CASE WHEN e.signature='public.list_beta_duel_leaderboard(integer,integer)' THEN 3 ELSE 2 END
     THEN replace(replace(p.prosrc,'(50, 60, 100)','(50, 75, 100)'),'(50,60,100)','(50,75,100)') END,'UTF8')),'hex')=digest
 ) IS TRUE) AS ok
 FROM expected e CROSS JOIN roles r LEFT JOIN pg_proc p ON p.oid=to_regprocedure(e.signature)
 CROSS JOIN LATERAL (VALUES (CASE WHEN split_part(e.signature,'(',1) IN
   ('public.list_beta_runnit_records','public.list_beta_runnit_regional_records') THEN 1 ELSE 0 END)) x(spaced_count)
 GROUP BY kind
), duel_acl AS (
 -- Duel client contract. Also used under the upgrade lock.
 -- Same effective table and column allowlist as verify_installed_acl.sql.
 -- Include inherited PUBLIC grants, extra columns and the anonymous role.
 SELECT (has_table_privilege(r.app,d.id,'SELECT')
   AND NOT has_table_privilege(r.app,d.id,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   AND NOT has_any_column_privilege(r.app,d.id,'SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION')
   AND NOT has_table_privilege(r.guest,d.id,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   AND NOT has_any_column_privilege(r.guest,d.id,'SELECT,INSERT,UPDATE,REFERENCES')
   AND (SELECT count(*) FILTER(WHERE attname IN ('host_user_id','location','max_distance_km','target_distance_m','status'))=5
     AND bool_and((has_column_privilege(r.app,d.id,attnum,'SELECT')
       AND NOT has_column_privilege(r.app,d.id,attnum,'REFERENCES')
       AND has_column_privilege(r.app,d.id,attnum,'INSERT')=
         (attname IN ('host_user_id','location','max_distance_km','target_distance_m','status'))
       AND has_column_privilege(r.app,d.id,attnum,'UPDATE')=(attname='status')) IS TRUE)
     FROM pg_attribute WHERE attrelid=d.id AND attnum>0 AND NOT attisdropped)
 ) IS TRUE AS duel_client_acl
 FROM roles r CROSS JOIN (SELECT 'public.duels'::regclass::oid AS id) d
 -- End duel client contract.
), training_acl AS (
 -- Training write contract. Also used under the upgrade lock.
 SELECT (NOT has_table_privilege('authenticated',g.id,'INSERT')
   AND has_table_privilege('authenticated',g.id,'SELECT')
   AND has_table_privilege('authenticated',g.id,'DELETE')
   AND NOT has_table_privilege('authenticated',g.id,'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN,DELETE WITH GRANT OPTION')
   AND NOT has_any_column_privilege('authenticated',g.id,'UPDATE,REFERENCES,SELECT WITH GRANT OPTION')
   AND NOT has_table_privilege('anon',g.id,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   AND NOT has_any_column_privilege('anon',g.id,'SELECT,INSERT,UPDATE,REFERENCES')
   AND (SELECT count(*) FILTER (WHERE attname='created_at' AND atttypid='timestamptz'::regtype
                                  AND attnotnull AND atthasdef
          AND EXISTS(SELECT 1 FROM pg_attrdef ad WHERE ad.adrelid=g.id AND ad.adnum=attnum
            AND pg_get_expr(ad.adbin,ad.adrelid)='now()'))=1
        AND count(*) FILTER (WHERE attname=ANY(g.required))=cardinality(g.required)
        AND bool_and((has_column_privilege('authenticated',g.id,attnum,'INSERT') =
          (attname=ANY(g.required) OR attname='max_accel_mps2')
          AND NOT has_column_privilege('authenticated',g.id,attnum,'INSERT WITH GRANT OPTION')) IS TRUE)
     FROM pg_attribute WHERE attrelid=g.id AND attnum>0 AND NOT attisdropped)
 ) IS TRUE AS training_writes
 FROM (SELECT 'public.ghost_run_sessions'::regclass::oid AS id,
   ARRAY['id','user_id','target_distance_m','run_state','elapsed_ms','observed_distance_m',
    'steps_count','gps_accepted','gps_rejected','motion_samples','motion_gaps','max_speed_mps',
    'motion_permission','interrupted','source']::name[] AS required) g
 -- End training write contract.
), private_tables AS (
 SELECT c.oid,c.relname FROM pg_class c CROSS JOIN roles r
 WHERE c.relnamespace=to_regnamespace('runnit_private') AND c.relkind='r' AND c.relrowsecurity
 AND c.relname IN ('course_keys','route_training_slots')
 AND NOT has_schema_privilege(r.app,c.relnamespace,'USAGE,CREATE')
 AND NOT has_schema_privilege(r.guest,c.relnamespace,'USAGE,CREATE')
 AND NOT EXISTS(SELECT 1 FROM pg_publication_tables p WHERE p.pubname='supabase_realtime'
    AND p.schemaname='runnit_private' AND p.tablename=c.relname)
 AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY[r.app,r.guest]) role_id WHERE
    has_table_privilege(role_id,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
    OR has_any_column_privilege(role_id,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
), checks AS (
 SELECT
   full_view AND active_domain_known AS trusted_active_snapshot,
   full_view AND active_domain_known AND open_75_clear AS no_open_75,
   full_view AND active_domain_known AND matched_75_clear AS no_matched_75,
   full_view AND active_domain_known AND open_60_clear AS no_open_60,
   full_view AND active_domain_known AND matched_60_clear AS no_matched_60,
   (live_rls AND (SELECT ok FROM checked WHERE kind='session')
    AND (SELECT count(*) FROM pg_roles WHERE oid IN (r.app,r.guest) AND NOT rolbypassrls AND NOT rolsuper)=2
    AND NOT has_schema_privilege(r.guest,to_regnamespace('runnit_session_private'),'USAGE,CREATE')
    AND has_schema_privilege(r.app,to_regnamespace('runnit_session_private'),'USAGE')
    AND NOT has_schema_privilege(r.app,to_regnamespace('runnit_session_private'),'CREATE')
    AND (SELECT count(*) FROM pg_attribute WHERE attrelid=to_regclass('auth.sessions') AND NOT attisdropped
      AND ((attname IN ('id','user_id') AND atttypid='uuid'::regtype) OR (attname='not_after' AND atttypid='timestamptz'::regtype)))=3
   ) IS TRUE AS live_session_rls,
   EXISTS(SELECT 1 FROM pg_constraint k WHERE k.conrelid=to_regclass('public.ghost_run_sessions')
     AND k.conname='ghost_run_sessions_target_distance_m_check' AND k.contype='c' AND k.convalidated
     AND regexp_replace(pg_get_expr(k.conbin,k.conrelid),'[[:space:]]','','g')='(target_distance_m=ANY(ARRAY[50,60,75,100]))') AS ghost_history_domain,
   sprint_writes AND (SELECT training_writes FROM training_acl) AS active_distance_policies,
   mixed_reads AND (SELECT ok FROM checked WHERE kind='header') AS build_951_read_guards,
   ((SELECT ok FROM checked WHERE kind='fresh') OR
    ((SELECT ok FROM checked WHERE kind='inline') AND (SELECT ok FROM checked WHERE kind='capability'))
   ) IS TRUE AS distance_result_and_ranking_rpcs,
   (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid='public.duels'::regclass
     AND NOT t.tgisinternal AND t.tgenabled IN ('O','A') AND t.tgqual IS NULL
     AND t.tgnargs=0 AND cardinality(t.tgattr)=0
     AND (t.tgname,t.tgfoid,t.tgtype) IN (
       ('guard_duel_cancellation',to_regprocedure('public.guard_duel_cancellation()'),19),
       ('runnit_duel_lifecycle_guard',to_regprocedure('public.runnit_duel_lifecycle_guard()'),23)))=2
    AND EXISTS(SELECT 1 FROM pg_index i WHERE i.indexrelid=to_regclass('public.duels_one_inflight_host_uidx')
     AND i.indrelid='public.duels'::regclass AND i.indisvalid AND i.indisunique AND i.indisready
     AND pg_get_indexdef(i.indexrelid)='CREATE UNIQUE INDEX duels_one_inflight_host_uidx ON public.duels USING btree (host_user_id) WHERE ((host_user_id IS NOT NULL) AND (status = ANY (ARRAY[''open''::text, ''matched''::text])))') AS duel_lifecycle,
   (SELECT duel_client_acl FROM duel_acl) AS duel_client_acl,
   -- Join and Ready need existing row-lock privileges in the definer
   -- context. A passing catalog check must never require a new app grant.
   ((SELECT ok FROM checked WHERE kind='entry')
    AND has_any_column_privilege(to_regrole('postgres'),to_regclass('auth.sessions'),'UPDATE')
    AND has_any_column_privilege(to_regrole('postgres'),to_regclass('public.users'),'UPDATE')
   ) IS TRUE AS entry_and_abort_rpcs,
   (SELECT ok FROM checked WHERE kind='slot') AS original_duel_lock,
   (SELECT ok FROM checked WHERE kind='training') AND EXISTS(
     SELECT 1 FROM private_tables t JOIN pg_attribute a ON a.attrelid=t.oid JOIN pg_index i ON i.indrelid=t.oid
     WHERE t.relname='route_training_slots' AND a.attname='user_id' AND a.atttypid='uuid'::regtype
     AND a.attnotnull AND NOT a.attisdropped AND i.indnkeyatts=1 AND i.indkey[0]=a.attnum
     AND i.indisunique AND i.indisvalid AND i.indisready AND i.indimmediate
     AND i.indpred IS NULL AND i.indexprs IS NULL
   ) AS shared_training_lock,
   (owner_read AND (SELECT ok FROM checked WHERE kind='courses')
    AND EXISTS(SELECT 1 FROM private_tables WHERE relname='course_keys')
    AND (SELECT count(*) FROM pg_policy WHERE polrelid=to_regclass('public.private_courses'))=1
    AND has_table_privilege(r.app,to_regclass('public.private_courses'),'SELECT')
    AND NOT has_any_column_privilege(r.guest,to_regclass('public.private_courses'),'SELECT')
    AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY[r.app,r.guest]) role_id WHERE
     has_table_privilege(role_id,to_regclass('public.private_courses'),'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
     OR has_any_column_privilege(role_id,to_regclass('public.private_courses'),'INSERT,UPDATE,REFERENCES'))
    AND NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND tablename IN ('private_courses','course_keys'))
   ) IS TRUE AS private_course_catalog
 FROM roles r CROSS JOIN races CROSS JOIN guards
)
SELECT trusted_active_snapshot,no_open_75,no_matched_75,no_open_60,no_matched_60,
 live_session_rls,ghost_history_domain,active_distance_policies,build_951_read_guards,distance_result_and_ranking_rpcs,
 duel_lifecycle,duel_client_acl,entry_and_abort_rpcs,
 live_session_rls AND active_distance_policies AND build_951_read_guards AND duel_lifecycle AND duel_client_acl AND entry_and_abort_rpcs
    AND (original_duel_lock OR shared_training_lock) AS duel_slot_guards,
 live_session_rls AND active_distance_policies AND build_951_read_guards AND duel_lifecycle AND duel_client_acl AND entry_and_abort_rpcs
    AND shared_training_lock AS training_slot_guards,
 live_session_rls AND private_course_catalog AS private_courses
FROM checks;
