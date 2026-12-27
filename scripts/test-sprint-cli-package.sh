#!/usr/bin/env bash
# Called after test_sprint_transition_preflight.sh on the isolated CI server.
set -euo pipefail
container=$1
[[ $container =~ ^[0-9a-f]{64}$ ]]
docker=(docker --host unix:///var/run/docker.sock)
[[ $("${docker[@]}" inspect -f '{{.HostConfig.NetworkMode}}' "$container") == none ]]
run=("${docker[@]}" exec -i "$container")
target=runnit_951_cli_check
# Never connect to a supplied URL or reuse a pre-existing database.
"${run[@]}" createdb -h /var/run/postgresql -U postgres -T runnit_951_source "$target"
sql=("${run[@]}" psql -X -qAtw -h /var/run/postgresql -U postgres -d "$target" -v ON_ERROR_STOP=1)
checks=/tmp/db/release-candidates
fingerprint() {
  "${sql[@]}" -c "SET timezone='UTC'" -f "$checks/test_sprint_history_rows.sql" | sha256sum
}
baseline=$(fingerprint)
result=$(python3 -B scripts/test-sprint-cli-package.py | "${sql[@]}" -f -)
[[ $(tail -n1 <<<"$result") == sprint_cli_checks_passed ]]
[[ $(fingerprint) == "$baseline" ]]
expected=t
for ((i=1;i<18;i++)); do expected+='|t'; done
[[ $("${sql[@]}" -f "$checks/sprint_slot_input_preflight.sql") == "$expected" ]]
[[ $("${sql[@]}" -c "SELECT to_regclass('public.private_courses') IS NULL
 AND to_regclass('runnit_private.duel_replays') IS NULL
 AND to_regprocedure('public.runnit_street_capability()') IS NULL
 AND to_regprocedure('public.runnit_replay_capability()') IS NULL
 AND to_regprocedure('public.duel_server_clock()') IS NULL") == t ]]
echo '[sprint-cli] CLI migration rehearsed on synthetic data, 18 inputs, 16 transition checks, three markers and rollback verified'
