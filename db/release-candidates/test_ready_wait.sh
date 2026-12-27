#!/usr/bin/env bash
# Only inside test_sprint_restore.sh's disposable, networkless PostGIS service.
# Clone before invalidating synthetic sessions. The restored 951 copy and the
# independently exercised concurrent finishes keep their original rows.
set -euo pipefail
[[ ${POSTGRES_DB:-} == runnit_schema_test && ${POSTGRES_USER:-} == postgres ]]
cd /tmp/db/release-candidates
export PGHOST=/var/run/postgresql PGUSER=postgres PGPORT=5432
export PGOPTIONS='-c statement_timeout=20s -c lock_timeout=12s'
sql=(psql -X -qAt -v ON_ERROR_STOP=1)
"${sql[@]}" -d runnit_951_restored <<'SQL'
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.duels)<>1 OR (SELECT count(*) FROM public.duel_results)<>2
 OR NOT EXISTS(SELECT FROM public.duels WHERE id='30000000-0000-4000-8000-000000000075'
               AND target_distance_m=75 AND status='completed')
 THEN RAISE EXCEPTION 'Isolated restored fixture required'; END IF;
END
$guard$;
SQL
# Fail if the destination exists. The service removes all copies together.
createdb --template=runnit_951_restored runnit_ready_wait
sql+=(-d runnit_ready_wait)
race=$("${sql[@]}" <<'SQL'
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_ready_wait' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 THEN RAISE EXCEPTION 'Local Ready fixture required'; END IF;
END
$guard$;
INSERT INTO auth.sessions(id,user_id,not_after) VALUES
 ('10000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000071',NULL),
 ('10000000-0000-4000-8000-000000000074','00000000-0000-4000-8000-000000000071',NULL);
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,60,'open') RETURNING id;
COMMIT;
SQL
)
[[ "$race" =~ ^[0-9a-f-]{36}$ ]]
sql+=(-v race="$race")
"${sql[@]}" <<'SQL'
SET ROLE authenticated;
SET request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET test.actor='00000000-0000-4000-8000-000000000072';
SET test.session='10000000-0000-4000-8000-000000000072';
SET test.race=:'race';
DO $peer$
DECLARE race uuid:=current_setting('test.race')::uuid; lobby public.duels;
BEGIN
 PERFORM public.join_duel(race);
 lobby:=public.ready_for_duel(race);
 IF (lobby.status='matched' AND lobby.target_distance_m=60 AND lobby.challenger_ready
     AND NOT lobby.host_ready AND lobby.start_at IS NULL) IS NOT TRUE
 THEN RAISE EXCEPTION 'Challenger alone must not schedule a start'; END IF;
END
$peer$;
SQL

# Both denied requests and the accepted one must pass the initial live-session
# check, then really queue behind the same duel row. No clock or RPC stubs.
for attempt in revoked expired live; do
  case "$attempt" in
    revoked) session=73 ;;
    expired) session=74 ;;
    live) session=71 ;;
  esac
  params=(-v attempt="$attempt" -v login="10000000-0000-4000-8000-0000000000$session")
  PGAPPNAME=ready_waiter "${sql[@]}" "${params[@]}" <<'SQL' &
DO $barrier$
BEGIN
 FOR i IN 1..400 LOOP
  PERFORM pg_stat_clear_snapshot();
  IF EXISTS(SELECT FROM pg_locks l JOIN pg_stat_activity a USING(pid)
            WHERE a.datname=current_database() AND a.application_name='ready_holder'
              AND l.locktype='advisory' AND l.granted AND l.classid=397 AND l.objid=60 AND l.objsubid=2)
  THEN RETURN; END IF;
  PERFORM pg_sleep(0.02);
 END LOOP;
 RAISE EXCEPTION 'Ready holder did not acquire the duel';
END
$barrier$;
SET ROLE authenticated;
SET test.actor='00000000-0000-4000-8000-000000000071';
SET test.session=:'login';
SET test.attempt=:'attempt';
SET test.race=:'race';
SET request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $waiter$
DECLARE lobby public.duels; live boolean:=current_setting('test.attempt')='live';
BEGIN
 IF runnit_session_private.has_live_session() IS NOT TRUE
 THEN RAISE EXCEPTION 'Ready began without a valid session'; END IF;
 BEGIN
  lobby:=public.ready_for_duel(current_setting('test.race')::uuid);
 EXCEPTION WHEN insufficient_privilege THEN
  IF live OR SQLERRM<>'Login required' THEN RAISE; END IF;
  RETURN;
 END;
 IF NOT live THEN RAISE EXCEPTION 'Ready survived session loss while waiting'; END IF;
 IF (lobby.host_ready AND lobby.challenger_ready AND lobby.start_at<=clock_timestamp()+interval '10 seconds')
    IS NOT TRUE THEN RAISE EXCEPTION 'Ready failed to schedule both runners'; END IF;
END
$waiter$;
SQL
  waiter=$!
  # The same commit makes a changed session visible and releases the duel.
  # Bound the actual decision from below without measuring shell latency.
  if ! lower=$(
    PGAPPNAME=ready_holder "${sql[@]}" "${params[@]}" <<'SQL'
BEGIN;
SET LOCAL test.session=:'login';
SET LOCAL test.attempt=:'attempt';
SELECT id FROM public.duels WHERE id=:'race' AND status='matched' AND challenger_ready
 AND NOT host_ready AND start_at IS NULL FOR UPDATE \gset
DO $holder$
BEGIN
 PERFORM pg_advisory_xact_lock(397,60);
 FOR i IN 1..400 LOOP
  PERFORM pg_stat_clear_snapshot();
  IF EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database()
    AND application_name='ready_waiter' AND state='active' AND wait_event_type='Lock'
    AND pg_backend_pid()=ANY(pg_blocking_pids(pid)) AND query LIKE '%public.ready_for_duel(%')
  THEN
   -- Make the gap from statement_timestamp distinct even on a fast server.
   PERFORM pg_sleep(0.1);
   IF current_setting('test.attempt')='revoked' THEN
    DELETE FROM auth.sessions WHERE id=current_setting('test.session')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Expected session for revocation'; END IF;
   ELSIF current_setting('test.attempt')='expired' THEN
    UPDATE auth.sessions SET not_after=clock_timestamp() WHERE id=current_setting('test.session')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Expected session for expiry'; END IF;
   END IF;
   RETURN;
  END IF;
  PERFORM pg_sleep(0.02);
 END LOOP;
 RAISE EXCEPTION 'Ready never waited on the locked duel';
END
$holder$;
SELECT clock_timestamp();
COMMIT;
SQL
  ); then
    wait "$waiter" || true
    exit 1
  fi
  wait "$waiter"
  if [[ "$attempt" != live ]]; then
    [[ $("${sql[@]}" -c "SELECT NOT host_ready AND challenger_ready AND start_at IS NULL
      FROM public.duels WHERE id='$race' AND status='matched'") == t ]]
  fi
done

# Fresh authenticated requests from both devices must retain the original
# start. Use the server's own timestamps on either side of the lock release.
"${sql[@]}" -v lower="$lower" <<'SQL'
SET ROLE authenticated;
SET request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET test.race=:'race';
SET test.lower=:'lower';
DO $retry$
DECLARE lobby public.duels; actor text;
BEGIN
 FOREACH actor IN ARRAY ARRAY['71','72'] LOOP
  PERFORM set_config('test.actor','00000000-0000-4000-8000-0000000000'||actor,true);
  PERFORM set_config('test.session','10000000-0000-4000-8000-0000000000'||actor,true);
  SELECT * INTO STRICT lobby FROM public.duels WHERE id=current_setting('test.race')::uuid;
  IF (lobby.host_ready AND lobby.challenger_ready
      AND lobby.start_at>=current_setting('test.lower')::timestamptz+interval '10 seconds') IS NOT TRUE
  OR to_jsonb(public.ready_for_duel(lobby.id)) IS DISTINCT FROM to_jsonb(lobby)
  THEN RAISE EXCEPTION 'A lock shortened the countdown or a retry changed the duel'; END IF;
 END LOOP;
END
$retry$;
SQL
echo '[sprint-ready-wait] revoked and expired sessions refused after lock, full ten seconds and both retries verified'
