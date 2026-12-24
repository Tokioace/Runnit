# Sourced by the private verifier and the synthetic PostGIS exercise.
# Both run from db/release-candidates with pipefail and tracing disabled.
# No Docker context from the shell, TCP endpoint, bind mount or copied files.
local_docker() {
  env -i HOME="$HOME" PATH="$PATH" docker --host unix:///var/run/docker.sock "$@" 2>&1
}
isolated() {
  local cid=$1 state
  [[ $cid =~ ^[a-f0-9]{64}$ ]] || return 1
  state=$(local_docker inspect --type container -f \
    '{{.State.Running}} {{len .NetworkSettings.Networks}} {{.HostConfig.NetworkMode}}{{if index .NetworkSettings.Networks "none"}} none{{end}}' "$cid") || return 1
  # Docker may keep its null network attached in --network=none mode.
  # A disconnected Supabase container instead reports zero attachments.
  [[ $state == 'true 1 none none' ]] ||
    [[ $state =~ ^true\ 0\ [a-zA-Z0-9._-]+$ && $state != 'true 0 host' ]]
}
# psql runs inside the isolated container. Expand just the two approved
# relative includes on the host and stream the same entry point over stdin.
local_sql() {
  local line
  while IFS= read -r line; do
    case "$line" in
      '\ir sprint_slot_input_preflight.sql'|'\ir sprint_restore_inventory.sql')
        if [[ ${mode:-} == --diagnose-linked && ${line#* } == sprint_restore_inventory.sql ]]; then
          python3 -I -B ../../scripts/sprint-linked-read.py --sections-sql || return 1
        else
          cat -- "${line#* }" || return 1
        fi ;;
      \\*) return 1 ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < sprint_restore_951.sql
}
local_inventory() {
  local cid=$1 database=$2 result
  [[ $database == postgres || $database == runnit_951_source ]] || return 1
  isolated "$cid" || { echo STOP_NETZ >&2; return 1; }
  result=$(local_sql | local_docker exec -i "$cid" env -i \
    PATH=/usr/local/bin:/usr/bin:/bin:/usr/lib/postgresql/17/bin:/usr/local/pgsql/bin \
    PGOPTIONS='-c default_transaction_read_only=on' PGCONNECT_TIMEOUT=10 \
    psql -X -qAtw -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -h /var/run/postgresql -U postgres -d "$database" -f -) ||
    {
      # Never print raw psql diagnostics, including when a check fails.
      case "$result" in
        *RN442*) echo STOP_REALTIME >&2 ;;
        *RNAUT*) echo STOP_AUTH >&2 ;;
        *RNHIS*) echo STOP_LAUFVERLAUF >&2 ;;
        *RNCON*) echo STOP_POSTGREST >&2 ;;
        *) echo STOP_LOKALE_ABFRAGE >&2 ;;
      esac
      return 1
    }
  isolated "$cid" || { echo STOP_NETZ >&2; return 1; }
  printf '%s' "$result"
}
