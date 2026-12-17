-- Private input for verify-sprint-restore.sh. No row, identity or GPS output.
-- Compare logical restores on a separate, trusted PostgreSQL 17 cluster.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL row_security = off;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '60s';
SET LOCAL timezone = 'UTC';
SET LOCAL datestyle = 'ISO, YMD';
SET LOCAL intervalstyle = 'iso_8601';
SET LOCAL extra_float_digits = 3;
SET LOCAL bytea_output = 'hex';

DO $inventory$
DECLARE
  t record;
  digest text;
  manifest text := '';
BEGIN
  IF current_setting('server_version_num')::int / 10000 <> 17
    OR EXISTS (SELECT FROM unnest(ARRAY[
      'public.users','public.duels','public.duel_results','public.ghost_runs',
      'public.ghost_run_sessions','public.runner_stats_preferences',
      'public.account_deletion_requests','public.archived_personal_duel_times',
      'public.runner_ranking_regions','auth.users','auth.sessions'
    ]) AS required(name)
    WHERE NOT EXISTS (SELECT FROM pg_class WHERE oid=to_regclass(required.name) AND relkind IN ('r','p')))
    OR EXISTS (SELECT FROM public.duels
               WHERE status IS NULL OR status NOT IN ('completed','cancelled','expired','abandoned'))
    OR EXISTS (SELECT FROM pg_class WHERE relnamespace IN ('public'::regnamespace,'auth'::regnamespace)
               AND relkind='f')
  THEN RAISE EXCEPTION 'Incomplete or busy 951 database'; END IF;

  -- Compare every ordinary table, including Auth and empty partitions. ONLY
  -- prevents counting descendants twice. Sorting fixed-size hashes preserves
  -- multiplicity without relying on physical order or logging individual rows.
  FOR t IN SELECT n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity,
                  pg_get_userbyid(c.relowner) AS owner
           FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname IN ('public','auth') AND c.relkind IN ('r','p')
           ORDER BY n.nspname::text COLLATE "C", c.relname::text COLLATE "C"
  LOOP
    EXECUTE format($rows$
      SELECT encode(sha256(coalesce(string_agg(h,''::bytea ORDER BY h),''::bytea)),'hex')
      FROM (SELECT sha256(convert_to((r.*)::text,'UTF8')) AS h FROM ONLY %I.%I r) hashed_rows
    $rows$,t.nspname,t.relname) INTO STRICT digest;
    manifest := manifest || to_jsonb(t)::text || digest;
  END LOOP;

  SELECT encode(sha256(convert_to(manifest || coalesce(string_agg(item,'' ORDER BY item COLLATE "C"),''),'UTF8')),'hex')
    INTO STRICT digest
    FROM (
      SELECT to_jsonb(p)::text AS item FROM pg_policies p WHERE schemaname IN ('auth','public')
      UNION ALL
      SELECT jsonb_build_array('constraint',conrelid::regclass::text,conname,convalidated,pg_get_constraintdef(oid))::text
        FROM pg_constraint WHERE connamespace IN ('public'::regnamespace,'auth'::regnamespace)
      UNION ALL
      -- Compare empty tables too, including columns without grants.
      SELECT jsonb_build_array('column',a.attrelid::regclass::text,a.attname,
                 row_number() OVER (PARTITION BY a.attrelid ORDER BY a.attnum),
                 format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
                 pg_get_expr(d.adbin,d.adrelid))::text
        FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
        LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
        WHERE c.relnamespace IN ('public'::regnamespace,'auth'::regnamespace)
          AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
      UNION ALL
      -- information_schema can omit grants between other roles.
      SELECT jsonb_build_array('grant',g.rel::regclass::text,g.col,pg_get_userbyid(a.grantor),
                 CASE WHEN a.grantee=0 THEN NULL ELSE pg_get_userbyid(a.grantee) END,
                 a.privilege_type,a.is_grantable)::text
        FROM (
          SELECT oid AS rel,NULL::name AS col,coalesce(relacl,acldefault('r',relowner)) AS acl
            FROM pg_class WHERE relkind IN ('r','p')
              AND relnamespace IN ('public'::regnamespace,'auth'::regnamespace)
          UNION ALL
          SELECT a.attrelid,a.attname,a.attacl FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
            WHERE c.relnamespace IN ('public'::regnamespace,'auth'::regnamespace)
              AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
        ) g CROSS JOIN LATERAL aclexplode(g.acl) a
    ) details;
  PERFORM set_config('runnit.restore_inventory',digest,true);
END
$inventory$;
SELECT encode(sha256(convert_to(system_identifier::text,'UTF8')),'hex'),
       current_setting('runnit.restore_inventory') FROM pg_control_system();
ROLLBACK;
