-- Read-only Street API contract inventory, PostgreSQL 17. Catalogs only.
-- No calls to application functions or reads of account or moderation rows.
-- A passing signature does not establish behavior, policy activation,
-- PostgREST schema refresh, device readiness or authorization to deploy.
-- Exact UTF-8 bodies from the reviewed final definitions. For messages
-- and crews, also pin the earlier implementation moved behind the gate.
WITH expected(fn, signature, arguments, result_type, defaults, body_hash, delegate_hash) AS (
 VALUES
  ('save_private_course', '(uuid,uuid,text,jsonb,uuid)',
    '{p_user_id,p_id,p_name,p_points,p_parent_id}'::text[], 'uuid'::regtype, 1,
    'f84bd45312407a1ef581b3209d1488ab0f1a85690173373489c51dcf7c54369b', NULL),
  ('delete_private_course', '(uuid,uuid)',
    '{p_user_id,p_id}'::text[], 'boolean'::regtype, 0,
    'ed6bb2f0a446fc52c8fc9e9215d525e86b7d6b63939d2b807cdd4e12abf52ea2', NULL),
  ('shared_courses', '(text,uuid,uuid)',
    '{p_action,p_id,p_course}'::text[], 'jsonb'::regtype, 2,
    'f0afcca9d7f080c9e063f7b275b440b5bc9329e2d53caa45f6156b7be20723e7', NULL),
  ('route_training_slot', '(uuid,text,uuid,integer)',
    '{p_user_id,p_action,p_attempt_id,p_generation}'::text[], 'jsonb'::regtype, 0,
    '19f3238e3ebb1305d79a1c5cb19f6cb3950d1a51ed2bd270deedc34c5f4386c5', NULL),
  ('rival_contacts', '(uuid,text,uuid,uuid)',
    '{p_user_id,p_action,p_peer_id,p_version}'::text[], 'jsonb'::regtype, 0,
    'a0d7eae4a79b566334f5bb67b9fca852d0130e108bbadb7f44551db605d5efab', NULL),
  ('rival_messages', '(uuid,text,uuid,uuid,uuid,text,bigint)',
    '{p_user_id,p_action,p_peer_id,p_version,p_client_id,p_text,p_before}'::text[], 'jsonb'::regtype, 0,
    'dbe4c7f578201269ea4a4d69fca7ca29a52157fd5ce0e97c3be976eecc583f22', '0e4b39b182f9bf0ce938571fa7cd6422564e520dae3af34726d8187c83d0a04b'),
  ('rival_reporting_available', '()',
    '{}'::text[], 'boolean'::regtype, 0,
    '8e1b4161a57e5115fc1b649922bf25f7df83704b68f76d275a846743133f4ffd', NULL),
  ('report_rival_message', '(uuid,uuid,uuid,text)',
    '{p_rival_id,p_revision,p_message_id,p_reason}'::text[], 'boolean'::regtype, 0,
    'b7c359fe253ac8c933db7ee9b8631f6143b57dd5fb020e75e4ab1a0ec1a7d4aa', NULL),
  ('rival_duel_plans', '(uuid,text,uuid,uuid,uuid,uuid,integer,bigint[],bigint)',
    '{p_user_id,p_action,p_peer_id,p_version,p_plan_id,p_revision,p_distance,p_slots,p_slot}'::text[], 'jsonb'::regtype, 0,
    '08c7258cdf036bda5b1868657b8e5ac7f2fa563daa908001e56ccf99801a8770', NULL),
  ('rival_duel_start', '(uuid,text,uuid,uuid,uuid,uuid,uuid,integer)',
    '{p_user_id,p_action,p_peer_id,p_version,p_plan_id,p_revision,p_attempt_id,p_generation}'::text[], 'jsonb'::regtype, 0,
    'd7eafbc55512dbc8876e1d372dccc73665bdc2373dc98aa73229f1033c76ef7f', NULL),
  ('rival_inbox', '(uuid,text,uuid,uuid,bigint)',
    '{p_user_id,p_action,p_peer_id,p_version,p_through}'::text[], 'jsonb'::regtype, 0,
    'a61807b8453d84c9c4c9be7c184876ebc5a1e1a0aa4b9a0376bedbb32d12f915', NULL),
  ('rival_calendar', '(uuid)',
    '{p_user_id}'::text[], 'jsonb'::regtype, 0,
    '7491e6fe524b4ab9f80b0f484353c164699333087cafa9adf9031c65b3a3205b', NULL),
  ('rival_crews', '(uuid,text,uuid,uuid,text,uuid,uuid)',
    '{p_user_id,p_action,p_crew_id,p_revision,p_title,p_peer_id,p_version}'::text[], 'jsonb'::regtype, 0,
    '56befbfacb95828a4eb3deb118bfee09742942311926cc4b22c6b90070cd51b1', '9d69754e4bba611c96c40b477d2aef1292355b3e75fb1b1d93012337b7927fac'),
  ('report_rival_crew', '(uuid,uuid,uuid,text)',
    '{p_user_id,p_crew_id,p_revision,p_reason}'::text[], 'boolean'::regtype, 0,
    'fba54a2e25f4e4be9fd090140100300a16f49e68803748672bd53d9343eca22a', NULL),
  ('rival_crew_messages', '(uuid,text,uuid,uuid,uuid,text,bigint)',
    '{p_user_id,p_action,p_crew_id,p_revision,p_client_id,p_text,p_before}'::text[], 'jsonb'::regtype, 0,
    '24cac1e00ef1afc4c8119753f04072964dd630596302aef8fff0667331786a2e', NULL),
  ('report_rival_crew_message', '(uuid,uuid,uuid,uuid,uuid,text)',
    '{p_user_id,p_crew_id,p_revision,p_sender_id,p_message_id,p_reason}'::text[], 'boolean'::regtype, 0,
    'ee1707c836c5a530fcab0145db4ff4c53300ac8e71e00e115453848427d5134a', NULL)
), training_helpers(ns,fn,definer,body_hash) AS (
 VALUES
   ('runnit_private','lock_race_actor',false,
    '18b4b88b4eae840403f363c735a65a909b099afe216877fba1f740a9bbe5bc98'),
   ('runnit_session_private','can_enter_duel',true,
    'f857046685001914a85dc7d49c9fb64aa234f74151c23f3e85f029ae259f7a4d')
), training_ready AS (
 -- Both the training RPC and duel admission rely on the same actor lock.
 -- Use catalog identifiers only. The anonymous caller cannot enter either schema.
 SELECT
  NOT EXISTS (
   SELECT FROM training_helpers h WHERE NOT EXISTS (
    SELECT FROM pg_catalog.pg_proc f JOIN pg_catalog.pg_namespace n ON n.oid=f.pronamespace
    WHERE n.nspname=h.ns AND f.proname=h.fn AND f.pronargs=0
     AND NOT EXISTS (SELECT FROM pg_catalog.pg_proc other
       WHERE other.pronamespace=n.oid AND other.proname=f.proname AND other.oid<>f.oid)
     AND f.prokind='f' AND f.prorettype='bool'::regtype AND NOT f.proretset
     AND f.prosecdef=h.definer AND f.provolatile='v' AND f.proparallel='u'
     AND f.prolang=(SELECT oid FROM pg_catalog.pg_language WHERE lanname='plpgsql')
     AND f.proowner=pg_catalog.to_regrole('postgres') AND f.proconfig=ARRAY['search_path=pg_catalog']
     AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(f.prosrc,'UTF8')),'hex')=h.body_hash
     AND pg_catalog.has_schema_privilege('authenticated',n.oid,'USAGE')=h.definer
     AND pg_catalog.has_function_privilege('authenticated',f.oid,'EXECUTE')=h.definer
     AND NOT pg_catalog.has_function_privilege('anon',f.oid,'EXECUTE')
     AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce(f.proacl,pg_catalog.acldefault('f',f.proowner))) a
       WHERE a.grantee<>f.proowner AND
         (NOT h.definer OR a.grantee<>pg_catalog.to_regrole('authenticated') OR a.is_grantable))
   )
  ) AND EXISTS (
   SELECT FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='runnit_private' AND c.relname='route_training_slots'
    AND c.relkind='r' AND c.relpersistence='p' AND c.relrowsecurity
    AND c.relowner=pg_catalog.to_regrole('postgres')
    AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) a WHERE a.grantee<>c.relowner)
    AND NOT EXISTS (SELECT FROM pg_catalog.pg_publication_tables t
      WHERE t.pubname='supabase_realtime' AND t.schemaname=n.nspname AND t.tablename=c.relname)
    AND (SELECT count(*)=4 AND bool_and(col.attacl IS NULL
          AND col.attnotnull=(col.attname IN ('user_id','generation'))
          AND col.atttypid=CASE col.attname
           WHEN 'user_id' THEN 'uuid'::regtype WHEN 'generation' THEN 'int4'::regtype
           WHEN 'binding' THEN 'bytea'::regtype WHEN 'expires_at' THEN 'timestamptz'::regtype ELSE 0::oid END)
         FROM pg_catalog.pg_attribute col WHERE col.attrelid=c.oid AND col.attnum>0 AND NOT col.attisdropped)
    AND EXISTS (SELECT FROM pg_catalog.pg_constraint pk
      JOIN pg_catalog.pg_attribute id ON id.attrelid=c.oid AND id.attname='user_id'
      WHERE pk.conrelid=c.oid AND pk.contype='p' AND pk.convalidated
        AND NOT pk.condeferrable AND pk.conkey=ARRAY[id.attnum])
  ) AND EXISTS (
   SELECT FROM pg_catalog.pg_policy pol JOIN pg_catalog.pg_class d ON d.oid=pol.polrelid
   WHERE d.relnamespace=pg_catalog.to_regnamespace('public') AND d.relname='duels'
    AND d.relrowsecurity AND pol.polname='runnit_active_distance' AND pol.polcmd='a'
    AND NOT pol.polpermissive AND pol.polroles=ARRAY[pg_catalog.to_regrole('authenticated')::oid]
    AND pg_catalog.regexp_replace(pg_catalog.pg_get_expr(pol.polwithcheck,d.oid),'[[:space:]]','','g')
     ='((target_distance_m=ANY(ARRAY[50,60,100]))AND((target_distance_m<>60)ORrunnit_session_private.supports_sprint_60())ANDrunnit_session_private.can_enter_duel())'
  ) AS ready
), cleanup_rules(tbl,trigger_name,fn,events,definer,body_hash) AS (
 -- PostgreSQL tgtype includes the row bit (1), insert (4), delete (8)
 -- and update (16). All five handlers run after the change.
 VALUES
   ('rival_contacts','rival_messages_contact_changed','purge_rival_messages',17,false,
    'a81bed7a18860097caf5437885ab04162802c5239541aaf7120bcf27ca3cc22c'),
   ('rival_contacts','rival_duel_plans_contact_changed','purge_rival_duel_plans',17,false,
    'ed0a351d92a2e939a8417a6cf9b4a6b64da14b3c8e6eb154873818e0c99c0267'),
   ('rival_duel_plans','rival_duel_retired','retire_duel_arrivals',17,false,
    '2457731377f75af8b37b9555e3739513187608eaee2abb3836c627d6f90ada89'),
   ('rival_contacts','rival_crews_contact_changed','retire_crew_pair',25,true,
    '178ba21fe2aba0d07d18938e5730ae945ad7fb6324aea87d2e9651f074c745e6'),
   ('rival_crew_guests','rotate_crew_revision','rotate_crew_revision',29,true,
    'f12cf8163ea51aa7ce4c0e0ff08f825d0d7951b7ff1ec117c8f535810712757d')
), cleanup_tables AS (
 SELECT c.oid,c.relname,c.relnamespace,c.relowner
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='runnit_private' AND c.relname IN
   ('rival_contacts','rival_messages','rival_duel_plans','rival_duel_arrivals','rival_crews','rival_crew_guests')
   AND c.relkind='r' AND c.relpersistence='p' AND c.relrowsecurity
   AND c.relowner=pg_catalog.to_regrole('postgres')
   AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) a WHERE a.grantee<>c.relowner)
   AND NOT EXISTS (SELECT FROM pg_catalog.pg_attribute col WHERE col.attrelid=c.oid
                   AND col.attnum>0 AND NOT col.attisdropped AND col.attacl IS NOT NULL)
   AND NOT EXISTS (SELECT FROM pg_catalog.pg_publication_tables p
                   WHERE p.schemaname=n.nspname AND p.tablename=c.relname)
), cleanup_ready AS (
 -- The public contact endpoint can still match after a partial rollback
 -- leaves private conversations, plans or crew access behind. Inspect only
 -- the catalog, including the exact PG17 predicates and their grouping.
 SELECT (SELECT count(*)=6 FROM cleanup_tables) AND count(*)=5 AS ready
 FROM cleanup_rules r JOIN cleanup_tables c ON c.relname=r.tbl
 JOIN pg_catalog.pg_trigger t ON t.tgrelid=c.oid AND t.tgname=r.trigger_name
 JOIN pg_catalog.pg_proc f ON f.oid=t.tgfoid AND f.pronamespace=c.relnamespace AND f.proname=r.fn
 WHERE NOT t.tgisinternal AND t.tgenabled='O' AND t.tgtype=r.events AND t.tgnargs=0
   AND pg_catalog.cardinality(t.tgattr)=0 AND t.tgconstraint=0
   AND f.proowner=c.relowner AND f.prokind='f' AND f.pronargs=0 AND NOT f.proretset
   AND f.prorettype='trigger'::regtype AND f.prosecdef=r.definer AND f.provolatile='v'
   AND NOT f.proisstrict AND NOT f.proleakproof AND f.proparallel='u'
   AND f.prolang=(SELECT oid FROM pg_catalog.pg_language WHERE lanname='plpgsql')
   AND f.proconfig=ARRAY['search_path=pg_catalog']
   AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(f.prosrc,'UTF8')),'hex')=r.body_hash
   AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce(f.proacl,pg_catalog.acldefault('f',f.proowner))) a
                   WHERE a.grantee<>f.proowner)
   AND CASE WHEN r.events<>17 THEN t.tgqual IS NULL
       ELSE t.tgqual IS NOT NULL AND
         pg_catalog.split_part(pg_catalog.split_part(pg_catalog.pg_get_triggerdef(t.oid),' WHEN (',2),') EXECUTE',1)
           = CASE WHEN r.tbl='rival_contacts' THEN
               '(old.accepted AND ((NOT new.accepted) OR new.stopped_lo OR new.stopped_hi OR (new.revision_lo IS DISTINCT FROM old.revision_lo) OR (new.revision_hi IS DISTINCT FROM old.revision_hi)))'
             ELSE '((old.state = ''accepted''::text) AND ((new.state <> ''accepted''::text) OR (new.revision <> old.revision)))' END
       END
), contract AS (
 SELECT e.fn,
   CASE WHEN p.oid IS NULL THEN 'missing-signature'
        WHEN (SELECT count(*) FROM pg_catalog.pg_proc x
              WHERE x.pronamespace=p.pronamespace AND x.proname=p.proname)<>1 THEN 'overloaded'
        -- Optional arguments are sent as NULL. STRICT suppresses their entire
        -- call; STABLE or IMMUTABLE cannot perform writes or acquire row locks.
        WHEN p.prokind<>'f' OR p.proretset OR p.prorettype<>e.result_type
          OR p.proisstrict OR p.provolatile<>'v'
          OR p.pronargdefaults<>e.defaults OR p.proargmodes IS NOT NULL OR p.provariadic<>0
          OR (e.defaults>0 AND pg_catalog.pg_get_expr(p.proargdefaults,0)
              IS DISTINCT FROM CASE e.defaults WHEN 1 THEN 'NULL::uuid' ELSE 'NULL::uuid, NULL::uuid' END)
          OR coalesce(p.proargnames,'{}'::text[]) IS DISTINCT FROM e.arguments THEN 'incompatible'
        WHEN p.proparallel<>'u' OR p.proleakproof
          OR p.prolang IS DISTINCT FROM (SELECT oid FROM pg_catalog.pg_language
             WHERE lanname=CASE WHEN e.fn='rival_reporting_available' THEN 'sql' ELSE 'plpgsql' END)
          OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex')
              IS DISTINCT FROM e.body_hash THEN 'unsafe-definition'
        -- Resolve by catalog identity. The upload role has no private schema
        -- access and must never invoke these functions to check availability.
        WHEN e.delegate_hash IS NOT NULL AND NOT EXISTS (
          SELECT FROM pg_catalog.pg_proc d JOIN pg_catalog.pg_namespace n ON n.oid=d.pronamespace
           WHERE n.nspname='runnit_private' AND d.proname=p.proname AND d.proargtypes=p.proargtypes
             AND d.prokind='f' AND d.prosecdef AND d.proowner=p.proowner AND d.prolang=p.prolang
             AND NOT d.proretset AND NOT d.proisstrict AND d.prorettype=p.prorettype
             AND d.provolatile='v' AND d.proparallel='u' AND NOT d.proleakproof
             AND d.pronargdefaults=0 AND d.proargmodes IS NULL AND d.provariadic=0
             AND d.proargnames=p.proargnames AND d.proconfig=ARRAY['search_path=pg_catalog']
             AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(d.prosrc,'UTF8')),'hex')=e.delegate_hash
             AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce(d.proacl,pg_catalog.acldefault('f',d.proowner))) a
                             WHERE a.grantee<>d.proowner)
        ) THEN 'unsafe-definition'
        -- A matching public signature alone cannot establish that the
        -- private opponent selector excludes retired sprint evidence.
        WHEN e.fn='rival_contacts' AND NOT EXISTS (
          SELECT FROM pg_catalog.pg_proc o JOIN pg_catalog.pg_namespace n ON n.oid=o.pronamespace
           WHERE n.nspname='runnit_private' AND o.proname='rival_opponents'
             AND o.pronargs=1 AND o.proargtypes[0]='uuid'::regtype
             AND o.prokind='f' AND NOT o.prosecdef AND o.provolatile='s' AND o.proretset
             AND o.proowner=pg_catalog.to_regrole('postgres')
             AND o.prolang=(SELECT oid FROM pg_catalog.pg_language WHERE lanname='sql')
             AND o.proconfig=ARRAY['search_path=pg_catalog']
             AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(o.prosrc,'UTF8')),'hex')
                 ='e9d9c34403f51fe92b285db1e5c5e302145f9aca878e9d00983947ea99bb1ac2'
             AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce(o.proacl,pg_catalog.acldefault('f',o.proowner))) a
                             WHERE a.grantee<>o.proowner)
        ) THEN 'unsafe-definition'
        WHEN NOT p.prosecdef OR p.proowner IS DISTINCT FROM pg_catalog.to_regrole('postgres')
          OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog'] THEN 'unsafe-definition'
        WHEN NOT pg_catalog.has_schema_privilege('authenticated',p.pronamespace,'USAGE')
          OR NOT pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
          OR pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
          OR pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')
          OR EXISTS(SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
             WHERE a.grantee<>p.proowner AND
               (a.grantee IS DISTINCT FROM pg_catalog.to_regrole('authenticated') OR a.is_grantable))
          OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE WITH GRANT OPTION') THEN 'unexpected-grants'
        WHEN e.fn='route_training_slot' AND (SELECT ready FROM training_ready) IS NOT TRUE
          THEN 'training-access'
        WHEN e.fn='rival_contacts' AND (SELECT ready FROM cleanup_ready) IS NOT TRUE
          THEN 'contact-cleanup'
        -- The app reads courses directly after a save or deletion. Matching
        -- RPCs can survive a partial rollback of the table or its policies.
        -- Resolve by name at call time, including on the pre-upgrade schema.
        WHEN e.fn IN ('save_private_course','delete_private_course') AND NOT EXISTS (
          SELECT FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace ns ON ns.oid=c.relnamespace
          JOIN pg_catalog.pg_roles app ON app.rolname='authenticated'
          JOIN pg_catalog.pg_policy pol ON pol.polrelid=c.oid
          WHERE ns.nspname='public' AND c.relname='private_courses'
            AND c.relkind='r' AND c.relowner=pg_catalog.to_regrole('postgres')
            AND c.relrowsecurity AND NOT app.rolbypassrls AND NOT app.rolsuper
            AND NOT pg_catalog.pg_has_role(app.oid,c.relowner,'USAGE')
            AND pol.polname='read_own_courses' AND pol.polcmd='r' AND pol.polpermissive
            AND pol.polroles=ARRAY[app.oid] AND pol.polwithcheck IS NULL
            AND NOT EXISTS (SELECT FROM pg_catalog.pg_policy other
                            WHERE other.polrelid=c.oid AND other.oid<>pol.oid)
            AND pg_catalog.regexp_replace(pg_catalog.pg_get_expr(pol.polqual,c.oid),'[[:space:]]','','g')
              ='((user_id=(SELECTauth.uid()ASuid))AND(SELECTrunnit_session_private.has_live_session()AShas_live_session))'
            AND EXISTS (
              SELECT FROM pg_catalog.pg_proc live JOIN pg_catalog.pg_namespace s ON s.oid=live.pronamespace
              WHERE s.nspname='runnit_session_private' AND live.proname='has_live_session'
                AND live.pronargs=0 AND live.prokind='f' AND live.prosecdef AND live.proowner=c.relowner
                AND live.provolatile='s' AND live.prorettype='bool'::regtype AND NOT live.proretset
                AND live.prolang=(SELECT oid FROM pg_catalog.pg_language WHERE lanname='plpgsql')
                AND live.proconfig=ARRAY['search_path=pg_catalog']
                AND pg_catalog.has_schema_privilege(app.oid,s.oid,'USAGE')
                AND pg_catalog.has_function_privilege(app.oid,live.oid,'EXECUTE')
                AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(live.prosrc,'UTF8')),'hex')
                  ='f75b026a80ff0514d09994bcc7bb94567ca69f63eb2ea9143fde81959e420842')
            AND pg_catalog.has_table_privilege(app.oid,c.oid,'SELECT')
            AND NOT EXISTS (SELECT FROM pg_catalog.pg_roles client
              WHERE client.rolname IN ('anon','authenticated','service_role') AND (
                (client.oid<>app.oid AND pg_catalog.has_any_column_privilege(client.oid,c.oid,'SELECT'))
                OR pg_catalog.has_table_privilege(client.oid,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
                OR pg_catalog.has_any_column_privilege(client.oid,c.oid,'INSERT,UPDATE,REFERENCES')))
            AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) a
                           WHERE a.grantee<>c.relowner AND
                             (a.grantee<>app.oid OR a.privilege_type<>'SELECT' OR a.is_grantable))
            -- save_private_course omits created_at. Verify the ordinary column
            -- and its default without evaluating the expression or reading rows.
            AND EXISTS (
              SELECT FROM pg_catalog.pg_attribute stamp
              JOIN pg_catalog.pg_attrdef ad ON ad.adrelid=stamp.attrelid AND ad.adnum=stamp.attnum
              WHERE stamp.attrelid=c.oid AND stamp.attname='created_at'
                AND stamp.attnum>0 AND NOT stamp.attisdropped AND stamp.attnotnull
                AND stamp.attgenerated='' AND stamp.attidentity='' AND stamp.atthasdef
                AND pg_catalog.pg_get_expr(ad.adbin,ad.adrelid)='clock_timestamp()')
            AND (SELECT count(*)=7 AND bool_and(col.attacl IS NULL AND col.atttypid=
                    CASE col.attname
                      WHEN 'user_id' THEN 'uuid'::regtype WHEN 'id' THEN 'uuid'::regtype
                      WHEN 'parent_id' THEN 'uuid'::regtype WHEN 'name' THEN 'text'::regtype
                      WHEN 'points' THEN 'jsonb'::regtype WHEN 'meters' THEN 'float8'::regtype
                      WHEN 'created_at' THEN 'timestamptz'::regtype ELSE 0::oid END)
                 FROM pg_catalog.pg_attribute col
                 WHERE col.attrelid=c.oid AND col.attnum>0 AND NOT col.attisdropped)
        ) THEN 'course-access'
        ELSE 'matched' END AS status
 FROM expected e
 LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure('public.'||e.fn||e.signature)
)
SELECT count(*)=16 AND bool_and(status='matched') AS all_signatures_match,
       jsonb_object_agg(fn,status ORDER BY fn) AS function_status
FROM contract;
