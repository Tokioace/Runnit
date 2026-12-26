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
  link_spec record;
  invalid_link boolean;
  digest text;
  manifest text := '';
  schemas name[] := ARRAY['public','auth','runnit_private','runnit_session_private'];
  schema_ids oid[];
  sequence_state jsonb;
BEGIN
  SELECT array_agg(oid) INTO schema_ids FROM pg_namespace WHERE nspname=ANY(schemas);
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
    OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
    OR EXISTS (SELECT FROM pg_class WHERE relnamespace=ANY(schema_ids) AND relkind='f')
  THEN RAISE EXCEPTION 'Incomplete or busy 951 database'; END IF;

  -- The operator can inspect a recovery even when PostgREST cannot connect.
  -- Check effective access through PUBLIC, inherited roles or a direct grant.
  -- The gateway switches explicitly. A database-only restore omits role
  -- memberships, and PG17 stores inheritance separately on every grant.
  IF (SELECT pg_catalog.count(*) FROM pg_catalog.pg_roles
     WHERE rolname IN ('anon','authenticated') AND NOT rolsuper AND NOT rolbypassrls)<>2 OR NOT EXISTS (
    SELECT FROM pg_roles WHERE rolname='authenticator'
      AND rolcanlogin AND rolconnlimit<>0 AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit
      AND has_database_privilege(oid,current_database(),'CONNECT')
      AND (SELECT count(*) FROM pg_roles target
           WHERE target.rolname IN ('anon','authenticated','service_role')
             AND pg_has_role(pg_roles.oid,target.oid,'SET')
             AND NOT pg_has_role(pg_roles.oid,target.oid,'USAGE')
             AND EXISTS (SELECT FROM pg_auth_members m
                         WHERE m.member=pg_roles.oid AND m.roleid=target.oid
                           AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option))=3
      AND NOT EXISTS (SELECT FROM pg_auth_members m
                      WHERE m.member=pg_roles.oid AND m.admin_option)
      AND EXISTS (SELECT FROM pg_database WHERE datname=current_database() AND datallowconn AND datconnlimit<>0)
  ) THEN RAISE EXCEPTION 'Missing PostgREST database access' USING ERRCODE='RNCON'; END IF;

  -- Restoring a database does not restore LOGIN or connection limits.
  -- Even when the gateway works, Auth needs its own connection and the
  -- table owner's access under RLS for account lookup and session rotation.
  IF NOT EXISTS (
    SELECT FROM pg_roles r
    WHERE r.rolname='supabase_auth_admin' AND r.rolcanlogin AND r.rolconnlimit<>0
      AND NOT r.rolsuper AND NOT r.rolbypassrls
      AND has_database_privilege(r.oid,current_database(),'CONNECT')
      AND has_schema_privilege(r.oid,'auth','USAGE')
      AND has_sequence_privilege(r.oid,to_regclass('auth.refresh_tokens_id_seq'),'USAGE')
      AND (SELECT count(*) FROM pg_class c
           WHERE c.relnamespace='auth'::regnamespace AND c.relkind IN ('r','p')
             AND c.relname IN ('users','sessions','identities','refresh_tokens')
             AND c.relowner=r.oid AND c.relrowsecurity AND NOT c.relforcerowsecurity
             AND has_table_privilege(r.oid,c.oid,'SELECT')
             AND has_table_privilege(r.oid,c.oid,'INSERT')
             AND has_table_privilege(r.oid,c.oid,'UPDATE')
             AND has_table_privilege(r.oid,c.oid,'DELETE'))=4
  ) THEN RAISE EXCEPTION 'Missing Auth database access' USING ERRCODE='RNAUT'; END IF;

  -- A partial import may bypass internal FK triggers. Re-enabling them
  -- does not check existing rows. Compare the 951 contract and the actual
  -- non-null links, even if the two inventories would match each other.
  -- Check Auth first because both groups depend on the profile table.
  FOR link_spec IN
    WITH expected(child, col, parent, required, removal, account_link) AS (VALUES
      ('public.users'::regclass, 'id', 'auth.users'::regclass, true, 'c', true),
      ('auth.identities'::regclass, 'user_id', 'auth.users'::regclass, true, 'c', true),
      ('auth.sessions'::regclass, 'user_id', 'auth.users'::regclass, true, 'c', true),
      ('auth.refresh_tokens'::regclass, 'session_id', 'auth.sessions'::regclass, false, 'c', true),
      ('public.duels'::regclass, 'host_user_id', 'public.users'::regclass, false, 'c', false),
      ('public.duels'::regclass, 'challenger_user_id', 'public.users'::regclass, false, 'n', false),
      ('public.duel_results'::regclass, 'duel_id', 'public.duels'::regclass, false, 'c', false),
      ('public.duel_results'::regclass, 'user_id', 'public.users'::regclass, false, 'c', false),
      ('public.ghost_runs'::regclass, 'user_id', 'public.users'::regclass, false, 'c', false),
      ('public.ghost_run_sessions'::regclass, 'user_id', 'public.users'::regclass, true, 'c', false),
      ('public.archived_personal_duel_times'::regclass, 'user_id', 'public.users'::regclass, true, 'c', false),
      ('public.runner_ranking_regions'::regclass, 'user_id', 'public.users'::regclass, true, 'c', false),
      ('public.runner_stats_preferences'::regclass, 'user_id', 'auth.users'::regclass, true, 'c', false),
      ('public.account_deletion_requests'::regclass, 'user_id', 'auth.users'::regclass, true, 'c', false)
    )
    SELECT e.*, EXISTS (
      SELECT FROM pg_constraint fk
      JOIN pg_attribute src ON src.attrelid=fk.conrelid AND src.attname=e.col AND NOT src.attisdropped
      JOIN pg_attribute dst ON dst.attrelid=fk.confrelid AND dst.attname='id' AND NOT dst.attisdropped
      JOIN pg_trigger tr ON tr.tgconstraint=fk.oid AND tr.tgisinternal
      WHERE fk.contype='f' AND fk.convalidated AND NOT fk.condeferrable
        AND fk.confdeltype::text=e.removal AND fk.confupdtype='a'
        AND fk.conrelid=e.child AND fk.confrelid=e.parent
        AND src.attnotnull=e.required AND src.atttypid='uuid'::regtype AND dst.atttypid='uuid'::regtype
        AND fk.conkey=ARRAY[src.attnum] AND fk.confkey=ARRAY[dst.attnum]
      HAVING count(DISTINCT fk.oid)=1 AND bool_and(tr.tgenabled IN ('O','A'))
        AND count(*) FILTER (WHERE tr.tgrelid=e.child)=2
        AND count(*) FILTER (WHERE tr.tgrelid=e.parent)=2
    ) AS enforced FROM expected e ORDER BY e.account_link DESC
  LOOP
    invalid_link := NOT link_spec.enforced;
    IF NOT invalid_link THEN
      -- Both relation names are fixed regclass constants above. A nullable
      -- legacy key is distinct from a stale reference to a missing owner.
      EXECUTE format('SELECT EXISTS (
        SELECT FROM %1$s child WHERE child.%2$I IS NOT NULL AND NOT EXISTS (
          SELECT FROM %3$s parent WHERE parent.id=child.%2$I
        ))',link_spec.child,link_spec.col,link_spec.parent) INTO STRICT invalid_link;
    END IF;
    IF invalid_link THEN
      IF link_spec.account_link THEN
        RAISE EXCEPTION 'Invalid account or session relationship' USING ERRCODE='RNAUT';
      END IF;
      RAISE EXCEPTION 'Invalid runner history relationship' USING ERRCODE='RNHIS';
    END IF;
  END LOOP;

  -- The two result FKs can both resolve for a runner outside this duel.
  -- Check each recorded result, even if both snapshots agree. A participant
  -- may have no finish and an old duel may have lost its challenger.
  IF NOT EXISTS (
    SELECT FROM pg_index i
    JOIN pg_attribute d ON d.attrelid=i.indrelid AND d.attname='duel_id' AND NOT d.attisdropped
    JOIN pg_attribute u ON u.attrelid=i.indrelid AND u.attname='user_id' AND NOT u.attisdropped
    WHERE i.indrelid='public.duel_results'::regclass
      AND i.indisunique AND i.indimmediate AND i.indisvalid AND i.indisready AND i.indislive
      AND i.indpred IS NULL AND i.indnkeyatts=2
      AND ((i.indkey[0]=d.attnum AND i.indkey[1]=u.attnum)
        OR (i.indkey[0]=u.attnum AND i.indkey[1]=d.attnum))
  ) OR EXISTS (
    SELECT FROM public.duel_results r LEFT JOIN public.duels d ON d.id=r.duel_id
    WHERE r.user_id IS NULL OR d.id IS NULL
       OR (r.user_id IS DISTINCT FROM d.host_user_id
           AND r.user_id IS DISTINCT FROM d.challenger_user_id)
  ) THEN RAISE EXCEPTION 'Invalid duel result ownership' USING ERRCODE='RNHIS'; END IF;

  -- The session FK alone also accepts another account's existing session.
  -- Compare the UUID as text so malformed input never appears in a cast
  -- error. A nullable revocation flag is not proof of revocation.
  IF EXISTS (
    SELECT FROM auth.refresh_tokens rt JOIN auth.sessions s ON s.id=rt.session_id
    WHERE rt.revoked IS NOT TRUE
      AND lower(rt.user_id COLLATE "C") IS DISTINCT FROM s.user_id::text
  ) THEN RAISE EXCEPTION 'Invalid refresh session owner' USING ERRCODE='RNAUT'; END IF;

  -- Matching copies can share a broken serial default or a rewound
  -- allocator. Check the 951 Auth schema without allocating any IDs.
  IF NOT EXISTS (
    SELECT FROM pg_sequence s
    JOIN pg_attribute a ON a.attrelid='auth.refresh_tokens'::regclass
      AND a.attname='id' AND NOT a.attisdropped
    JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
    CROSS JOIN auth.refresh_tokens_id_seq q
    WHERE s.seqrelid='auth.refresh_tokens_id_seq'::regclass
      AND pg_get_serial_sequence('auth.refresh_tokens','id')::regclass=s.seqrelid
      AND pg_get_expr(d.adbin,d.adrelid)=format('nextval(%L::regclass)',s.seqrelid::regclass::text)
      AND s.seqincrement=1 AND NOT s.seqcycle
      AND q.last_value::numeric + q.is_called::int <= s.seqmax
      AND NOT EXISTS (SELECT FROM auth.refresh_tokens rt
                      WHERE rt.id>q.last_value OR (rt.id=q.last_value AND NOT q.is_called))
  ) THEN RAISE EXCEPTION 'Invalid Auth refresh allocator' USING ERRCODE='RNAUT'; END IF;

  -- PostGIS lives in extensions on the beta and in public in the original
  -- fixture. A restore can retain both location columns and the SQL text,
  -- yet lose schema usage or EXECUTE on an extension member. Inspect the
  -- catalog only. Never invoke the RPC or enumerate locations here.
  IF NOT EXISTS (
    SELECT FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
    JOIN pg_class s ON s.relnamespace=n.oid AND s.relname='spatial_ref_sys' AND s.relkind='r'
    JOIN pg_type g ON g.typnamespace=n.oid AND g.typname='geography'
    JOIN pg_proc f ON f.oid=to_regprocedure('public.get_duels_nearby(float8,float8,float8)')
    WHERE e.extname='postgis' AND n.nspname IN ('public','extensions')
      AND (SELECT count(*) FROM pg_depend d
           WHERE d.refclassid='pg_extension'::regclass AND d.refobjid=e.oid AND d.deptype='e'
             AND ((d.classid='pg_class'::regclass AND d.objid=s.oid)
               OR (d.classid='pg_type'::regclass AND d.objid=g.oid)))=2
      AND has_schema_privilege('authenticated',n.oid,'USAGE')
      AND has_schema_privilege('authenticated','public','USAGE')
      AND NOT EXISTS (
        SELECT FROM pg_roles r WHERE r.rolname IN ('anon','authenticated')
          AND (has_schema_privilege(r.oid,n.oid,'CREATE')
               OR has_schema_privilege(r.oid,'public','CREATE')
               OR has_table_privilege(r.oid,s.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN')
               OR has_any_column_privilege(r.oid,s.oid,'INSERT,UPDATE,REFERENCES')))
      AND (SELECT count(*) FROM pg_attribute a
           WHERE a.attrelid IN ('public.users'::regclass,'public.duels'::regclass)
             AND a.attname='location' AND NOT a.attisdropped AND a.atttypid=g.oid)=2
      AND f.prokind='f' AND f.provolatile='s' AND NOT f.prosecdef AND f.proretset AND f.prorettype='public.duels'::regtype
      AND f.proargnames=ARRAY['lat','lng','radius_km']
      AND f.prolang=(SELECT oid FROM pg_language WHERE lanname='sql')
      AND has_function_privilege('authenticated',f.oid,'EXECUTE')
      AND f.proconfig=ARRAY['search_path=pg_catalog, public']
      AND encode(sha256(convert_to(f.prosrc,'UTF8')),'hex')=CASE n.nspname
        WHEN 'public' THEN '84bbd1a6b46fbd08248ea687a7dd660c2b3edd90277715cf2f09605545687c0f'
        WHEN 'extensions' THEN '1da440c0c425809f4efc7fdc02f22ee49acfaf2e657b0b5c51e3a6896f8a8a9c'
      END
      AND (SELECT count(*) FROM pg_proc p JOIN pg_depend d
             ON d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e'
            AND d.refclassid='pg_extension'::regclass AND d.refobjid=e.oid
           WHERE p.pronamespace=n.oid AND has_function_privilege('authenticated',p.oid,'EXECUTE')
             AND p.oid IN (
               to_regprocedure(format('%I.st_makepoint(float8,float8)',n.nspname)),
               to_regprocedure(format('%1$I.geography(%1$I.geometry)',n.nspname)),
               to_regprocedure(format('%1$I.st_dwithin(%1$I.geography,%1$I.geography,float8,bool)',n.nspname))
             ))=3
  ) THEN RAISE EXCEPTION 'Invalid PostGIS discovery contract' USING ERRCODE='RNGEO'; END IF;


  -- Comparing two identical but unusable publications is insufficient.
  -- The 951 schema publishes complete duel rows for discovery and Ready.
  -- Require the existing primary-key identity, never full old row images.
  IF NOT EXISTS (
    SELECT FROM pg_publication p
      JOIN pg_publication_rel r ON r.prpubid=p.oid
      JOIN pg_class c ON c.oid=r.prrelid
      JOIN pg_index i ON i.indrelid=c.oid AND i.indisprimary AND i.indisvalid
      JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='id' AND NOT a.attisdropped
      WHERE p.pubname='supabase_realtime' AND p.pubinsert AND p.pubupdate
        AND NOT p.puballtables AND c.oid='public.duels'::regclass
        AND c.relreplident='d' AND i.indnkeyatts=1 AND i.indkey[0]=a.attnum
        AND r.prqual IS NULL AND r.prattrs IS NULL
  ) OR EXISTS (
    SELECT FROM pg_publication_tables published WHERE published.pubname='supabase_realtime'
      AND published.schemaname=ANY(schemas) AND (published.schemaname,published.tablename)<>('public','duels')
  ) THEN RAISE EXCEPTION 'Unexpected duel publication' USING ERRCODE='RN442'; END IF;

  -- Compare every ordinary table, including Auth and empty partitions. ONLY
  -- prevents counting descendants twice. Sorting fixed-size hashes preserves
  -- multiplicity without relying on physical order or logging individual rows.
  FOR t IN SELECT n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity,
                  pg_get_userbyid(c.relowner) AS owner
           FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE c.relnamespace=ANY(schema_ids) AND c.relkind IN ('r','p')
           ORDER BY n.nspname::text COLLATE "C", c.relname::text COLLATE "C"
  LOOP
    EXECUTE format($rows$
      SELECT encode(sha256(coalesce(string_agg(h,''::bytea ORDER BY h),''::bytea)),'hex')
      FROM (SELECT sha256(convert_to((r.*)::text,'UTF8')) AS h FROM ONLY %I.%I r) hashed_rows
    $rows$,t.nspname,t.relname) INTO STRICT digest;
    manifest := manifest || to_jsonb(t)::text || digest;
  END LOOP;

  -- Sequence allocation is not transactional. Read only under the same
  -- external write pause as the restore. The WAL cache is not logical state.
  FOR t IN SELECT n.nspname,c.relname,pg_get_userbyid(c.relowner) AS owner,
                  s.seqtypid::regtype::text AS type_name,s.seqstart,s.seqincrement,
                  s.seqmax,s.seqmin,s.seqcache,s.seqcycle,
                  d.refobjid::regclass::text AS owned_table,a.attname AS owned_column,d.deptype
           FROM pg_sequence s JOIN pg_class c ON c.oid=s.seqrelid
           JOIN pg_namespace n ON n.oid=c.relnamespace
           LEFT JOIN pg_depend d ON d.classid='pg_class'::regclass AND d.objid=c.oid
             AND d.refclassid='pg_class'::regclass AND d.refobjsubid>0 AND d.deptype IN ('a','i')
           LEFT JOIN pg_attribute a ON a.attrelid=d.refobjid AND a.attnum=d.refobjsubid
           WHERE c.relnamespace=ANY(schema_ids)
           ORDER BY n.nspname::text COLLATE "C", c.relname::text COLLATE "C"
  LOOP
    EXECUTE format('SELECT jsonb_build_array(last_value,is_called) FROM %I.%I',t.nspname,t.relname)
      INTO STRICT sequence_state;
    manifest := manifest || to_jsonb(t)::text || sequence_state::text;
  END LOOP;

  -- Compare names and definitions, never cluster-local object identifiers.
  -- Extension routines are installed by the extension, not the app dump.
  WITH routines AS (
    SELECT p.oid,p.oid::regprocedure::text AS signature,p.proowner,p.proacl
      FROM pg_proc p
      WHERE p.pronamespace=ANY(schema_ids) AND p.prokind IN ('f','p','w')
        AND NOT EXISTS(SELECT FROM pg_depend d WHERE d.classid='pg_proc'::regclass
                       AND d.objid=p.oid AND d.deptype='e')
  )
  SELECT encode(sha256(convert_to(manifest || coalesce(string_agg(item,'' ORDER BY item COLLATE "C"),''),'UTF8')),'hex')
    INTO STRICT digest
    FROM (
      SELECT to_jsonb(p)::text AS item FROM pg_policies p WHERE schemaname=ANY(schemas)
      UNION ALL
      SELECT jsonb_build_array('gateway_membership',pg_get_userbyid(m.roleid),
                 pg_get_userbyid(m.grantor),m.set_option,m.inherit_option,m.admin_option)::text
        FROM pg_auth_members m WHERE m.member='authenticator'::regrole
      UNION ALL
      -- Compare grants by role name, independent of the recovery database name.
      -- A direct grant can mask a lost PUBLIC grant and vice versa.
      SELECT jsonb_build_array('database_connect',pg_get_userbyid(a.grantor),
                 CASE WHEN a.grantee=0 THEN NULL ELSE pg_get_userbyid(a.grantee) END,
                 a.is_grantable)::text
        FROM pg_database d
        CROSS JOIN LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
        WHERE d.datname=current_database() AND a.privilege_type='CONNECT'
      UNION ALL
      -- Preserve optional event flags across recovery without enabling them.
      SELECT jsonb_build_array('publication',p.pubname,pg_get_userbyid(p.pubowner),
                 p.pubinsert,p.pubupdate,p.pubdelete,p.pubtruncate,p.pubviaroot)::text
        FROM pg_publication p WHERE p.pubname='supabase_realtime'
      UNION ALL
      SELECT jsonb_build_array('extension',extname,extversion,extnamespace::regnamespace::text)::text
        FROM pg_extension WHERE extnamespace=ANY(schema_ids) OR extname='postgis'
      UNION ALL
      SELECT jsonb_build_array('schema',nspname,pg_get_userbyid(nspowner))::text
        FROM pg_namespace WHERE oid=ANY(schema_ids)
      UNION ALL
      -- Inspect definitions without executing views. Options such as
      -- security_invoker affect access even when the query is unchanged.
      SELECT jsonb_build_array('view',c.oid::regclass::text,c.relkind,
                 pg_get_userbyid(c.relowner),c.relispopulated,pg_get_viewdef(c.oid,false),
                 ARRAY(SELECT val FROM unnest(c.reloptions) AS opts(val)
                       ORDER BY val COLLATE "C"))::text
        FROM pg_class c WHERE c.relnamespace=ANY(schema_ids) AND c.relkind IN ('v','m')
      UNION ALL
      -- Global defaults apply in all schemas. Keep an explicit empty ACL
      -- distinct from no override, and name both the owner and the grantor.
      SELECT jsonb_build_array('default_grant',pg_get_userbyid(d.defaclrole),
                 n.nspname,d.defaclobjtype,pg_get_userbyid(a.grantor),
                 CASE WHEN a.grantee=0 THEN NULL ELSE pg_get_userbyid(a.grantee) END,
                 a.privilege_type,a.is_grantable)::text
        FROM pg_default_acl d
        LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
        LEFT JOIN LATERAL aclexplode(d.defaclacl) a ON true
        WHERE d.defaclnamespace=0 OR d.defaclnamespace=ANY(schema_ids)
      UNION ALL
      SELECT jsonb_build_array('routine',signature,pg_get_userbyid(proowner),pg_get_functiondef(oid))::text
        FROM routines
      UNION ALL
      SELECT jsonb_build_array('trigger',tgrelid::regclass::text,tgenabled,pg_get_triggerdef(oid))::text
        FROM pg_trigger WHERE NOT tgisinternal
         AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace=ANY(schema_ids))
      UNION ALL
      SELECT jsonb_build_array('index',pg_get_indexdef(indexrelid),indisvalid,indisready,indisreplident)::text
        FROM pg_index WHERE indrelid IN (SELECT oid FROM pg_class WHERE relnamespace=ANY(schema_ids))
      UNION ALL
      SELECT jsonb_build_array('constraint',conrelid::regclass::text,conname,convalidated,pg_get_constraintdef(oid))::text
        FROM pg_constraint WHERE connamespace=ANY(schema_ids)
      UNION ALL
      -- Compare empty tables too, including columns without grants.
      SELECT jsonb_build_array('column',a.attrelid::regclass::text,a.attname,
                 row_number() OVER (PARTITION BY a.attrelid ORDER BY a.attnum),
                 format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
                 pg_get_expr(d.adbin,d.adrelid))::text
        FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
        LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
        WHERE c.relnamespace=ANY(schema_ids)
          AND c.relkind IN ('r','p','v','m') AND a.attnum>0 AND NOT a.attisdropped
      UNION ALL
      -- information_schema can omit grants between other roles.
      SELECT jsonb_build_array('grant',g.kind,g.object_name,g.col,pg_get_userbyid(a.grantor),
                 CASE WHEN a.grantee=0 THEN NULL ELSE pg_get_userbyid(a.grantee) END,
                 a.privilege_type,a.is_grantable)::text
        FROM (
          SELECT 'relation' AS kind,oid::regclass::text AS object_name,NULL::name AS col,
                 coalesce(relacl,acldefault(CASE WHEN relkind='S' THEN 's' ELSE 'r' END::"char",relowner)) AS acl
            FROM pg_class WHERE relkind IN ('r','p','S','v','m') AND relnamespace=ANY(schema_ids)
          UNION ALL
          SELECT 'schema',nspname::text,NULL,coalesce(nspacl,acldefault('n',nspowner))
            FROM pg_namespace WHERE oid=ANY(schema_ids)
          UNION ALL
          SELECT 'routine',signature,NULL,coalesce(proacl,acldefault('f',proowner)) FROM routines
          UNION ALL
          SELECT 'column',a.attrelid::regclass::text,a.attname,a.attacl FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
            WHERE c.relnamespace=ANY(schema_ids)
              AND c.relkind IN ('r','p','v','m') AND a.attnum>0 AND NOT a.attisdropped
        ) g CROSS JOIN LATERAL aclexplode(g.acl) a
    ) details;
  PERFORM set_config('runnit.restore_inventory',digest,true);
END
$inventory$;
SELECT encode(sha256(convert_to(system_identifier::text,'UTF8')),'hex'),
       current_setting('runnit.restore_inventory') FROM pg_control_system();
ROLLBACK;
