#!/usr/bin/env bash
# Operator machine only, after the approved logical restore. The libpq
# services and credentials must live outside this checkout and all logs.
set +x
set -euo pipefail
umask 077
ulimit -c 0
[[ $# == 0 && -z ${CI:-} && -z ${GITHUB_ACTIONS:-} ]] || {
  echo 'Private operator session required, no arguments.' >&2
  exit 2
}
cd -- "$(dirname -- "$0")/../db/release-candidates"
inventory() {
  local report
  report=$(env -i HOME="$HOME" PATH="$PATH" PGCONNECT_TIMEOUT=10 \
    psql -X -qAtw -v ON_ERROR_STOP=1 -d "service=$1 sslmode=verify-full gssencmode=disable" \
      -f sprint_restore_inventory.sql 2>/dev/null) || return 1
  [[ $report =~ ^[a-f0-9]{64}\|[a-f0-9]{64}$ ]] || return 1
  printf '%s' "$report"
}
if ! source_before=$(inventory runnit_beta_source) ||
   ! restored=$(inventory runnit_beta_recovery) ||
   ! source_after=$(inventory runnit_beta_source); then
  echo 'Inventory unavailable, incomplete or busy.' >&2
  exit 1
fi
if [[ ${source_before%%|*} == "${restored%%|*}" || $source_before != "$source_after" ||
      ${source_before#*|} != "${restored#*|}" ]]; then
  echo 'Same cluster, changing source or different restore. Stop.' >&2
  exit 1
fi
echo 'Distinct clusters, matching public and Auth table inventories. Separate recovery checks still required.'
