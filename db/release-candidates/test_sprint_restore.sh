#!/usr/bin/env bash
# Runs inside the existing disposable PostGIS container. No exported dump.
set -euo pipefail
[[ ${POSTGRES_DB:-} == runnit_schema_test && ${POSTGRES_USER:-} == postgres ]]
cd /tmp/db/release-candidates
export PGHOST=/var/run/postgresql PGUSER=postgres PGPORT=5432
source_db=runnit_951_source
restored_db=runnit_951_restored
sql=(psql -X -qAt -v ON_ERROR_STOP=1)
# createdb refuses an existing name. Both copies live only until the
# workflow removes this private, networkless container and its volume.
createdb --template=runnit_schema_test "$source_db"
"${sql[@]}" -d "$source_db" <<'SQL'
BEGIN;
SET LOCAL test.seed_951='runnit_951_source';
\ir test_seed_951.sql
\ir test_sprint_inline_951.sql
RESET ROLE;
-- Model only the Auth relationships and permissions. Never create secrets.
CREATE ROLE supabase_auth_admin LOGIN;
GRANT USAGE ON SCHEMA auth TO supabase_auth_admin;
CREATE TABLE auth.identities(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, provider text NOT NULL);
CREATE TABLE auth.refresh_tokens(id bigserial PRIMARY KEY, session_id uuid REFERENCES auth.sessions(id) ON DELETE CASCADE,
                                 user_id varchar(255), revoked boolean);
INSERT INTO auth.identities SELECT id,'email' FROM auth.users;
INSERT INTO auth.refresh_tokens(session_id,user_id,revoked) SELECT id,user_id::text,false FROM auth.sessions ORDER BY id;
ALTER TABLE auth.users OWNER TO supabase_auth_admin;
ALTER TABLE auth.sessions OWNER TO supabase_auth_admin;
ALTER TABLE auth.identities OWNER TO supabase_auth_admin;
ALTER TABLE auth.refresh_tokens OWNER TO supabase_auth_admin;
ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.refresh_tokens ENABLE ROW LEVEL SECURITY;
UPDATE public.users SET leaderboard_opt_in=false WHERE id IN
 ('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072');
-- Fill the other four account-linked tables before either restore. These
-- rows are synthetic. No external service processes deletion requests.
INSERT INTO public.ghost_runs(user_id,city,time_ms)
 VALUES ('00000000-0000-4000-8000-000000000071','Recovery',13241);
INSERT INTO public.archived_personal_duel_times(user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m)
 VALUES ('00000000-0000-4000-8000-000000000071','2026-12-01 08:00:00+00',100,14712,51,100.25);
INSERT INTO public.account_deletion_requests(user_id,requested_at)
 VALUES ('00000000-0000-4000-8000-000000000072','2026-12-01 09:00:00+00');
SET LOCAL ROLE authenticated;
INSERT INTO public.runner_ranking_regions(user_id,country_code,city_id,city_name)
 VALUES (auth.uid(),'ZZ','osm:N:951','Recovery');
INSERT INTO public.runner_stats_preferences(user_id,weekly_distance_goal_m) VALUES(auth.uid(),3000);
COMMIT;
SQL

fingerprint() {
  "${sql[@]}" -d "$1" -f test_sprint_restore_check.sql | sha256sum
}
expected=$(fingerprint "$source_db")
createdb --template=template0 "$restored_db"
pg_dump --format=custom --dbname="$source_db" |
  pg_restore --single-transaction --exit-on-error --dbname="$restored_db"
actual=$(fingerprint "$restored_db")
if [[ "$actual" != "$expected" ]]; then
  echo '951 restore changed the synthetic histories or access rules' >&2
  exit 1
fi
echo '[sprint-restore] committed 951 fixture restored into an empty database and verified'
# Run the same read-only inventory on both fixture databases. The operator
# wrapper rejects this layout because CI shares one PostgreSQL cluster.
inventory() {
  local result
  result=$("${sql[@]}" -d "$1" -f sprint_restore_inventory.sql) || return 1
  [[ $result =~ ^[a-f0-9]{64}\|[a-f0-9]{64}$ ]] || return 1
  printf '%s' "${result#*|}"
}
expect_connect_refusal() {
  local report
  if report=$("${sql[@]}" -d "$1" -v VERBOSITY=sqlstate -f sprint_restore_inventory.sql 2>&1) ||
     [[ $report != *RNCON ]]; then
    echo 'Expected PostgREST CONNECT refusal' >&2
    exit 1
  fi
}
# Cluster roles are absent from a single-database dump. Test the login
# attributes in this disposable networkless cluster without credentials.
expect_connect_refusal "$restored_db"
"${sql[@]}" -d runnit_schema_test -c 'CREATE ROLE authenticator NOLOGIN NOINHERIT'
expect_connect_refusal "$restored_db"
"${sql[@]}" -d runnit_schema_test -c 'ALTER ROLE authenticator LOGIN'
expect_connect_refusal "$restored_db"
"${sql[@]}" -d runnit_schema_test -c 'GRANT authenticated TO authenticator'
expect_connect_refusal "$restored_db"
"${sql[@]}" -d runnit_schema_test -c 'GRANT anon TO authenticator'
expect_connect_refusal "$restored_db"
"${sql[@]}" -d runnit_schema_test -c 'GRANT service_role TO authenticator WITH INHERIT FALSE, SET TRUE'
inventory "$restored_db" >/dev/null
for target in anon authenticated service_role; do
  for option in 'INHERIT TRUE' 'SET FALSE' 'ADMIN TRUE'; do
    "${sql[@]}" -d runnit_schema_test -c "GRANT $target TO authenticator WITH $option"
    expect_connect_refusal "$restored_db"
    "${sql[@]}" -d runnit_schema_test -c "GRANT $target TO authenticator WITH INHERIT FALSE, SET TRUE, ADMIN FALSE"
    inventory "$restored_db" >/dev/null
  done
done
echo '[sprint-inventory] gateway membership, explicit role switch and inheritance checked'
for restriction in 'NOLOGIN' 'LOGIN CONNECTION LIMIT 0' 'CONNECTION LIMIT -1 BYPASSRLS'; do
  "${sql[@]}" -d runnit_schema_test -c "ALTER ROLE authenticator $restriction"
  expect_connect_refusal "$restored_db"
done
"${sql[@]}" -d runnit_schema_test -c 'ALTER ROLE authenticator NOBYPASSRLS'
# Only this isolated fixture cluster has these disposable NOLOGIN roles.
# Check each independently, before the baseline fingerprint and upgrade.
for client_role in anon authenticated; do
  "${sql[@]}" -d runnit_schema_test -c "ALTER ROLE $client_role BYPASSRLS"
  expect_connect_refusal "$restored_db"
  flags=$("${sql[@]}" -d "$restored_db" -f sprint_slot_input_preflight.sql)
  [[ $flags == 't|t|t|t|t|t|t|t|f|t|t|t|t|t|t|t|t|t' ]]
  if report=$("${sql[@]}" -d "$restored_db" -v VERBOSITY=sqlstate -c BEGIN \
     -f upgrade_sprint_slots.sql -c ROLLBACK 2>&1) || [[ $report != *RNRLS ]]; then
    echo 'Expected client policy refusal before changing sprint rules' >&2
    exit 1
  fi
  "${sql[@]}" -d runnit_schema_test -c "ALTER ROLE $client_role NOBYPASSRLS"
done
echo '[sprint-inventory] client RLS bypass rejected on restore, input and locked upgrade'
expect_auth_refusal() {
  local report
  if report=$("${sql[@]}" -d "$1" -v VERBOSITY=sqlstate -f sprint_restore_inventory.sql 2>&1) ||
     [[ $report != *RNAUT ]]; then
    echo 'Expected Auth access refusal' >&2
    exit 1
  fi
}
for restriction in 'NOLOGIN' 'LOGIN CONNECTION LIMIT 0' 'CONNECTION LIMIT -1 BYPASSRLS'; do
  "${sql[@]}" -d runnit_schema_test -c "ALTER ROLE supabase_auth_admin $restriction"
  expect_auth_refusal "$restored_db"
done
"${sql[@]}" -d runnit_schema_test -c 'ALTER ROLE supabase_auth_admin NOBYPASSRLS'
original_inventory=$(inventory "$source_db")
restored_inventory=$(inventory "$restored_db")
[[ $original_inventory == "$restored_inventory" ]]
# Run the operator's two transactions unchanged, using only local fixtures.
check_951_report() {
  local report
  report=$("${sql[@]}" -d "$1" -f sprint_restore_951.sql)
  [[ $report == "$2"$'\n'* ]]
  [[ ${report#*$'\n'} =~ ^[a-f0-9]{64}\|[a-f0-9]{64}$ ]]
}
valid_flags=t
for ((i=1;i<18;i++)); do valid_flags+='|t'; done
check_951_report "$source_db" "$valid_flags"
check_951_report "$restored_db" "$valid_flags"
# Isolate the negative controls so that neither source nor restore is edited.
createdb --template="$restored_db" runnit_951_drift
# Each mutation uses a separate connection. The expected error rolls back
# the whole transaction. Reject unrelated SQL errors.
reject_inventory() {
  local report
  if report=$({
    printf 'BEGIN;\n%s;\n' "$2"
    sed '/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;$/d' sprint_restore_inventory.sql
  } | "${sql[@]}" -d runnit_951_drift -v VERBOSITY=sqlstate 2>&1) ||
     [[ $report != *"$1" ]]; then
    echo "Expected inventory refusal $1 in synthetic probe" >&2
    exit 1
  fi
}
reject_geo() { reject_inventory RNGEO "$1"; }
reject_geo 'GRANT UPDATE(srid) ON public.spatial_ref_sys TO anon'
reject_geo 'GRANT TRUNCATE ON public.spatial_ref_sys TO authenticated'
reject_geo 'GRANT CREATE ON SCHEMA public TO anon'
reject_geo 'REVOKE EXECUTE ON FUNCTION public.st_makepoint(float8,float8) FROM PUBLIC,authenticated'
reject_geo 'REVOKE EXECUTE ON FUNCTION public.st_dwithin(public.geography,public.geography,float8,bool) FROM PUBLIC,authenticated'
reject_geo 'REVOKE EXECUTE ON FUNCTION public.geography(public.geometry) FROM PUBLIC,authenticated'
reject_geo 'ALTER FUNCTION public.get_duels_nearby(float8,float8,float8) SET search_path=pg_catalog'
reject_geo 'ALTER FUNCTION public.get_duels_nearby(float8,float8,float8) SECURITY DEFINER'
reject_geo 'REVOKE EXECUTE ON FUNCTION public.get_duels_nearby(float8,float8,float8) FROM PUBLIC,authenticated'
[[ $(inventory runnit_951_drift) == "$restored_inventory" ]]
echo '[sprint-inventory] spatial reference privileges, discovery RPC and PostGIS dependencies checked'

# The account fixture above has the same two IDs in auth.users and
# public.users. Row existence alone cannot detect a misdirected FK.
reject_history() { reject_inventory RNHIS "$1"; }
reject_history 'ALTER TABLE public.ghost_run_sessions DISABLE TRIGGER ALL'
reject_history 'ALTER TABLE public.duels DISABLE TRIGGER ALL'
reject_history 'ALTER TABLE public.duels DROP CONSTRAINT duels_challenger_user_id_fkey,
  ADD FOREIGN KEY (challenger_user_id) REFERENCES public.users(id) ON DELETE CASCADE'
reject_history 'ALTER TABLE public.runner_stats_preferences DROP CONSTRAINT runner_stats_preferences_user_id_fkey,
  ADD FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE'
reject_history 'ALTER TABLE public.archived_personal_duel_times DROP CONSTRAINT archived_personal_duel_times_user_id_fkey,
  ADD FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE NOT VALID'
reject_history 'ALTER TABLE public.ghost_run_sessions ALTER COLUMN user_id DROP NOT NULL'
reject_history 'ALTER TABLE public.ghost_runs DROP CONSTRAINT ghost_runs_user_id_fkey'
reject_history 'ALTER TABLE public.runner_ranking_regions ALTER CONSTRAINT runner_ranking_regions_user_id_fkey DEFERRABLE'
reject_history 'ALTER TABLE public.account_deletion_requests DROP CONSTRAINT account_deletion_requests_user_id_fkey'
# Model an interrupted load followed by trigger re-enablement. Every
# mutation targets an existing row only in this disposable database.
for field in duels.host_user_id duels.challenger_user_id duel_results.duel_id duel_results.user_id \
             ghost_run_sessions.user_id runner_stats_preferences.user_id ghost_runs.user_id \
             archived_personal_duel_times.user_id runner_ranking_regions.user_id account_deletion_requests.user_id; do
  relation=public.${field%.*}
  reject_history "ALTER TABLE $relation DISABLE TRIGGER ALL;
    UPDATE $relation SET ${field#*.}='00000000-0000-4000-8000-000000000999'
      WHERE ctid=(SELECT ctid FROM $relation LIMIT 1);
    ALTER TABLE $relation ENABLE TRIGGER ALL"
done
# A legitimately nullable 951 field is different from an orphan. Check
# this inside a transaction ending with the inventory's own rollback.
{
  printf '%s\n' 'BEGIN;' "INSERT INTO public.ghost_runs(user_id,city,time_ms) VALUES(NULL,'Fixture',12340);"
  sed '/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;$/d' sprint_restore_inventory.sql
} | "${sql[@]}" -d runnit_951_drift >/dev/null
[[ $(inventory runnit_951_drift) == "$restored_inventory" ]]
echo '[sprint-inventory] ten runner links verified, nine structural changes and ten orphaned references rejected'

# Both individual FKs are valid for this third runner. The profile trigger
# must run, and the substitution must preserve the number of results.
reject_history "INSERT INTO auth.users(id,email,raw_user_meta_data)
    VALUES('00000000-0000-4000-8000-000000000073','slot-c@example.invalid','{}');
  UPDATE public.duel_results SET user_id='00000000-0000-4000-8000-000000000073'
    WHERE user_id='00000000-0000-4000-8000-000000000072'"
reject_history 'UPDATE public.duel_results SET duel_id=NULL'
reject_history 'UPDATE public.duel_results SET user_id=NULL'
# The legacy migrations can leave two equivalent indexes. A partial
# replacement only covers some finishes, even if both rows qualify today.
reject_history 'DROP INDEX public.duel_results_one_per_runner, public.duel_results_one_per_runner_uidx;
  CREATE UNIQUE INDEX duel_results_one_per_runner ON public.duel_results(duel_id,user_id) WHERE time_ms>0'
# Keep the host result after the challenger is gone. One full index in
# the opposite order still enforces the same pair uniqueness.
{
  cat <<'SQL'
BEGIN;
DROP INDEX public.duel_results_one_per_runner, public.duel_results_one_per_runner_uidx;
CREATE UNIQUE INDEX fixture_runner_pair ON public.duel_results(user_id,duel_id);
DELETE FROM public.duel_results WHERE user_id='00000000-0000-4000-8000-000000000072';
ALTER TABLE public.duels DISABLE TRIGGER USER;
UPDATE public.duels SET challenger_user_id=NULL;
ALTER TABLE public.duels ENABLE TRIGGER USER;
SQL
  sed '/^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;$/d' sprint_restore_inventory.sql
} | "${sql[@]}" -d runnit_951_drift >/dev/null
[[ $(inventory runnit_951_drift) == "$restored_inventory" ]]
echo '[sprint-inventory] foreign runner, incomplete results and partial uniqueness rejected, single host finish preserved'

# The cross-version history stream has its own projection. Ensure that
# changing one value without changing row counts is observable there too.
probe_history() {
  "${sql[@]}" -d runnit_951_drift -c "BEGIN; SET LOCAL timezone='UTC'; $1" \
    -f test_sprint_history_rows.sql -c ROLLBACK | sha256sum
}
unchanged=$(probe_history '')
for mutation in 'UPDATE public.ghost_runs SET time_ms=time_ms+1' \
                'UPDATE public.archived_personal_duel_times SET time_ms=time_ms+1' \
                "UPDATE public.runner_ranking_regions SET city_name='Different'" \
                "UPDATE public.account_deletion_requests SET requested_at=requested_at+interval '1 second'"; do
  modified=$(probe_history "$mutation")
  [[ $modified != "$unchanged" ]]
done
reverted=$(probe_history '')
[[ $reverted == "$unchanged" ]]
echo '[sprint-restore] four independent history changes detected with equal row counts, original state after rollback'

"${sql[@]}" -d runnit_951_drift -c 'UPDATE public.ghost_run_sessions SET elapsed_ms=elapsed_ms+1'
changed_time=$(inventory runnit_951_drift)
[[ $changed_time != "$original_inventory" ]]
"${sql[@]}" -d runnit_951_drift -c 'REVOKE DELETE ON public.duels FROM authenticated'
changed_acl=$(inventory runnit_951_drift)
[[ $changed_acl != "$changed_time" ]]
"${sql[@]}" -d runnit_951_drift -c "UPDATE auth.sessions SET not_after=now()"
changed_auth=$(inventory runnit_951_drift)
[[ $changed_auth != "$changed_acl" ]]
echo '[sprint-inventory] matching restore, one millisecond, grant and session differences detected'

# Change only the third, disposable copy. Compare each step to its immediate
# predecessor, so an earlier mismatch cannot hide a missing inventory check.
previous=$changed_auth
check_drift() {
  local current
  "${sql[@]}" -d runnit_951_drift -c "$1" >/dev/null
  current=$(inventory runnit_951_drift)
  [[ $current != "$previous" ]] || { echo "Inventory missed $2" >&2; exit 1; }
  previous=$current
}
# PUBLIC initially supplies CONNECT. Change only this clone's database ACL.
check_drift 'GRANT CONNECT ON DATABASE runnit_951_drift TO authenticator' 'direct grant alongside PUBLIC'
check_drift 'GRANT CONNECT ON DATABASE runnit_951_drift TO authenticator WITH GRANT OPTION' 'CONNECT grant option'
"${sql[@]}" -d runnit_951_drift -c 'REVOKE CONNECT ON DATABASE runnit_951_drift FROM PUBLIC'
expect_auth_refusal runnit_951_drift
check_drift 'GRANT CONNECT ON DATABASE runnit_951_drift TO supabase_auth_admin' 'direct access only'
"${sql[@]}" -d runnit_951_drift -c 'REVOKE CONNECT ON DATABASE runnit_951_drift FROM authenticator'
expect_connect_refusal runnit_951_drift
"${sql[@]}" -d runnit_951_drift -c 'REVOKE CONNECT ON DATABASE runnit_951_drift FROM supabase_auth_admin'
check_drift 'GRANT CONNECT ON DATABASE runnit_951_drift TO PUBLIC' 'restored PUBLIC access'
[[ $previous == "$changed_auth" ]]
echo '[sprint-inventory] PostgREST login, SET ROLE, PUBLIC, direct grants and missing CONNECT verified'

reject_auth_change() {
  "${sql[@]}" -d runnit_951_drift -c "$1"
  expect_auth_refusal runnit_951_drift
  "${sql[@]}" -d runnit_951_drift -c "$2"
  [[ $(inventory runnit_951_drift) == "$previous" ]]
}
reject_auth_change 'REVOKE USAGE ON SCHEMA auth FROM supabase_auth_admin' \
                   'GRANT USAGE ON SCHEMA auth TO supabase_auth_admin'
reject_auth_change 'REVOKE USAGE ON SEQUENCE auth.refresh_tokens_id_seq FROM supabase_auth_admin' \
                   'GRANT USAGE ON SEQUENCE auth.refresh_tokens_id_seq TO supabase_auth_admin'
reject_auth_change 'REVOKE UPDATE ON auth.refresh_tokens FROM supabase_auth_admin' \
                   'GRANT UPDATE ON auth.refresh_tokens TO supabase_auth_admin'
reject_auth_change 'ALTER TABLE auth.sessions FORCE ROW LEVEL SECURITY' \
                   'ALTER TABLE auth.sessions NO FORCE ROW LEVEL SECURITY'
reject_auth_change 'ALTER TABLE auth.identities DISABLE ROW LEVEL SECURITY' \
                   'ALTER TABLE auth.identities ENABLE ROW LEVEL SECURITY'
# Only the disposable drift database. Leave no synthetic orphan behind.
for relation in public.users auth.users auth.identities auth.sessions auth.refresh_tokens; do
  reject_auth_change "ALTER TABLE $relation DISABLE TRIGGER ALL" \
                     "ALTER TABLE $relation ENABLE TRIGGER ALL"
done
reject_auth_change 'ALTER TABLE auth.sessions ALTER COLUMN user_id DROP NOT NULL' \
                   'ALTER TABLE auth.sessions ALTER COLUMN user_id SET NOT NULL'
reject_auth_change 'ALTER TABLE auth.identities DROP CONSTRAINT identities_user_id_fkey,
                    ADD CONSTRAINT identities_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)' \
                   'ALTER TABLE auth.identities DROP CONSTRAINT identities_user_id_fkey,
                    ADD CONSTRAINT identities_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'
orphan='00000000-0000-4000-8000-000000000999'
reject_auth_change "ALTER TABLE public.users DISABLE TRIGGER ALL;
                    INSERT INTO public.users(id,username) VALUES('$orphan','Orphan');
                    ALTER TABLE public.users ENABLE TRIGGER ALL" \
                   "DELETE FROM public.users WHERE id='$orphan'"
reject_auth_change "ALTER TABLE auth.identities DISABLE TRIGGER ALL;
                    INSERT INTO auth.identities(user_id,provider) VALUES('$orphan','fixture');
                    ALTER TABLE auth.identities ENABLE TRIGGER ALL" \
                   "DELETE FROM auth.identities WHERE user_id='$orphan'"
reject_auth_change "ALTER TABLE auth.sessions DISABLE TRIGGER ALL;
                    INSERT INTO auth.sessions(id,user_id) VALUES('$orphan','$orphan');
                    ALTER TABLE auth.sessions ENABLE TRIGGER ALL" \
                   "DELETE FROM auth.sessions WHERE id='$orphan'"
reject_auth_change "ALTER TABLE auth.refresh_tokens DISABLE TRIGGER ALL;
                    INSERT INTO auth.refresh_tokens(id,session_id,revoked)
                      VALUES(-1,'00000000-0000-4000-8000-000000000999',false);
                    ALTER TABLE auth.refresh_tokens ENABLE TRIGGER ALL" \
                   'DELETE FROM auth.refresh_tokens WHERE id=-1'
# A legacy row with no session link is not a dangling reference. It must
# still affect the inventory and must not allocate a new sequence value.
"${sql[@]}" -d runnit_951_drift -c 'INSERT INTO auth.refresh_tokens(id,session_id,revoked) VALUES(-1,NULL,true)'
unlinked=$(inventory runnit_951_drift)
[[ $unlinked != "$previous" ]]
"${sql[@]}" -d runnit_951_drift -c 'DELETE FROM auth.refresh_tokens WHERE id=-1'
[[ $(inventory runnit_951_drift) == "$previous" ]]
echo '[sprint-inventory] profile, identity, session and refresh links checked on both sides, orphans after re-enable rejected'
# Both users and sessions exist. No FK violation distinguishes these cases.
reject_inventory RNAUT "UPDATE auth.refresh_tokens SET user_id='00000000-0000-4000-8000-000000000072' WHERE id=1"
reject_inventory RNAUT "UPDATE auth.refresh_tokens SET session_id='10000000-0000-4000-8000-000000000072' WHERE id=1"
reject_inventory RNAUT "UPDATE auth.refresh_tokens SET user_id='invalid-owner' WHERE id=1"
reject_inventory RNAUT 'UPDATE auth.refresh_tokens SET user_id=NULL, revoked=NULL WHERE id=1'
"${sql[@]}" -d runnit_951_drift -c 'UPDATE auth.refresh_tokens SET user_id=NULL, revoked=true WHERE id=1'
inventory runnit_951_drift >/dev/null
"${sql[@]}" -d runnit_951_drift -c 'UPDATE auth.refresh_tokens r SET user_id=s.user_id::text, revoked=false FROM auth.sessions s WHERE r.session_id=s.id AND r.id=1'
[[ $(inventory runnit_951_drift) == "$previous" ]]
echo '[sprint-inventory] crossed refresh owners and sessions, malformed and missing owners rejected, revoked legacy row allowed'
reject_auth_change 'ALTER TABLE auth.refresh_tokens ALTER COLUMN id SET DEFAULT 3' \
                   "ALTER TABLE auth.refresh_tokens ALTER COLUMN id SET DEFAULT nextval('auth.refresh_tokens_id_seq')"
reject_auth_change 'ALTER SEQUENCE auth.refresh_tokens_id_seq OWNED BY NONE' \
                   'ALTER SEQUENCE auth.refresh_tokens_id_seq OWNED BY auth.refresh_tokens.id'
for state in '1,true' '2,false' '9223372036854775807,true'; do
  reject_auth_change "SELECT setval('auth.refresh_tokens_id_seq',$state)" \
                     "SELECT setval('auth.refresh_tokens_id_seq',2,true)" >/dev/null
done
echo '[sprint-inventory] broken Auth default, ownership, reused IDs and exhaustion rejected'
check_drift 'UPDATE auth.refresh_tokens SET revoked=true WHERE id=1' 'revocation'
check_drift "UPDATE auth.identities SET provider='fixture'" 'provider mapping'
echo '[sprint-inventory] Auth login, session access, identity and rotation differences verified'

check_drift 'ALTER FUNCTION auth.uid() VOLATILE' 'auth routine definition'
check_drift 'REVOKE EXECUTE ON FUNCTION runnit_session_private.has_live_session() FROM authenticated' 'session function grant'
# The tenth flag must fail even though a full inventory is still readable.
check_951_report runnit_951_drift 't|t|t|t|t|t|t|t|t|f|t|t|t|t|t|t|t|t'
echo '[sprint-inventory] 951 input checked on both copies and missing session access detected'
check_drift 'REVOKE USAGE ON SCHEMA runnit_session_private FROM authenticated' 'session schema grant'
check_drift 'ALTER TABLE public.duels DISABLE TRIGGER guard_duel_cancellation' 'trigger state'
check_drift 'ALTER INDEX public.duels_one_inflight_host_uidx RENAME TO drift_host_uidx' 'index definition'
check_drift 'CREATE SEQUENCE public.restore_probe START WITH 1' 'sequence presence'
check_drift "SELECT setval('public.restore_probe',1,true)" 'sequence called flag'
check_drift "SELECT setval('public.restore_probe',2,true)" 'sequence last value'
check_drift 'ALTER SEQUENCE public.restore_probe INCREMENT BY 2' 'sequence parameters'
check_drift 'ALTER SEQUENCE public.restore_probe OWNED BY public.duel_results.time_ms' 'sequence ownership link'
check_drift 'GRANT USAGE ON SEQUENCE public.restore_probe TO authenticated' 'sequence grant'
echo '[sprint-inventory] routine, private privileges, trigger, index and sequence differences detected'

# The second definition would fail if the inventory evaluated the view.
check_drift 'CREATE VIEW public.restore_view AS SELECT 1 AS score' 'view presence'
check_drift 'CREATE OR REPLACE VIEW public.restore_view AS SELECT 1/0 AS score' 'view definition'
check_drift 'ALTER VIEW public.restore_view SET (security_invoker=true)' 'view security options'
check_drift 'GRANT SELECT ON public.restore_view TO authenticated' 'view grant'
check_drift 'GRANT SELECT (score) ON public.restore_view TO anon' 'view column grant'
check_drift 'CREATE MATERIALIZED VIEW public.restore_mat AS SELECT 1 AS score WITH NO DATA' 'materialized view presence'
check_drift 'REFRESH MATERIALIZED VIEW public.restore_mat' 'materialized view population flag'
check_drift 'GRANT SELECT ON public.restore_mat TO authenticated' 'materialized view grant'
check_drift 'ALTER DEFAULT PRIVILEGES FOR ROLE authenticated IN SCHEMA public GRANT SELECT ON TABLES TO anon' 'schema default grant'
check_drift 'ALTER DEFAULT PRIVILEGES FOR ROLE authenticated IN SCHEMA public GRANT SELECT ON TABLES TO anon WITH GRANT OPTION' 'default grant option'
check_drift 'ALTER DEFAULT PRIVILEGES FOR ROLE anon REVOKE ALL ON TABLES FROM anon' 'empty global default ACL'
echo '[sprint-inventory] view definitions, security options, grants and default ACL differences detected'

# Only the disposable drift copy. Accept the exact publication refusal, not
# a failed DDL statement, connection failure or unrelated inventory error.
reject_realtime() {
  local report
  "${sql[@]}" -d runnit_951_drift -c "$1" >/dev/null
  if report=$("${sql[@]}" -d runnit_951_drift -v VERBOSITY=sqlstate -f sprint_restore_inventory.sql 2>&1) ||
     [[ $report != *RN442 ]]; then
    echo "Expected publication refusal for $2" >&2
    exit 1
  fi
  "${sql[@]}" -d runnit_951_drift -c "$3" >/dev/null
  [[ $(inventory runnit_951_drift) == "$previous" ]] || { echo "Failed to restore $2" >&2; exit 1; }
}
events="ALTER PUBLICATION supabase_realtime SET (publish='insert,update,delete,truncate')"
members='ALTER PUBLICATION supabase_realtime SET TABLE public.duels'
reject_realtime "ALTER PUBLICATION supabase_realtime SET (publish='insert')" 'missing Ready updates' "$events"
reject_realtime "ALTER PUBLICATION supabase_realtime SET (publish='update')" 'missing discovery inserts' "$events"
reject_realtime 'ALTER PUBLICATION supabase_realtime DROP TABLE public.duels' 'missing duel membership' "$members"
reject_realtime "$members (id)" 'partial duel columns' "$members"
reject_realtime "$members WHERE (id IS NOT NULL)" 'filtered duel rows' "$members"
reject_realtime 'ALTER PUBLICATION supabase_realtime ADD TABLE public.ghost_run_sessions' 'private training' "$members"
reject_realtime 'ALTER TABLE public.duels REPLICA IDENTITY NOTHING' 'missing old key' 'ALTER TABLE public.duels REPLICA IDENTITY DEFAULT'
reject_realtime 'ALTER TABLE public.duels REPLICA IDENTITY FULL' 'full old row' 'ALTER TABLE public.duels REPLICA IDENTITY DEFAULT'
check_drift "ALTER PUBLICATION supabase_realtime SET (publish='insert,update,truncate')" 'optional deletion events'
check_drift "ALTER PUBLICATION supabase_realtime SET (publish='insert,update')" 'optional truncation events'
echo '[sprint-inventory] duel publication events, membership, row shape and replica identity verified'

# Exercise the real generated upgrade and all Street dependencies on the restored
# copy. Each phase opens a new connection. No request claims or temp views
# can carry over from the upgrade or from another simulated client.
history() {
  "${sql[@]}" -d "$1" -c "SET timezone='UTC'" -f test_sprint_history_rows.sql | sha256sum
}
before=$(history "$source_db")
check_contract() {
  local result expected_flags=t i
  for ((i=1;i<$2;i++)); do expected_flags+='|t'; done
  result=$("${sql[@]}" -d "$restored_db" -f "$1")
  if [[ "$result" != "$expected_flags" ]]; then
    echo "$1 failed on the restored fixture: $result" >&2
    exit 1
  fi
}
check_contract sprint_slot_input_preflight.sql 18
"${sql[@]}" -d "$restored_db" -f test_sprint_restored_upgrade.sql >/dev/null
check_contract sprint_transition_preflight.sql 16
# Recheck the publication after all candidates have committed on the restore.
inventory "$restored_db" >/dev/null
# Run the catalog query unchanged, then perturb only the isolated restored
# copy inside the rollback-only test. The duel simulation needs pristine ACLs.
{ echo 'CREATE TEMP VIEW replay_report AS'; cat duel_replay_preflight.sql; } > replay_preflight_ci.sql
{ echo 'CREATE TEMP VIEW sweep_report AS'; cat duel_replay_worker_health.sql; } > sweep_health_ci.sql
"${sql[@]}" -d "$restored_db" -f test_duel_replay_preflight.sql
echo '[sprint-consent] replay catalog and rollback-only negative controls verified'
bash test_ready_wait.sh
bash test_finish_wait.sh
echo '[sprint-inline] original nine function digests and both unmodified contracts verified'
if [[ $(history "$restored_db") != "$before" ]]; then
  echo 'The committed upgrade altered restored 951 records' >&2
  exit 1
fi
"${sql[@]}" -d "$restored_db" -f test_sprint_training_60.sql
for client in legacy current; do
  "${sql[@]}" -d "$restored_db" -v client="$client" -f test_sprint_reconnect.sql
done
bash test_sprint_duel.sh
if [[ $(fingerprint "$source_db") != "$expected" ]]; then
  echo 'The source backup fixture changed during the recovery drill' >&2
  exit 1
fi
echo '[sprint-reconnect] upgraded restored 951 copy, committed 60 m and verified both client views on fresh connections'
