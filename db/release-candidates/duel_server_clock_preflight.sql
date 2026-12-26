-- Read-only PostgreSQL 17 catalog check. No RPC calls or application rows.
-- A match does not establish PostgREST availability or device clock accuracy.
WITH expected AS (
 SELECT pg_catalog.to_regnamespace('public') AS namespace,
        pg_catalog.to_regrole('anon') AS guest,
        pg_catalog.to_regrole('authenticated') AS app
)
SELECT CASE
 WHEN p.oid IS NULL THEN
   CASE WHEN EXISTS (SELECT FROM pg_catalog.pg_proc x
                     WHERE x.pronamespace=e.namespace AND x.proname='duel_server_clock')
        THEN 'wrong-signature' ELSE 'missing' END
 WHEN EXISTS (SELECT FROM pg_catalog.pg_proc x WHERE x.pronamespace=e.namespace
              AND x.proname=p.proname AND x.oid<>p.oid) THEN 'overloaded'
 WHEN p.prokind<>'f' OR p.proretset OR p.proargmodes IS NOT NULL
   OR p.prorettype<>'pg_catalog.float8'::regtype THEN 'incompatible'
 WHEN p.prosecdef OR p.provolatile<>'v'
   OR p.proowner IS DISTINCT FROM pg_catalog.to_regrole('postgres')
   OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']
   OR p.prolang IS DISTINCT FROM (SELECT oid FROM pg_catalog.pg_language WHERE lanname='sql')
   -- Exact UTF-8 body between the $clock$ delimiters in duel_server_clock.sql.
   OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex')
      IS DISTINCT FROM 'd9cd99c638014681f664ce6ae08f2ad145221e52a240965df14789e564446440'
   THEN 'unsafe-definition'
 WHEN pg_catalog.has_schema_privilege(e.app,e.namespace,'USAGE') IS NOT TRUE
   OR pg_catalog.has_function_privilege(e.app,p.oid,'EXECUTE') IS NOT TRUE
   OR pg_catalog.has_function_privilege(e.guest,p.oid,'EXECUTE') IS NOT FALSE
   OR EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
              WHERE a.grantee<>p.proowner AND (a.grantee IS DISTINCT FROM e.app OR a.is_grantable))
   OR pg_catalog.has_function_privilege(e.app,p.oid,'EXECUTE WITH GRANT OPTION')
   OR pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE') THEN 'unexpected-grants'
 ELSE 'matched' END AS clock_status,
 pg_catalog.pg_get_function_result(p.oid) AS actual_result_type
FROM expected e
LEFT JOIN pg_catalog.pg_proc p ON p.pronamespace=e.namespace
 AND p.proname='duel_server_clock' AND p.pronargs=0;
