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
SET LOCAL ROLE authenticated;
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
