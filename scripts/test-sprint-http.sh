#!/usr/bin/env bash
# Only the networkless GitHub PostGIS fixture. No hosted URL or account input.
set +x
set -euo pipefail
umask 077
db=${1:?missing fixture}
[[ $# == 1 && ${GITHUB_ACTIONS:-} == true && $db =~ ^[0-9a-f]{64}$ ]]
[[ $(docker inspect -f '{{.HostConfig.NetworkMode}}' "$db") == none ]]
[[ $(docker exec "$db" printenv POSTGRES_DB) == runnit_schema_test ]]
work=$(mktemp -d /tmp/runnit-http.XXXXXXXX)
gateway=''
cleanup() {
  local result=$?
  if [[ -n $gateway ]]; then
    if (( result != 0 )); then
      docker inspect -f 'Gateway state {{.State.Status}}, exit {{.State.ExitCode}}' "$gateway" || true
      # Never expose raw logs, connection strings or request metadata.
      docker logs --tail 20 "$gateway" 2>&1 | grep -Eio \
        'permission denied|read-only file system|connection refused|authentication failed|schema cache|PGRST[0-9]{3}|role does not exist|database system is starting up' | sort -u || true
    fi
    docker rm -fv "$gateway" >/dev/null
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
mkdir "$work/config" "$work/socket"
image=postgrest/postgrest@sha256:c9dc201e555f5d8e37e7f39cdd4df0229774996e213bfd7de8d10ac609030f2c
source=docker.io/$image
if ! timeout 60s docker --config "$work/config" pull "$source"; then
  source=mirror.gcr.io/$image
  timeout 60s docker --config "$work/config" pull "$source"
fi
# The pinned image uses CMD for the binary. Leave it intact on startup.
# A private temporary database preserves the upstream history and role checks.
psql_fixture() {
  docker exec -i --user postgres "$db" psql -X -qAtw -U postgres -d "$1" -v ON_ERROR_STOP=1
}
psql_fixture runnit_951_restored <<'SQL'
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR inet_client_addr() IS NOT NULL
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM auth.users WHERE email IN ('slot-a@example.invalid','slot-b@example.invalid'))<>2
 OR (SELECT count(*) FROM public.ghost_run_sessions)<>2
 THEN RAISE EXCEPTION 'Isolated 951 restore required'; END IF;
END
$guard$;
SQL
psql_fixture postgres <<'SQL'
CREATE DATABASE runnit_http_fixture TEMPLATE runnit_951_restored;
SQL
password=$(openssl rand -hex 24)
{
  printf "CREATE ROLE runnit_http_client LOGIN NOINHERIT PASSWORD '%s';\n" "$password"
  cat <<'SQL'
GRANT anon, authenticated TO runnit_http_client;
GRANT CONNECT ON DATABASE runnit_http_fixture TO runnit_http_client;
-- The existing fixture models Auth through these two transaction-local settings.
-- Take their values from PostgREST's verified synthetic claims, never a URL.
CREATE FUNCTION public.runnit_http_identity() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE claims jsonb := current_setting('request.jwt.claims')::jsonb;
BEGIN
 PERFORM set_config('test.actor',coalesce(claims->>'sub',''),true);
 PERFORM set_config('test.session',coalesce(claims->>'session_id',''),true);
END
$fn$;
REVOKE ALL ON FUNCTION public.runnit_http_identity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.runnit_http_identity() TO authenticated,anon;
SQL
} | psql_fixture runnit_http_fixture

# Check the original four receipts independently of the two new races.
original_receipts() {
  psql_fixture "$1" <<'SQL' | sha256sum
SELECT jsonb_agg(r ORDER BY r.duel_id,r.user_id) FROM public.duel_results r
JOIN public.duels d ON d.id=r.duel_id WHERE d.target_distance_m IN (60,75);
SQL
}
original=$(original_receipts runnit_951_restored)
# Finish the other two distances using the same two synthetic accounts and
# the existing mixed-client script. Keep the primary 951 restore unchanged.
for meters in 50 100; do
  docker exec --user postgres "$db" psql -X -qAtw -U postgres -d runnit_http_fixture \
    -v ON_ERROR_STOP=1 -v meters="$meters" -f /tmp/db/release-candidates/test_sprint_mixed_finishes.sql
done
# Preserve all eight sprint receipts and both profiles across HTTP activity.
evidence() {
  psql_fixture runnit_http_fixture <<'SQL' | sha256sum
SELECT jsonb_agg(r ORDER BY duel_id,user_id) FROM public.duel_results r;
SELECT jsonb_agg(u ORDER BY id) FROM public.users u;
SQL
}
before=$(evidence)
psql_fixture runnit_http_fixture <<'SQL'
DO $guard$
BEGIN
 IF current_database()<>'runnit_http_fixture' OR inet_client_addr() IS NOT NULL
 OR (SELECT count(*) FROM public.duel_results)<>8 OR (SELECT count(*) FROM public.users)<>2
 OR EXISTS(SELECT FROM runnit_private.duel_replays)
 OR EXISTS(SELECT FROM runnit_private.duel_replay_sweep)
 OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 OR EXISTS(SELECT FROM runnit_private.rival_messages)
 OR EXISTS(SELECT FROM runnit_private.rival_reports)
 OR EXISTS(SELECT FROM runnit_private.rival_report_policy WHERE enabled)
 THEN RAISE EXCEPTION 'Expected four duels and unused replay storage'; END IF;
 IF runnit_private.cleanup_duel_replays() IS DISTINCT FROM 0
 THEN RAISE EXCEPTION 'Unexpected replay backlog'; END IF;
 -- Model a short moderation window on the networkless copy only.
 UPDATE runnit_private.rival_report_policy
 SET enabled=true,retention_days=7,approved_until=clock_timestamp()+interval '5 minutes'
 WHERE singleton;
 IF NOT FOUND OR runnit_private.purge_expired_rival_reports() IS DISTINCT FROM 0
 THEN RAISE EXCEPTION 'Expected empty synthetic report intake'; END IF;
END
$guard$;
SQL

export PGRST_DB_URI="postgres://runnit_http_client:$password@127.0.0.1:5432/runnit_http_fixture"
export PGRST_JWT_SECRET
PGRST_JWT_SECRET=$(openssl rand -hex 32)
# Share only the isolated network namespace and a new private socket directory.
# No host TCP port, application files, credentials or registry login.
gateway=$(docker --config "$work/config" create --pull=never --network="container:$db" \
  --user "$(id -u):$(id -g)" --cap-drop=ALL --security-opt=no-new-privileges --read-only \
  --mount "type=bind,source=$work/socket,target=/probe" \
  -e PGRST_DB_URI -e PGRST_JWT_SECRET -e PGRST_DB_ANON_ROLE=anon -e PGRST_DB_SCHEMAS=public \
  -e PGRST_DB_PRE_REQUEST=public.runnit_http_identity -e PGRST_DB_CONFIG=false \
  -e PGRST_DB_POOL=1 -e PGRST_SERVER_UNIX_SOCKET=/probe/rest.sock -e PGRST_LOG_LEVEL=error "$source")
unset PGRST_DB_URI password
docker start "$gateway" >/dev/null
for attempt in {1..60}; do
  [[ -S $work/socket/rest.sock ]] && break
  [[ $(docker inspect -f '{{.State.Running}}' "$gateway") == true ]] || break
  sleep 0.5
done
[[ -S $work/socket/rest.sock ]] || { echo 'Isolated PostgREST did not start' >&2; exit 1; }
timeout 45s node "$(dirname "$0")/qa-sprint-http.mjs" "$work/socket/rest.sock"
[[ $(evidence) == "$before" ]]
[[ $(original_receipts runnit_http_fixture) == "$original" ]]
[[ $(psql_fixture runnit_http_fixture <<'SQL'
SELECT NOT EXISTS(SELECT FROM runnit_private.rival_messages)
 AND NOT EXISTS(SELECT FROM runnit_private.rival_inbox_seen)
 AND NOT EXISTS(SELECT FROM runnit_private.rival_duel_arrivals)
 AND NOT EXISTS(SELECT FROM runnit_private.rival_duel_matches)
 AND NOT EXISTS(SELECT FROM runnit_private.rival_duel_plans)
 AND (SELECT count(*)=1 AND bool_and(host_ready AND challenger_ready AND start_at IS NOT NULL AND location IS NULL)
      FROM public.duels WHERE status='abandoned' AND target_distance_m=60
       AND host_user_id='00000000-0000-4000-8000-000000000071'
       AND challenger_user_id='00000000-0000-4000-8000-000000000072')
 AND (SELECT count(*)=2 AND bool_and(cardinality(stamps)=1) FROM runnit_private.rival_send_window)
 AND (SELECT count(*) FROM runnit_private.rival_contacts WHERE stopped_hi AND NOT accepted)=1;
SQL
) == t ]]
[[ $(psql_fixture runnit_http_fixture <<'SQL'
SELECT array_agg(d.target_distance_m::integer ORDER BY d.target_distance_m)=ARRAY[50,60,100]
  AND bool_and(r.run_lo IS NULL AND r.run_hi IS NULL AND r.tag_lo IS NULL AND r.tag_hi IS NULL)
FROM runnit_private.duel_replays r LEFT JOIN public.duels d ON d.id=r.duel_id;
SQL
) == t ]]
echo '[replay-http] private traces cleared on all three distances, both profiles and eight results unchanged'
