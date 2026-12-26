-- PostgreSQL 17, read-only catalog inventory. Never call the replay or
-- cleanup functions, read traces, or infer worker health from an installation.
WITH roles AS (
 SELECT pg_catalog.to_regrole('postgres')::oid AS owner_id,
        pg_catalog.to_regrole('authenticated')::oid AS app,
        pg_catalog.to_regrole('anon')::oid AS guest,
        pg_catalog.to_regrole('service_role')::oid AS service
), expected(ns,fn,sig,args,returns,volatility,defaults,digest) AS (
 -- SHA-256 of the exact UTF-8 text between each pair of dollar delimiters
 -- in duel_replay.sql. Only the public function runs as its owner.
 VALUES
 ('public','duel_replay','(uuid,uuid,text,jsonb)',ARRAY['p_user_id','p_duel_id','p_action','p_run'],
  'jsonb','v',0,'3e9ef40b7ba651d63d0fd5ea1bd8e2392debbf3e1d36f5386351a95f2ce42432'),
 ('runnit_private','valid_duel_replay','(jsonb,integer,integer)',ARRAY['body','target','expected_ms'],
  'boolean','i',0,'0d9c76f931081b5ac612e9ea066d10ac43d6486fe70fc52127c7950458a8bdb6'),
 ('runnit_private','cleanup_duel_replays','(integer)',ARRAY['p_limit'],
  'integer','v',1,'381ced12f6f25f2a31be512c03adcc8185637abeedd627a36b3f896474e4ef49'),
 ('runnit_private','stop_duel_replays','()',NULL::text[],
  'trigger','v',0,'906f7e7d7287df495a89f90b7811b43ff97ed2cffdf94728cb69294d78dc796c')
), routines AS (
 SELECT e.fn AS item, CASE
  WHEN p.oid IS NULL THEN 'missing-signature'
  WHEN EXISTS(SELECT FROM pg_catalog.pg_proc x WHERE x.pronamespace=p.pronamespace
              AND x.proname=p.proname AND x.oid<>p.oid) THEN 'overloaded'
  WHEN p.prokind<>'f' OR p.proretset OR p.proisstrict OR p.provariadic<>0
    OR p.proargmodes IS NOT NULL OR p.proargnames IS DISTINCT FROM e.args
    OR p.pronargdefaults<>e.defaults OR p.provolatile::text<>e.volatility
    OR (e.defaults=1 AND pg_catalog.pg_get_expr(p.proargdefaults,0) IS DISTINCT FROM '100')
    OR p.prorettype IS DISTINCT FROM pg_catalog.to_regtype(e.returns) THEN 'incompatible'
  WHEN p.prosecdef<>(e.ns='public') OR p.proowner IS DISTINCT FROM r.owner_id OR p.proleakproof
    OR p.proparallel<>'u'
    OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']
    OR p.prolang IS DISTINCT FROM (SELECT oid FROM pg_catalog.pg_language WHERE lanname='plpgsql')
    OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex')
       IS DISTINCT FROM e.digest THEN 'unsafe-definition'
  WHEN r.app IS NULL OR r.guest IS NULL OR r.service IS NULL
    OR pg_catalog.has_function_privilege(r.app,p.oid,'EXECUTE') IS DISTINCT FROM (e.ns='public')
    OR pg_catalog.has_function_privilege(r.guest,p.oid,'EXECUTE') IS NOT FALSE
    OR pg_catalog.has_function_privilege(r.service,p.oid,'EXECUTE') IS NOT FALSE
    OR pg_catalog.has_schema_privilege(r.app,p.pronamespace,'USAGE') IS DISTINCT FROM (e.ns='public')
    OR EXISTS(SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
              WHERE a.grantee<>p.proowner AND (e.ns<>'public' OR a.grantee<>r.app OR a.is_grantable))
    THEN 'unexpected-grants'
  ELSE 'matched' END AS status
 FROM expected e CROSS JOIN roles r
 -- Resolve private objects through catalogs. The anonymous build probe
 -- must not need schema USAGE, even to identify a missing function.
 LEFT JOIN pg_catalog.pg_namespace ns ON ns.nspname=e.ns
 LEFT JOIN pg_catalog.pg_proc p ON p.pronamespace=ns.oid AND p.proname=e.fn
   AND '('||pg_catalog.replace(pg_catalog.oidvectortypes(p.proargtypes),' ','')||')'=e.sig
), storage AS (
 SELECT e.tbl AS item, CASE
  WHEN c.oid IS NULL THEN 'missing-table'
  WHEN c.relkind<>'r' OR c.relpersistence<>'p' OR c.relispartition OR NOT c.relrowsecurity
    OR c.relowner IS DISTINCT FROM r.owner_id OR n.nspowner IS DISTINCT FROM r.owner_id
    OR EXISTS(SELECT FROM pg_catalog.pg_policy WHERE polrelid=c.oid)
    OR EXISTS(SELECT FROM pg_catalog.pg_publication_tables WHERE schemaname=n.nspname AND tablename=c.relname)
    THEN 'unsafe-storage'
  -- Deleting a duel or either profile must remove its private replay.
  -- PostgreSQL 17 creates two internal triggers on each side per key.
  -- Check the actual column bindings, independent of generated names.
  WHEN e.tbl='duel_replays' AND (
    (SELECT count(*) FROM pg_catalog.pg_constraint fk
     WHERE fk.conrelid=c.oid AND fk.contype='f')<>3
    OR EXISTS (
      SELECT FROM (VALUES ('duel_id','duels'),('lo','users'),('hi','users')) link(col,parent_table)
      WHERE NOT EXISTS (
        SELECT FROM pg_catalog.pg_constraint fk
        JOIN pg_catalog.pg_class parent ON parent.oid=fk.confrelid
        JOIN pg_catalog.pg_namespace ns ON ns.oid=parent.relnamespace
        JOIN pg_catalog.pg_attribute src ON src.attrelid=fk.conrelid AND src.attname=link.col
        JOIN pg_catalog.pg_attribute dst ON dst.attrelid=fk.confrelid AND dst.attname='id'
        JOIN pg_catalog.pg_trigger tr ON tr.tgconstraint=fk.oid AND tr.tgisinternal
        WHERE fk.conrelid=c.oid AND fk.contype='f' AND fk.convalidated AND NOT fk.condeferrable
          AND fk.confdeltype='c' AND fk.confupdtype='a'
          AND ns.nspname='public' AND parent.relname=link.parent_table
          AND NOT src.attisdropped AND NOT dst.attisdropped AND src.attnotnull
          AND src.atttypid='uuid'::regtype AND dst.atttypid='uuid'::regtype
          AND fk.conkey=ARRAY[src.attnum] AND fk.confkey=ARRAY[dst.attnum]
        GROUP BY fk.oid
        HAVING count(*)=4 AND bool_and(tr.tgenabled IN ('O','A'))
           AND count(*) FILTER (WHERE tr.tgrelid=fk.conrelid)=2
           AND count(*) FILTER (WHERE tr.tgrelid=fk.confrelid)=2
      )
    )
  ) THEN 'unsafe-links'
  WHEN EXISTS(SELECT FROM pg_catalog.aclexplode(coalesce(c.relacl,pg_catalog.acldefault('r',c.relowner))) a
              WHERE a.grantee<>c.relowner)
    OR EXISTS(SELECT FROM pg_catalog.pg_attribute col CROSS JOIN LATERAL pg_catalog.aclexplode(col.attacl) a
              WHERE col.attrelid=c.oid AND col.attnum>0 AND NOT col.attisdropped AND a.grantee<>c.relowner)
    OR EXISTS(SELECT FROM (VALUES(r.app),(r.guest),(r.service)) AS client(id)
              WHERE pg_catalog.has_schema_privilege(client.id,n.oid,'USAGE,CREATE') IS NOT FALSE
                OR pg_catalog.has_table_privilege(client.id,c.oid,
                     'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') IS NOT FALSE)
    THEN 'unexpected-grants'
  ELSE 'matched' END AS status
 FROM (VALUES('duel_replays'),('duel_replay_sweep')) e(tbl) CROSS JOIN roles r
 LEFT JOIN pg_catalog.pg_namespace n ON n.nspname='runnit_private'
 LEFT JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid AND c.relname=e.tbl
), contact_triggers AS (
 SELECT t.* FROM pg_catalog.pg_trigger t
 JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='runnit_private' AND c.relname='rival_contacts' AND t.tgname='stop_duel_replays'
), contact_stop AS (
 -- Row-level AFTER INSERT OR UPDATE. A disabled or redirected trigger would
 -- leave existing traces in place when either participant blocks the other.
 SELECT 'contact_stop' AS item, CASE WHEN NOT EXISTS(
   SELECT FROM contact_triggers
 ) THEN 'missing-trigger' WHEN EXISTS(
   SELECT FROM contact_triggers t
   JOIN pg_catalog.pg_proc fn ON fn.oid=t.tgfoid
   JOIN pg_catalog.pg_namespace n ON n.oid=fn.pronamespace
   WHERE n.nspname='runnit_private' AND fn.proname='stop_duel_replays' AND fn.pronargs=0
    AND NOT t.tgisinternal AND t.tgenabled='O'
    AND t.tgtype=21 AND t.tgnargs=0 AND pg_catalog.cardinality(t.tgattr)=0
    AND pg_catalog.strpos(pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.pg_get_triggerdef(t.oid)),
         '[()[:space:]]','','g'),'whennew.stopped_loornew.stopped_hiexecutefunction')>0
 ) THEN 'matched' ELSE 'unsafe-trigger' END AS status
), checks AS (
 SELECT * FROM routines UNION ALL SELECT * FROM storage UNION ALL SELECT * FROM contact_stop
)
SELECT count(*)=7 AND bool_and(status='matched') AS replay_match,
       jsonb_object_agg(item,status ORDER BY item) AS replay_status
FROM checks;
