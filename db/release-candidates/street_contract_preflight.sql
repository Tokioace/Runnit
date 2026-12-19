-- Read-only Street API contract inventory, PostgreSQL 17. Catalogs only.
-- No calls to application functions or reads of account or moderation rows.
-- A passing signature does not establish behavior, policy activation,
-- PostgREST schema refresh, device readiness or authorization to deploy.
WITH expected(fn, signature, arguments, result_type, defaults) AS (
 VALUES
  ('save_private_course', '(uuid,uuid,text,jsonb,uuid)',
    '{p_user_id,p_id,p_name,p_points,p_parent_id}'::text[], 'uuid'::regtype, 1),
  ('delete_private_course', '(uuid,uuid)',
    '{p_user_id,p_id}'::text[], 'boolean'::regtype, 0),
  ('shared_courses', '(text,uuid,uuid)',
    '{p_action,p_id,p_course}'::text[], 'jsonb'::regtype, 2),
  ('route_training_slot', '(uuid,text,uuid,integer)',
    '{p_user_id,p_action,p_attempt_id,p_generation}'::text[], 'jsonb'::regtype, 0),
  ('rival_contacts', '(uuid,text,uuid,uuid)',
    '{p_user_id,p_action,p_peer_id,p_version}'::text[], 'jsonb'::regtype, 0),
  ('rival_messages', '(uuid,text,uuid,uuid,uuid,text,bigint)',
    '{p_user_id,p_action,p_peer_id,p_version,p_client_id,p_text,p_before}'::text[], 'jsonb'::regtype, 0),
  ('rival_reporting_available', '()',
    '{}'::text[], 'boolean'::regtype, 0),
  ('report_rival_message', '(uuid,uuid,uuid,text)',
    '{p_rival_id,p_revision,p_message_id,p_reason}'::text[], 'boolean'::regtype, 0),
  ('rival_duel_plans', '(uuid,text,uuid,uuid,uuid,uuid,integer,bigint[],bigint)',
    '{p_user_id,p_action,p_peer_id,p_version,p_plan_id,p_revision,p_distance,p_slots,p_slot}'::text[], 'jsonb'::regtype, 0),
  ('rival_duel_start', '(uuid,text,uuid,uuid,uuid,uuid,uuid,integer)',
    '{p_user_id,p_action,p_peer_id,p_version,p_plan_id,p_revision,p_attempt_id,p_generation}'::text[], 'jsonb'::regtype, 0),
  ('rival_inbox', '(uuid,text,uuid,uuid,bigint)',
    '{p_user_id,p_action,p_peer_id,p_version,p_through}'::text[], 'jsonb'::regtype, 0),
  ('rival_calendar', '(uuid)',
    '{p_user_id}'::text[], 'jsonb'::regtype, 0),
  ('rival_crews', '(uuid,text,uuid,uuid,text,uuid,uuid)',
    '{p_user_id,p_action,p_crew_id,p_revision,p_title,p_peer_id,p_version}'::text[], 'jsonb'::regtype, 0),
  ('report_rival_crew', '(uuid,uuid,uuid,text)',
    '{p_user_id,p_crew_id,p_revision,p_reason}'::text[], 'boolean'::regtype, 0),
  ('rival_crew_messages', '(uuid,text,uuid,uuid,uuid,text,bigint)',
    '{p_user_id,p_action,p_crew_id,p_revision,p_client_id,p_text,p_before}'::text[], 'jsonb'::regtype, 0),
  ('report_rival_crew_message', '(uuid,uuid,uuid,uuid,uuid,text)',
    '{p_user_id,p_crew_id,p_revision,p_sender_id,p_message_id,p_reason}'::text[], 'boolean'::regtype, 0)
), contract AS (
 SELECT e.fn,
   CASE WHEN p.oid IS NULL THEN 'missing-signature'
        WHEN (SELECT count(*) FROM pg_catalog.pg_proc x
              WHERE x.pronamespace=p.pronamespace AND x.proname=p.proname)<>1 THEN 'overloaded'
        -- Optional arguments are sent as NULL. STRICT suppresses their entire
        -- call; STABLE or IMMUTABLE cannot perform writes or acquire row locks.
        WHEN p.prokind<>'f' OR p.proretset OR p.prorettype<>e.result_type
          OR p.proisstrict OR p.provolatile<>'v'
          OR p.pronargdefaults<>e.defaults OR p.proargmodes IS NOT NULL
          OR coalesce(p.proargnames,'{}'::text[]) IS DISTINCT FROM e.arguments THEN 'incompatible'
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
        ELSE 'matched' END AS status
 FROM expected e
 LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure('public.'||e.fn||e.signature)
)
SELECT count(*)=16 AND bool_and(status='matched') AS all_signatures_match,
       jsonb_object_agg(fn,status ORDER BY fn) AS function_status
FROM contract;
