-- Read-only. Check the single-duel result used by the finish screen and history.
-- Do not invoke the function or read any participant data.
SELECT EXISTS (
 SELECT FROM pg_catalog.pg_proc p
 WHERE p.pronamespace='public'::regnamespace AND p.proname='get_duel_results'
 AND NOT EXISTS (SELECT FROM pg_catalog.pg_proc other
                 WHERE other.pronamespace=p.pronamespace AND other.proname=p.proname AND other.oid<>p.oid)
 AND p.prokind='f' AND p.pronargs=1 AND p.proargtypes[0]='pg_catalog.uuid'::regtype
 AND p.proargnames[1]='p_duel_id' AND p.pronargdefaults=0 AND p.provariadic=0
 AND p.proretset AND pg_catalog.pg_get_function_result(p.oid)=
     'TABLE(user_id uuid, username text, time_ms integer, steps_count integer, step_length_m_avg double precision, max_speed_mps double precision, max_accel_mps2 double precision, distance_m double precision, metrics_json jsonb, created_at timestamp with time zone)'
 AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s' AND NOT p.proisstrict
 AND p.prolang=(SELECT oid FROM pg_catalog.pg_language WHERE lanname='sql')
 AND p.proconfig=ARRAY['search_path=pg_catalog']
 -- Exact body in session_access_guard.sql, including session and participant checks.
 AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex')
     ='c395e9f7a98e95146a6c081c4edec93e174acd02db0fdd0fec5c8451d1fc658a'
 AND pg_catalog.has_schema_privilege('authenticated',p.pronamespace,'USAGE')
 AND pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND NOT pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE WITH GRANT OPTION')
 AND NOT pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
 -- Unlike the new batch endpoint, 951 may retain a nondelegable service grant.
 AND NOT EXISTS (
   SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
   WHERE a.grantee<>p.proowner AND (a.is_grantable OR a.grantee NOT IN ('authenticated'::regrole,'service_role'::regrole))
 )
) AS results_ready;
