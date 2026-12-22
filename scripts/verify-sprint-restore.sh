#!/usr/bin/env bash
# Operator machine only, after the approved logical restore. The libpq
# services and credentials must live outside this checkout and all logs.
set +x
set -euo pipefail
umask 077
ulimit -c 0
mode=${1:-}
if [[ -n ${CI:-} || -n ${GITHUB_ACTIONS:-} ]] ||
   ! [[ $# == 0 || ( $# == 1 && ( $mode == --local-copy || $mode == --compare-local ) ) ]]; then
  echo 'Private operator session required. Optional: --local-copy or --compare-local.' >&2
  exit 2
fi
cd -- "$(dirname -- "$0")/../db/release-candidates"

# No Docker context from the shell, TCP endpoint, bind mount or copied files.
local_docker() {
  env -i HOME="$HOME" PATH="$PATH" docker --host unix:///var/run/docker.sock "$@" 2>&1
}
isolated() {
  local state
  state=$(local_docker inspect --type container -f \
    '{{.State.Running}} {{len .NetworkSettings.Networks}} {{.HostConfig.NetworkMode}}' "$cid") || return 1
  [[ $state =~ ^true\ 0\ [a-zA-Z0-9._-]+$ && $state != 'true 0 host' ]]
}
# psql runs inside the isolated container. Expand just the two approved
# relative includes on the host and stream the same entry point over stdin.
local_sql() {
  local line
  while IFS= read -r line; do
    case "$line" in
      '\ir sprint_slot_input_preflight.sql'|'\ir sprint_restore_inventory.sql')
        cat -- "${line#* }" || return 1 ;;
      \\*) return 1 ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < sprint_restore_951.sql
}
local_inventory() {
  local result
  isolated || { echo STOP_NETZ >&2; return 1; }
  result=$(local_sql | local_docker exec -i "$cid" env -i \
    PATH=/usr/local/bin:/usr/bin:/bin:/usr/lib/postgresql/17/bin:/usr/local/pgsql/bin \
    PGOPTIONS='-c default_transaction_read_only=on' PGCONNECT_TIMEOUT=10 \
    psql -X -qAtw -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -h /var/run/postgresql -U postgres -d postgres -f -) ||
    {
      # Never print raw psql diagnostics, including when a check fails.
      case "$result" in
        *RN442*) echo STOP_REALTIME >&2 ;;
        *RNAUT*) echo STOP_AUTH >&2 ;;
        *RNCON*) echo STOP_POSTGREST >&2 ;;
        *) echo STOP_LOKALE_ABFRAGE >&2 ;;
      esac
      return 1
    }
  isolated || { echo STOP_NETZ >&2; return 1; }
  printf '%s' "$result"
}
inventory() {
  local report
  if [[ $1 == local ]]; then
    report=$(local_inventory) || return 1
  else
    report=$(env -i HOME="$HOME" PATH="$PATH" PGCONNECT_TIMEOUT=10 \
      psql -X -qAtw -v ON_ERROR_STOP=1 -d "service=$1 sslmode=verify-full gssencmode=disable" \
        -f sprint_restore_951.sql 2>/dev/null) || return 1
  fi
  # Identical inventories can share the same broken RPC or missing grant.
  [[ ${report%%$'\n'*} =~ ^t(\|t){17}$ ]] || { echo STOP_951 >&2; return 1; }
  report=${report#*$'\n'}
  [[ $report =~ ^[a-f0-9]{64}\|[a-f0-9]{64}$ ]] || { echo STOP_INVENTAR >&2; return 1; }
  printf '%s' "$report"
}

target=runnit_beta_recovery
if [[ -n $mode ]]; then
  cid=$(local_docker inspect --type container -f '{{.Id}}' supabase_db_runnit-check) &&
    [[ $cid =~ ^[a-f0-9]{64}$ ]] || { echo STOP_CONTAINER >&2; exit 1; }
  isolated || { echo STOP_NETZ >&2; exit 1; }
  if [[ $mode == --local-copy ]]; then
    inventory local >/dev/null || exit 1
    echo 'LOKAL_OK (18/18 und Inventar gelesen, kein Serververgleich)'
    exit 0
  fi
  target=local
fi

if ! source_before=$(inventory runnit_beta_source) ||
   ! restored=$(inventory "$target") ||
   ! source_after=$(inventory runnit_beta_source); then
  echo '951 preflight or inventory failed, incomplete or busy.' >&2
  exit 1
fi
if [[ ${source_before%%|*} == "${restored%%|*}" || $source_before != "$source_after" ||
      ${source_before#*|} != "${restored#*|}" ]]; then
  echo 'Same cluster, changing source or different restore. Stop.' >&2
  exit 1
fi
echo '951 preflight passed on distinct clusters with matching inventories. Separate recovery checks still required.'
