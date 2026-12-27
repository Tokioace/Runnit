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
  "${sql[@]}" -h "$1" -d "$2" -c "SET timezone='UTC'" "${@:4}" -f "$3" | sha256sum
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
CREATE ROLE supabase_auth_admin LOGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE authenticator LOGIN NOINHERIT;
GRANT authenticated, anon, service_role TO authenticator WITH INHERIT FALSE, SET TRUE;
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

# A new connection is not a server restart. Retain one real commit on
# the synthetic target, then reopen only its private data directory.
target=("${sql[@]}" -h "$work" -d "$target_db")
"${target[@]}" -f test_sprint_training_60.sql
committed=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
[[ $committed != "$upgraded" ]]
restart_target() {
  local started restarted
  started=$("${target[@]}" -c 'SELECT pg_postmaster_start_time()')
  pg_ctl -D "$work/data" -l "$work/server.log" -w -t 25 -m fast \
    -o "-c listen_addresses='' -k $work -p $PGPORT" restart >/dev/null
  restarted=$("${target[@]}" -c 'SELECT pg_postmaster_start_time()')
  [[ -n $started && -n $restarted && $started != "$restarted" ]]
}

check_street() {
  local report
  report=$("${target[@]}" -f street_contract_preflight.sql)
  # The first column requires all 16 matches. Never accept an empty
  # inventory, another result row or the textual result of a failed check.
  [[ $report == 't|{'*'}' && $report != *$'\n'* ]]
}

restart_target
recovered=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
[[ $recovered == "$committed" ]]
check_street
for client in legacy current; do
  "${target[@]}" -v client="$client" -f test_sprint_reconnect.sql
done
for meters in 50 100; do
  "${target[@]}" -v phase="$meters" -v client=mixed -v race='' -v fingerprint='' -f test_sprint_duel_mixed.sql
done
"${target[@]}" -f test_sprint_after_restart.sql
"${target[@]}" -f test_street_courses_after_restart.sql
after_restart=$("${target[@]}" -f sprint_transition_preflight.sql)
[[ $after_restart == "$flags" ]]
final=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
source_after=$(inventory "$source_socket" "$source_db")
[[ $final == "$committed" && $source_after == "$before" ]]
echo '[sprint-cluster] reboot preserved training, both clients, 50/60/100 only and original source'

# Run the same two-account start, concurrent finish, retry, leaderboard
# consent and replay drill as the first restore, now on the rebooted copy.
# Only the drill may change the recovered history. A second restart must
# leave both finishes and the rest of the thirteen relations byte-identical.
bash test_sprint_duel.sh "$work"
finished=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
[[ $finished != "$committed" ]]
restart_target
check_street
race=$("${target[@]}" -c "SELECT id FROM public.duels WHERE target_distance_m=60 AND status='completed'")
[[ $race =~ ^[0-9a-f-]{36}$ ]]
for client in legacy current; do
  for runner in 71 72; do
    "${target[@]}" -v client="$client" -v runner="$runner" -v race="$race" -f test_sprint_duel_history.sql
  done
done
reopened=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
source_after=$(inventory "$source_socket" "$source_db")
[[ $reopened == "$finished" && $source_after == "$before" ]]
echo '[sprint-cluster] 16 Street RPC contracts, private courses and completed 60 m duel verified across restarts'

# Use the two real synthetic receipts as opponent evidence. Persist only
# the appointment on the disposable copy and reopen both calendars.
plan=$("${target[@]}" -v save=true -f test_sprint_rematch_restore.sql)
[[ $plan =~ ^[a-f0-9]{64}$ ]]
restart_target
rejoined=$("${target[@]}" -v save=false -f test_sprint_rematch_restore.sql)
[[ $rejoined == "$plan" ]]
post_plan=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
source_after=$(inventory "$source_socket" "$source_db")
[[ $post_plan == "$finished" && $source_after == "$before" ]]
echo '[sprint-cluster] 60 m appointment restored, cancelled check-in rejected and both private match receipts verified'

# Finish mixed-client races only after checking the original rematch.
# The primary restore still has its exact 951 client-history fixture.
for meters in 50 100; do
  "${target[@]}" -v meters="$meters" -f test_sprint_mixed_finishes.sql
done
all_finishes=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
[[ $all_finishes != "$finished" ]]
restart_target
"${target[@]}" -f test_sprint_all_distances.sql
history_after=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
source_after=$(inventory "$source_socket" "$source_db")
[[ $history_after == "$all_finishes" && $source_after == "$before" ]]
echo '[sprint-cluster] mixed 50/100 m receipts, all three histories, private defaults and combined standings verified after restart'

# Rotate one synthetic session as Auth. Compare the other twelve relations
# across the write, then all thirteen across a new restart of the copy.
stable=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql -v exclude_refresh=true)
"${target[@]}" -v rotate=true -f test_sprint_auth_rotation.sql
after_auth=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql -v exclude_refresh=true)
rotated=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
[[ $stable == "$after_auth" && $rotated != "$history_after" ]]
restart_target
"${target[@]}" -v rotate=false -f test_sprint_auth_rotation.sql
"${target[@]}" -f test_sprint_all_distances.sql
"${target[@]}" -f test_sprint_new_runner.sql
recovered_auth=$(fingerprint "$work" "$target_db" test_sprint_history_rows.sql)
source_after=$(inventory "$source_socket" "$source_db")
[[ $recovered_auth == "$rotated" && $source_after == "$before" ]]
echo '[sprint-cluster] 13 relations preserved across final restart, private region, archive, deletion request, redacted Ghost and both mismatched sessions checked'
echo '[sprint-cluster] synthetic Auth rotation, second account and three sprint histories verified after restart'
echo '[sprint-cluster] new private profile and 16 Street calls checked with gateway role, signup rolled back and 13 relations unchanged'
