#!/usr/bin/env bash
# Operator machine only, after the approved logical restore. The libpq
# services and credentials must live outside this checkout and all logs.
set +x
set -euo pipefail
umask 077
ulimit -c 0
mode=${1:-}
align=false
if [[ $mode == --align-local-copy ]]; then
  align=true
  mode=--diagnose-linked
fi
if [[ -n ${CI:-} || -n ${GITHUB_ACTIONS:-} ]] ||
   ! [[ $# == 0 || ( $# == 1 && ( $mode == --check-link || $mode == --local-copy || $mode == --compare-local || $mode == --probe-linked || $mode == --diagnose-linked ) ) ]]; then
  echo 'Private operator session required. Optional: --check-link, --local-copy, --compare-local, --probe-linked or --diagnose-linked. --align-local-copy changes only the isolated copy.' >&2
  exit 2
fi
cd -- "$(dirname -- "$0")/../db/release-candidates"

if [[ $mode == --check-link ]]; then
  exec python3 -I -B ../../scripts/sprint-linked-read.py --check-link
fi

if [[ -n $mode ]]; then
  source ../../scripts/sprint-restore-docker.sh
fi

# Never include a raw result in a diagnostic. Report only fixed labels for
# a complete boolean row in sprint_slot_input_preflight.sql column order.
explain_local_failure() {
  local i
  local -a flags names=(
    operator_context session_schema_acl no_slot_helpers inline_baseline
    no_distance_policies ghost_history_domain duel_triggers inflight_host_index
    live_session_rls has_live_session join_duel ready_for_duel submit_duel_result
    list_beta_duel_leaderboard list_beta_runnit_records list_beta_runnit_regional_records
    list_beta_runnit_elo list_beta_runnit_regional_elo
  )
  [[ $1 =~ ^[tf](\|[tf]){17}$ ]] || return 0
  IFS='|' read -r -a flags <<< "$1"
  for i in "${!flags[@]}"; do
    if [[ ${flags[i]} == f ]]; then printf '%s\n' "${names[i]}" >&2; fi
  done
}

inventory() {
  local report
  if [[ $1 == local ]]; then
    report=$(local_inventory "$cid" postgres) || return 1
  elif [[ ( $mode == --probe-linked || $mode == --diagnose-linked ) && $1 == runnit_beta_source ]]; then
    report=$(python3 -I -B ../../scripts/sprint-linked-read.py "$mode") || return 1
  else
    report=$(env -i HOME="$HOME" PATH="$PATH" PGCONNECT_TIMEOUT=10 \
      psql -X -qAtw -v ON_ERROR_STOP=1 -d "service=$1 sslmode=verify-full gssencmode=disable" \
        -f sprint_restore_951.sql 2>/dev/null) || return 1
  fi
  # Identical inventories can share the same broken RPC or missing grant.
  if ! [[ ${report%%$'\n'*} =~ ^t(\|t){17}$ ]]; then
    echo STOP_951 >&2
    if [[ $1 == local ]]; then explain_local_failure "${report%%$'\n'*}"; fi
    return 1
  fi
  report=${report#*$'\n'}
  local pattern='^[a-f0-9]{64}\|[a-f0-9]{64}$'
  if [[ $mode == --diagnose-linked ]]; then
    pattern='^[a-f0-9]{64}\|[a-f0-9]{64}(:[a-f0-9]{64}){27}(:(0|[1-9][0-9]{0,8})-[a-f0-9]{64}){29}$'
  fi
  [[ $report =~ $pattern ]] || { echo STOP_INVENTAR >&2; return 1; }
  printf '%s' "$report"
}

target=runnit_beta_recovery
if [[ -n $mode ]]; then
  cid=$(local_docker inspect --type container -f '{{.Id}}' supabase_db_runnit-check) &&
    [[ $cid =~ ^[a-f0-9]{64}$ ]] || { echo STOP_CONTAINER >&2; exit 1; }
  isolated "$cid" || { echo STOP_NETZ >&2; exit 1; }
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
if [[ ${source_before%%|*} == "${restored%%|*}" ]]; then
  echo STOP_GLEICHER_CLUSTER >&2
elif [[ $source_before != "$source_after" ]]; then
  echo STOP_SERVER_GEAENDERT >&2
elif [[ ${source_before#*|} != "${restored#*|}" ]]; then
  echo INVENTAR_ABWEICHEND >&2
  if [[ $mode == --diagnose-linked ]]; then
    # Position zero is the full digest, never print any values from SQL.
    names=(GESAMT
      AUTH_KONTEN AUTH_SITZUNGEN AUTH_VERSION AUTH_SONSTIGE PROFILE DUELLE GHOST
      WEITERE_DATEN TABELLEN SEQUENZEN RLS ROLLEN VERBINDUNG REALTIME ERWEITERUNGEN
      SCHEMATA SICHTEN STANDARDRECHTE FUNKTIONEN TRIGGER INDIZES REGELN SPALTEN
      TABELLENRECHTE SCHEMARECHTE FUNKTIONSRECHTE SPALTENRECHTE)
    IFS=: read -r -a src <<< "${source_before#*|}"
    IFS=: read -r -a dst <<< "${restored#*|}"
    diff=()
    for ((i=1;i<${#names[@]};i++)); do
      if [[ ${src[i]} != "${dst[i]}" ]]; then diff+=("${names[i]}"); fi
    done
    # Short lines for a phone. Compare both counts and definitions. Fewer
    # entries alone does not establish that the copy is a strict subset.
    if ((${#diff[@]}==0)); then echo 'ABWEICHUNG NICHT_ZUGEORDNET' >&2; fi
    for name in "${diff[@]}"; do echo "ABWEICHUNG $name" >&2; done
    groups=(
      TRG_KONTO TRG_AUTH_REST TRG_PROFIL TRG_DUELL TRG_REST
      IDX_AUTH_USER IDX_AUTH_SESSION IDX_AUTH_REST IDX_DUELL IDX_APP_REST
      STD_AUTH STD_PUBLIC STD_REST TAB_AUTH TAB_DUELLE
      TAB_PROFILE TAB_GHOST TAB_REST FN_AUTH FN_PUBLIC
      FN_PRIVAT TAB_ANON TAB_MITGLIED TAB_SERVICE TAB_ROLLEN
      FN_ANON FN_MITGLIED FN_SERVICE FN_ROLLEN)
    for j in "${!groups[@]}"; do
      i=$((${#names[@]}+j))
      [[ ${src[i]} != "${dst[i]}" ]] || continue
      a=${src[i]%%-*}
      b=${dst[i]%%-*}
      if ((b<a)); then
        if ((b==0)); then kind=FEHLT; else kind=WENIGER; fi
      elif ((b>a)); then
        if ((a==0)); then kind=ZUSAETZLICH; else kind=MEHR; fi
      else
        kind=ANDERS
      fi
      echo "$kind ${groups[j]}" >&2
    done
    if [[ $align == true ]]; then
      if [[ ${diff[*]} != 'STANDARDRECHTE TRIGGER INDIZES TABELLENRECHTE FUNKTIONSRECHTE' ||
            ${src[28]%%-*} != 1 || ${dst[28]%%-*} != 0 ||
            ${src[33]%%-*} != 15 || ${dst[33]%%-*} -ge 15 ]]; then
        echo STOP_ANDERE_ABWEICHUNG >&2
        exit 1
      fi
      source ../../scripts/sprint-copy-catalog.sh
      # Recheck the same local cluster before committing. A second invocation
      # on an already matching copy never opens a writable session.
      align_copy "${restored%%:*}" "${src[0]}" || exit 1
      confirmed=$(inventory local) && latest=$(inventory runnit_beta_source) &&
        [[ ${confirmed%%|*} == "${restored%%|*}" && ${confirmed#*|} == "${source_before#*|}" &&
           $latest == "$source_before" ]] || { echo STOP_NACHKONTROLLE >&2; exit 1; }
      echo 'KOPIE_OK (Momentaufnahme, keine Serverfreigabe)'
      exit 0
    fi
  fi
else
  if [[ $mode == --probe-linked || $mode == --diagnose-linked ]]; then
    echo 'MOMENTAUFNAHME_OK (kein Nachweis einer Schreibpause)'
  else
    echo '951 preflight passed on distinct clusters with matching inventories. Separate recovery checks still required.'
  fi
  exit 0
fi
exit 1
