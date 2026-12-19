-- Read-only PostgreSQL 17 catalog inventory. No race, replay, account or
-- session rows. A matching interface alone does not establish correct RLS,
-- consent, retention, PostgREST refresh or eligibility for distribution.
WITH expected(fn, signature, args, returns, volatility, definer, body_digest) AS (
 VALUES
 ('duel_replay','(uuid,uuid,text,jsonb)',
   ARRAY['p_user_id','p_duel_id','p_action','p_run'],'jsonb','v',true,
   '3e9ef40b7ba651d63d0fd5ea1bd8e2392debbf3e1d36f5386351a95f2ce42432'),
 ('get_duel_history_pairs','(uuid[])',
   ARRAY['p_duel_ids','duel_id','results'],'TABLE(duel_id uuid, results jsonb)','s',false,
   '912023a80ba574ed96fa571e40cbaabe70dffecff2a9d91f0bb60309a5a83d0f')
), inspected AS (
 SELECT e.fn, CASE
   WHEN p.oid IS NULL THEN 'missing-signature'
   WHEN EXISTS(SELECT FROM pg_catalog.pg_proc x WHERE x.pronamespace=p.pronamespace
     AND x.proname=p.proname AND x.oid<>p.oid) THEN 'overloaded'
   WHEN p.prokind<>'f' OR p.proisstrict OR p.provariadic<>0 OR p.pronargdefaults<>0
     OR p.proargnames IS DISTINCT FROM e.args OR p.provolatile::text<>e.volatility
     OR pg_catalog.pg_get_function_result(p.oid) IS DISTINCT FROM e.returns
     THEN 'incompatible'
   -- The batch reader intentionally keeps its caller's privileges. Only
   -- the consent-checked replay RPC needs the isolated definer boundary.
   WHEN p.prosecdef<>e.definer OR p.proowner IS DISTINCT FROM pg_catalog.to_regrole('postgres')
     OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']
     OR p.prolang IS DISTINCT FROM (SELECT oid FROM pg_catalog.pg_language WHERE lanname='plpgsql')
     OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex')
          IS DISTINCT FROM e.body_digest
     THEN 'unsafe-definition'
   WHEN pg_catalog.has_schema_privilege('authenticated',p.pronamespace,'USAGE') IS NOT TRUE
     OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') IS NOT TRUE
     OR pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')
     OR EXISTS(SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
       -- Match the private replay preflight. Only the owner and the
       -- non-delegating app role may have direct execution rights.
       WHERE a.grantee<>p.proowner AND
         (a.grantee IS DISTINCT FROM pg_catalog.to_regrole('authenticated') OR a.is_grantable))
     OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE WITH GRANT OPTION')
     THEN 'unexpected-grants'
   ELSE 'matched' END AS status
 FROM expected e
 LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure('public.'||e.fn||e.signature)
)
SELECT count(*)=2 AND bool_and(status='matched') AS pairs_match,
       jsonb_object_agg(fn,status ORDER BY fn) AS pair_status
FROM inspected;
