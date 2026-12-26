#!/usr/bin/env bash
# Only inside the disposable PostGIS service, on one of the two synthetic restores.
set -euo pipefail
[[ ${POSTGRES_DB:-} == runnit_schema_test && ${POSTGRES_USER:-} == postgres ]]
cd /tmp/db/release-candidates
export PGHOST=/var/run/postgresql PGUSER=postgres PGPORT=5432
if (( $# )); then
  # Only the second, networkless PG17 cluster created by the recovery drill.
  [[ $# == 1 && $1 =~ ^/tmp/runnit-cluster\.[a-zA-Z0-9]{8}$ && $(id -un) == postgres &&
     -O $1 && ! -L $1 && -S $1/.s.PGSQL.5432 && -f $1/data/postmaster.pid ]]
  export PGHOST=$1
fi
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSWORD
sql=(psql -X -qAtw -h "$PGHOST" -v ON_ERROR_STOP=1 -d runnit_951_restored)
"${sql[@]}" <<'SQL'
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres' OR inet_client_addr() IS NOT NULL
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users WHERE leaderboard_opt_in IS FALSE)<>2
 OR (SELECT count(*) FROM public.duels)<>1 OR (SELECT count(*) FROM public.duel_results)<>2
 OR NOT EXISTS(SELECT FROM public.duels WHERE id='30000000-0000-4000-8000-000000000075'
                AND target_distance_m=75 AND status='completed')
 THEN RAISE EXCEPTION 'Isolated upgraded recovery fixture required'; END IF;
END
$guard$;
SQL

# Each request uses a fresh connection. Only setup and clock observation
# use the fixture owner. Switch session authorization before SET ROLE to
# exercise the gateway membership rather than relying on superuser rights.
request() {
  local runner=$1
  shift
  [[ "$runner" == 71 || "$runner" == 72 ]]
  "${sql[@]}" -c "SET SESSION AUTHORIZATION authenticator; SET ROLE authenticated;
    SET test.actor='00000000-0000-4000-8000-0000000000$runner';
    SET test.session='10000000-0000-4000-8000-0000000000$runner';
    SET request.headers='{\"x-client-info\":\"runnit/sprint-60-v1\"}';" "$@" -f -
}
# Check real authenticated calls after commit, including the response unit.
for runner in 71 72; do
  request "$runner" <<'SQL'
DO $clock_probe$
DECLARE start_ms double precision; reported double precision;
BEGIN
 start_ms:=extract(epoch FROM clock_timestamp())::double precision*1000;
 reported:=public.duel_server_clock();
 IF session_user<>'authenticator' OR current_user<>'authenticated' OR reported IS NULL OR reported<start_ms OR reported>extract(epoch FROM clock_timestamp())::double precision*1000
 THEN RAISE EXCEPTION 'Invalid server clock sample'; END IF;
END
$clock_probe$;
SQL
done
echo '[sprint-clock] restored with no paired RPCs, checked clock and both pair definitions, sampled both clients'
for meters in 50 100; do
  "${sql[@]}" -v phase="$meters" -v client=mixed -v race='' -v fingerprint='' -f test_sprint_duel_mixed.sql
done
echo '[sprint-mixed] 951 hosted 50 m and joined 100 m, nearby discovery and shared countdown verified, both rolled back'
# Record a digest only. Each client reads the committed match over its own
# connection. The supported client must recover the same row after both denials.
probe_active() {
  local phase=$1 fingerprint client
  fingerprint=$(request 71 -v race="$race" <<'SQL'
SELECT encode(sha256(convert_to(to_jsonb(d)::text,'UTF8')),'hex') FROM public.duels d WHERE d.id=:'race';
SQL
)
  [[ "$fingerprint" =~ ^[0-9a-f]{64}$ ]]
  for client in legacy missing current; do
    "${sql[@]}" -v phase="$phase" -v race="$race" -v fingerprint="$fingerprint" -v client="$client" \
      -f test_sprint_duel_mixed.sql
  done
}
race=$(request 71 <<'SQL'
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,60,'open') RETURNING id;
SQL
)
[[ "$race" =~ ^[0-9a-f-]{36}$ ]]
probe_active open
[[ $(request 72 -v race="$race" <<'SQL'
SELECT (public.join_duel(:'race')).target_distance_m;
SQL
) == 60 ]]
[[ $(request 72 -v race="$race" <<'SQL'
SELECT challenger_ready AND NOT host_ready AND start_at IS NULL
 FROM public.ready_for_duel(:'race');
SQL
) == t ]]
probe_active waiting
request 71 -v race="$race" <<'SQL'
SET test.race=:'race';
DO $ready$
DECLARE
 before_ready timestamptz;
 duel public.duels;
BEGIN
 before_ready:=clock_timestamp();
 duel:=public.ready_for_duel(current_setting('test.race')::uuid);
 IF (duel.challenger_ready AND duel.host_ready AND duel.status='matched'
   AND duel.target_distance_m=60
   AND duel.start_at BETWEEN before_ready+interval '10 seconds' AND clock_timestamp()+interval '10 seconds') IS NOT TRUE
 THEN RAISE EXCEPTION '60 m paired start not scheduled'; END IF;
END
$ready$;
SQL
request 72 -v race="$race" <<'SQL'
SET test.race=:'race';
DO $early$
BEGIN
 PERFORM public.submit_duel_result(current_setting('test.race')::uuid,9002,p_distance_m=>60.3);
 RAISE EXCEPTION 'Prestart finish accepted';
EXCEPTION WHEN check_violation THEN
 IF SQLERRM<>'Duel has not started or is no longer active' THEN RAISE; END IF;
END
$early$;
SQL
probe_active countdown
echo '[sprint-compat] 60 m hidden from 951 and headerless clients, Join and Ready denied, current client recovered all three snapshots'

# Use actual SQL time, independent autocommits and GPS overshoot on both lanes.
"${sql[@]}" -v race="$race" <<'SQL'
SELECT pg_sleep(GREATEST(0,extract(epoch FROM (start_at + interval '9.1 seconds' - clock_timestamp()))))
 FROM public.duels WHERE id=:'race';
SQL
finish() {
  local reported
  reported=$(request "$1" -v race="$race" -v ms="$2" -v meters="$3" <<'SQL'
SELECT time_ms FROM public.submit_duel_result(:'race',:ms,p_distance_m=>:meters);
SQL
)
  [[ "$reported" == "$4" ]]
}
# Hold this one row until both real RPCs are observed waiting in PostgreSQL.
# No artificial delays in the RPCs and no reliance on shell scheduling.
PGAPPNAME=sprint_barrier "${sql[@]}" -v race="$race" <<'SQL' &
BEGIN;
SELECT 1 FROM public.duels WHERE id=:'race' FOR UPDATE;
SELECT pg_advisory_xact_lock(951,60);
DO $overlap$
BEGIN
 FOR attempt IN 1..300 LOOP
  PERFORM pg_stat_clear_snapshot();
  IF (SELECT count(DISTINCT application_name) FROM pg_stat_activity
      WHERE datname=current_database() AND application_name IN ('sprint_a','sprint_b')
        AND state='active' AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid))>0
        AND query LIKE '%public.submit_duel_result(%')=2 THEN RETURN; END IF;
  PERFORM pg_sleep(0.02);
 END LOOP;
 RAISE EXCEPTION 'Both finishes must overlap';
END
$overlap$;
COMMIT;
SQL
barrier=$!
await_barrier() {
  local key=$1 attempt
  for attempt in {1..100}; do
    if [[ $("${sql[@]}" -c "SELECT EXISTS(SELECT FROM pg_locks JOIN pg_stat_activity USING(pid)
      WHERE application_name='sprint_barrier' AND locktype='advisory' AND granted
        AND classid=951 AND objid=$key AND objsubid=2)") == t ]]; then
      return 0
    fi
    sleep 0.02
  done
  return 1
}
await_barrier 60
PGAPPNAME=sprint_a finish 71 9001 61.4 9001 & host=$!
PGAPPNAME=sprint_b finish 72 9002 60.3 9002 & guest=$!
wait "$barrier"
wait "$host"
wait "$guest"
# A delayed retry must return the original result, never swap the winner.
finish 72 8600 60 9002
for client in legacy current; do
  for runner in 71 72; do
    "${sql[@]}" -v client="$client" -v runner="$runner" -v race="$race" -f test_sprint_duel_history.sql
  done
done
"${sql[@]}" -v race="$race" -f test_sprint_duel_ranking.sql
"${sql[@]}" -v race="$race" -f test_sprint_duel_replay.sql
echo '[sprint-replay] both 60 m traces verified with matching finishes and mutual consent, then revoked'

# The previous test rolled back both consents. Leave the live 60 m fixture
# untouched and use the archived fixture only as the FK for an expired,
# empty cancellation receipt. No trace or session tag goes into the receipt.
offer() {
  local state
  state=$(request 71 -v race="$race" <<'SQL'
SELECT public.duel_replay(auth.uid(),:'race','status',NULL)->>'state';
SQL
)
  [[ $state == "$1" ]]
}
sweep() {
  local removed
  removed=$("${sql[@]}" -c "SET statement_timeout='3s'" -c 'SELECT runnit_private.cleanup_duel_replays(100);')
  [[ $removed == "$1" ]]
}
sweep 0
offer available
"${sql[@]}" <<'SQL'
INSERT INTO runnit_private.duel_replays(duel_id,lo,hi,expires_at)
 SELECT id,least(host_user_id,challenger_user_id),greatest(host_user_id,challenger_user_id),
        clock_timestamp()-interval '1 second'
 FROM public.duels WHERE id='30000000-0000-4000-8000-000000000075';
SQL
PGAPPNAME=sprint_barrier "${sql[@]}" <<'SQL' &
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $hold$
BEGIN
 PERFORM 1 FROM runnit_private.duel_replays WHERE expires_at<=clock_timestamp() FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM runnit_private.duel_replay_sweep)
 THEN RAISE EXCEPTION 'Missing locked receipt or initial sweep'; END IF;
 PERFORM pg_advisory_xact_lock(951,61);
 FOR attempt IN 1..400 LOOP
  IF NOT EXISTS(SELECT FROM runnit_private.duel_replay_sweep) THEN RETURN; END IF;
  PERFORM pg_sleep(0.02);
 END LOOP;
 RAISE EXCEPTION 'Skipped lock left the previous receipt valid';
END
$hold$;
ROLLBACK;
SQL
barrier=$!
await_barrier 61
sweep 0
wait "$barrier"
offer closed
sweep 1
offer available
# Restore the exact initial empty worker state for the next recovery drill.
"${sql[@]}" -c 'DELETE FROM runnit_private.duel_replay_sweep WHERE singleton'
echo '[sprint-replay] locked expiry blocked consent despite zero removals, next sweep reopened it'
echo '[sprint-duel] 60 m paired start, concurrent finishes, retry, archive, fresh client reads and ranking consent verified'
