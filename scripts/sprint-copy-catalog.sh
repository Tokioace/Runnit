# Local 951 recovery only. No management API, URLs, dump files or client
# input in the correction. Never install this as a hosted migration.
copy_catalog_sql() {
  cat <<'SQL'
RESET ROLE;
SET LOCAL search_path = pg_catalog;
CREATE INDEX IF NOT EXISTS idx_users_created_at_desc ON auth.users USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_email ON auth.users USING btree (email);
CREATE INDEX IF NOT EXISTS idx_users_last_sign_in_at_desc ON auth.users USING btree (last_sign_in_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_name ON auth.users USING btree (((raw_user_meta_data ->> 'name'::text)))
  WHERE ((raw_user_meta_data ->> 'name'::text) IS NOT NULL);
DO $profile$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass
                 AND tgname='on_auth_user_created') THEN
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
  END IF;
END
$profile$;

SET LOCAL ROLE postgres;
-- Remove only client grants added by the local bootstrap. A missing grant,
-- an unexpected grantor or any other difference must fail the final check.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.account_deletion_requests, public.archived_personal_duel_times,
  public.duel_results, public.duels, public.ghost_run_sessions, public.ghost_runs,
  public.runner_ranking_regions, public.runner_stats_preferences, public.users FROM anon;
-- PostgreSQL also revokes column-level ACLs when revoking a table
-- privilege. Preserve only direct, non-delegable grants already present
-- for the authenticated role on these specific 951 fields.
DO $columns$
DECLARE
  restore text[];
  stmt text;
BEGIN
  SELECT array_agg(format('GRANT %s (%I) ON TABLE public.%I TO authenticated',
                          acl.privilege_type, a.attname, c.relname))
    INTO restore
    FROM pg_attribute a
    JOIN pg_class c ON c.oid=a.attrelid
    CROSS JOIN LATERAL aclexplode(a.attacl) acl
    WHERE c.relnamespace='public'::regnamespace AND c.relkind='r'
      AND a.attnum>0 AND NOT a.attisdropped AND NOT acl.is_grantable
      AND acl.grantor='postgres'::regrole AND acl.grantee='authenticated'::regrole
      AND ((c.relname='account_deletion_requests' AND
             ((acl.privilege_type='INSERT' AND a.attname='user_id') OR
              (acl.privilege_type='SELECT' AND a.attname IN ('requested_at','user_id'))))
        OR (c.relname='duels' AND
             ((acl.privilege_type='INSERT' AND a.attname IN
               ('host_user_id','location','max_distance_km','status','target_distance_m')) OR
              (acl.privilege_type='UPDATE' AND a.attname='status')))
        OR (c.relname='users' AND acl.privilege_type='SELECT'
             AND a.attname IN ('id','leaderboard_opt_in','username')));
  REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.account_deletion_requests,
    public.archived_personal_duel_times, public.duel_results, public.duels, public.ghost_run_sessions,
    public.ghost_runs, public.runner_ranking_regions, public.runner_stats_preferences, public.users FROM authenticated;
  REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE public.account_deletion_requests FROM authenticated;
  REVOKE INSERT, UPDATE, DELETE ON TABLE public.archived_personal_duel_times, public.duel_results FROM authenticated;
  REVOKE INSERT, UPDATE ON TABLE public.duels FROM authenticated;
  REVOKE UPDATE ON TABLE public.ghost_run_sessions FROM authenticated;
  REVOKE SELECT, DELETE ON TABLE public.users FROM authenticated;
  FOREACH stmt IN ARRAY coalesce(restore,ARRAY[]::text[]) LOOP
    EXECUTE stmt;
  END LOOP;
END
$columns$;
REVOKE EXECUTE ON FUNCTION public.abort_duel(uuid), public.get_duel_results(uuid),
  public.get_duels_nearby(double precision,double precision,double precision), public.get_top_ghost_runs(text,integer),
  public.join_duel(uuid), public.ready_for_duel(uuid),
  public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)
  FROM anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user(), public.runnit_close_stale_duels()
  FROM anon, authenticated;
SQL
}

# One psql session. Both complete inventories run under the same role as
# the read-only verifier. Never send a source fingerprint to PostgreSQL.
copy_catalog_inventory() {
  sed -e '/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;$/d' \
      -e '/^ROLLBACK;$/d' sprint_restore_inventory.sql
}

copy_catalog_session() {
  local_docker exec -i "$cid" env -i \
    PATH=/usr/local/bin:/usr/bin:/bin:/usr/lib/postgresql/17/bin:/usr/local/pgsql/bin \
    PGCONNECT_TIMEOUT=10 psql -X -qAtw -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate \
    -h /var/run/postgresql -U supabase_admin -d postgres -f -
}

# The snapshot is still open. Report only fixed labels, then abort even
# if the extra inspection itself fails. Never echo a database error line.
catalog_remaining() {
  local detail i j
  local -a actual
  [[ ${mode:-} == --diagnose-linked ]] || return 0
  python3 -I -B ../../scripts/sprint-linked-read.py --sections-sql |
    sed -e '/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;$/d' \
        -e '/^ROLLBACK;$/d' >&"$writefd" || return 1
  IFS= read -r -t 90 -u "$readfd" detail || return 1
  [[ $detail =~ ^[a-f0-9]{64}\|[a-f0-9]{64}(:[a-f0-9]{64}){27}(:(0|[1-9][0-9]{0,8})-[a-f0-9]{64}){29}$ ]] || return 1
  IFS=: read -r -a actual <<< "${detail#*|}"
  for ((i=1;i<${#names[@]};i++)); do
    if [[ ${src[i]} != "${actual[i]}" ]]; then echo "REST ${names[i]}" >&2; fi
  done
  for j in "${!groups[@]}"; do
    i=$((${#names[@]}+j))
    if [[ ${src[i]} != "${actual[i]}" ]]; then echo "REST ${groups[j]}" >&2; fi
  done
}

# On any error, close stdin without sending COMMIT. psql exits and the
# backend aborts the transaction. No arbitrary SQL or identifiers in args.
align_copy() (
  set +x
  set -euo pipefail
  local original=$1 expected=$2 before after writefd readfd pid answer fresh
  [[ $original =~ ^[0-9a-f]{64}\|[0-9a-f]{64}$ && $expected =~ ^[0-9a-f]{64}$ ]] || exit 1
  [[ $(sha256sum sprint_restore_inventory.sql) == '7655a58a429ae59b53ba7e34bece1aaf2655b3f3561e0b52ad07e5ab1bf4f1d0  sprint_restore_inventory.sql' ]] || exit 1
  isolated "$cid" || exit 1
  coproc COPY_DB { copy_catalog_session; }
  pid=$COPY_DB_PID
  writefd=${COPY_DB[1]}
  readfd=${COPY_DB[0]}
  trap 'exec {writefd}>&-; wait "$pid" || true' EXIT
  {
    echo 'BEGIN ISOLATION LEVEL REPEATABLE READ;'
    echo "SET LOCAL client_min_messages=error; SET LOCAL idle_in_transaction_session_timeout='180s';"
    echo 'SET LOCAL ROLE postgres;'
    copy_catalog_inventory
  } >&"$writefd"
  IFS= read -r -t 90 -u "$readfd" before && [[ $before == "$original" ]] ||
    { echo STOP_KOPIE_VORHER >&2; exit 1; }
  copy_catalog_sql >&"$writefd"
  copy_catalog_inventory >&"$writefd"
  IFS= read -r -t 90 -u "$readfd" after || { echo STOP_KOPIE_LESEN >&2; exit 1; }
  if ! [[ $after =~ ^[0-9a-f]{64}\|[0-9a-f]{64}$ ]]; then
    case "$after" in
      *42501*) echo STOP_KOPIE_RECHTE >&2 ;;
      *42883*) echo STOP_KOPIE_FUNKTION >&2 ;;
      *55P03*) echo STOP_KOPIE_SPERRUNG >&2 ;;
      *) echo STOP_KOPIE_SQL >&2 ;;
    esac
    exit 1
  fi
  if [[ $after != "${original%%|*}|$expected" ]]; then
    catalog_remaining || echo STOP_DETAIL >&2
    echo STOP_KOPIE_ABWEICHEND >&2
    exit 1
  fi
  fresh=$(inventory runnit_beta_source) && [[ $fresh == "$source_before" ]] ||
    { echo STOP_SERVER_GEAENDERT >&2; exit 1; }
  isolated "$cid" || { echo STOP_NETZ >&2; exit 1; }
  printf '%s\n' 'COMMIT;' '\echo SAVED' >&"$writefd"
  IFS= read -r -t 30 -u "$readfd" answer && [[ $answer == SAVED ]] ||
    { echo STOP_SPEICHERSTATUS_UNKLAR >&2; exit 1; }
)
