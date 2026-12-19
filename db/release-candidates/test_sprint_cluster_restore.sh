#!/usr/bin/env bash
# Synthetic CI only. Run as the postgres OS account inside the same
# networkless PostGIS container, after the single-cluster drift tests.
set +x
set -euo pipefail
umask 077
[[ $# == 0 && ${POSTGRES_DB:-} == runnit_schema_test &&
   ${POSTGRES_USER:-} == postgres && $(id -un) == postgres && ${PG_MAJOR:-} == 17 ]]
cd /tmp/db/release-candidates
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSWORD
export PGUSER=postgres PGPORT=5432 PGCONNECT_TIMEOUT=5
source_socket=/var/run/postgresql
source_db=runnit_951_source
target_db=runnit_951_restored
sql=(psql -X -qAtw -v ON_ERROR_STOP=1)
inventory() {
  local report
  report=$("${sql[@]}" -h "$1" -d "$2" -f sprint_restore_951.sql) || return 1
  [[ ${report%%$'\n'*} =~ ^t(\|t){17}$ &&
     ${report#*$'\n'} =~ ^[a-f0-9]{64}\|[a-f0-9]{64}$ ]] || return 1
  printf '%s' "${report#*$'\n'}"
}
fingerprint() {
  "${sql[@]}" -h "$1" -d "$2" -c "SET timezone='UTC'" -f "$3" | sha256sum
}

# Verify the synthetic marker, exact population, grants and two accounts
# before copying anything. The source is never the target of an upgrade.
baseline=$(fingerprint "$source_socket" "$source_db" test_sprint_restore_check.sql)
history=$(fingerprint "$source_socket" "$source_db" test_sprint_history_rows.sql)
before=$(inventory "$source_socket" "$source_db")

# A fresh initdb gives a separate system identifier and no inherited roles.
# No network listeners, mounted backups, role exports or persisted dumps.
work=$(mktemp -d /tmp/runnit-cluster.XXXXXXXX)
cleanup() {
  if [[ -f $work/data/postmaster.pid ]]; then
    pg_ctl -D "$work/data" -m fast -w -t 25 stop >/dev/null || exit 1
  fi
  # The workflow destroys the entire disposable container after this job.
}
trap cleanup EXIT
initdb -D "$work/data" -U postgres --auth-local=peer --auth-host=scram-sha-256 >/dev/null
pg_ctl -D "$work/data" -l "$work/server.log" -w -t 25 \
  -o "-c listen_addresses='' -k $work -p $PGPORT" start >/dev/null
"${sql[@]}" -h "$work" -d postgres <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE authenticator LOGIN;
GRANT authenticated, anon TO authenticator;
SQL
createdb -w -h "$work" --template=template0 "$target_db"
pg_dump -w -h "$source_socket" --format=custom --dbname="$source_db" |
  pg_restore -w -h "$work" --single-transaction --exit-on-error --dbname="$target_db"
restored=$(inventory "$work" "$target_db")
after=$(inventory "$source_socket" "$source_db")
[[ $before == "$after" && ${before%%|*} != "${restored%%|*}" &&
   ${before#*|} == "${restored#*|}" ]]
actual=$(fingerprint "$work" "$target_db" test_sprint_restore_check.sql)
[[ $actual == "$baseline" ]]
echo '[sprint-cluster] separate PG17 cluster, stable source, access and inventory verified'

"${sql[@]}" -h "$work" -d "$target_db" -f test_sprint_restored_upgrade.sql >/dev/null
flags=$("${sql[@]}" -h "$work" -d "$target_db" -f sprint_transition_preflight.sql)
[[ $flags =~ ^t(\|t){15}$ ]]
upgraded=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
unchanged=$(inventory "$source_socket" "$source_db")
[[ $upgraded == "$history" && $unchanged == "$before" ]]
echo '[sprint-cluster] restored upgrade preserved account history and the original source'
