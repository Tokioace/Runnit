#!/usr/bin/env bash
# CI only. test_sprint_restore.sh invokes this on its private PostGIS socket
# before the ordinary duel drill. Never touch the source or restored rows.
set -euo pipefail
[[ ${POSTGRES_DB:-} == runnit_schema_test && ${POSTGRES_USER:-} == postgres ]]
cd /tmp/db/release-candidates
export PGHOST=/var/run/postgresql PGUSER=postgres PGPORT=5432
export PGOPTIONS='-c statement_timeout=25s -c lock_timeout=15s'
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
createdb --template=runnit_951_restored runnit_finish_wait
sql+=(-d runnit_finish_wait)
# The upgraded RPC may return a saved receipt, never accept a first
# finish against a retired target. Use only a rolled-back synthetic match.
"${sql[@]}" <<'SQL'
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_finish_wait' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 THEN RAISE EXCEPTION 'Isolated finish copy required'; END IF;
END
$guard$;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 VALUES('30000000-0000-4000-8000-000000000076','00000000-0000-4000-8000-000000000071',
 '00000000-0000-4000-8000-000000000072','SRID=4326;POINT(0 0)',1,75,'matched',
 now()-interval '2 minutes',now()+interval '58 minutes',now()-interval '1 minute',now()-interval '30 seconds',true,true);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $retired$
DECLARE previous public.duel_results; receipt public.duel_results; marker text;
BEGIN
 SELECT * INTO STRICT previous FROM public.duel_results
 WHERE duel_id='30000000-0000-4000-8000-000000000075' AND user_id=auth.uid();
 FOREACH marker IN ARRAY ARRAY['{"x-client-info":"supabase-js-web/legacy"}','{"x-client-info":"runnit/sprint-60-v1"}'] LOOP
  PERFORM set_config('request.headers',marker,true);
  receipt:=public.submit_duel_result(previous.duel_id,11100);
  IF to_jsonb(receipt) IS DISTINCT FROM to_jsonb(previous) THEN RAISE EXCEPTION 'Historical receipt changed'; END IF;
  BEGIN
   PERFORM public.submit_duel_result('30000000-0000-4000-8000-000000000076',11100);
   RAISE EXCEPTION 'Retired distance accepted after upgrade';
  EXCEPTION WHEN check_violation THEN
   IF SQLERRM<>'Invalid race distance' THEN RAISE; END IF;
  END;
 END LOOP;
END
$retired$;
ROLLBACK;
SQL
echo '[sprint-retired] both clients recovered the original receipt and rejected a new finish'
for scenario in session deadline; do
  # Separate new rows for each case. Import only the synthetic, already
  # started lobby as in test_seed_951.sql. Never edit a start time, forge
  # a result or replace the RPC. Restore the lifecycle trigger before use.
  race=$("${sql[@]}" -v scenario="$scenario" <<'SQL'
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_finish_wait' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR EXISTS(SELECT FROM public.duels WHERE status IN ('matched','open'))
 THEN RAISE EXCEPTION 'Isolated idle finish fixture required'; END IF;
END
$guard$;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
WITH timing AS (
 SELECT clock_timestamp()-CASE WHEN :'scenario'='deadline'
   THEN interval '4 hours'-interval '6 seconds' ELSE interval '30 seconds' END AS start_time
)
INSERT INTO public.duels(host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT '00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072',
 'SRID=4326;POINT(0 0)',1,60,'matched',start_time-interval '2 minutes',start_time+interval '58 minutes',
 start_time-interval '1 minute',start_time,true,true FROM timing RETURNING id;
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
-- A separate short login for the guest. Neither existing session changes.
INSERT INTO auth.sessions(id,user_id,not_after)
 SELECT '10000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000072',
        clock_timestamp()+interval '6 seconds' WHERE :'scenario'='session';
COMMIT;
SQL
)
  [[ "$race" =~ ^[0-9a-f-]{36}$ ]]
  params=(-v race="$race" -v scenario="$scenario")

  # A real first result before either cutoff. Keep the guest slot empty.
  "${sql[@]}" "${params[@]}" <<'SQL'
SET ROLE authenticated;
SET test.actor='00000000-0000-4000-8000-000000000071';
SET test.session='10000000-0000-4000-8000-000000000071';
SET test.race=:'race';
DO $host$
DECLARE race uuid:=current_setting('test.race')::uuid; marker text; recorded public.duel_results;
BEGIN
 IF current_setting('request.headers',true) IS NOT NULL THEN RAISE EXCEPTION 'Fresh login required'; END IF;
 FOREACH marker IN ARRAY ARRAY[NULL::text,'{"x-client-info":"supabase-js-web/legacy"}'] LOOP
  IF marker IS NOT NULL THEN PERFORM set_config('request.headers',marker,true); END IF;
  BEGIN
   PERFORM public.submit_duel_result(race,8900,p_distance_m=>60);
   RAISE EXCEPTION 'Unsupported client wrote first 60 m finish';
  EXCEPTION WHEN check_violation THEN
   IF SQLERRM<>'Update RUNNIT for 60 m' THEN RAISE; END IF;
  END;
 END LOOP;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
 recorded:=public.submit_duel_result(race,9001,p_distance_m=>61.4);
 IF (recorded.duel_id=race AND recorded.user_id=auth.uid() AND recorded.time_ms=9001
     AND recorded.distance_m=61.4::double precision) IS NOT TRUE
 THEN RAISE EXCEPTION 'Supported first finish was not stored'; END IF;
END
$host$;
SQL

  # Obtain the precise server deadline. The guest RPC must be in flight
  # before it, and the holder must see that very backend waiting on its row.
  cutoff=$("${sql[@]}" "${params[@]}" <<'SQL'
SELECT CASE WHEN :'scenario'='session'
 THEN (SELECT not_after FROM auth.sessions WHERE id='10000000-0000-4000-8000-000000000073')
 ELSE start_at+interval '4 hours' END FROM public.duels WHERE id=:'race' AND status='matched';
SQL
)
  [[ -n "$cutoff" ]]
  params+=(-v cutoff="$cutoff")
  PGAPPNAME=finish_waiter "${sql[@]}" "${params[@]}" <<'SQL' &
DO $barrier$
BEGIN
 FOR i IN 1..400 LOOP
  PERFORM pg_stat_clear_snapshot();
  IF EXISTS(SELECT FROM pg_locks l JOIN pg_stat_activity a USING(pid)
    WHERE a.datname=current_database() AND a.application_name='finish_holder'
    AND l.locktype='advisory' AND l.granted AND l.classid=399 AND l.objid=60 AND l.objsubid=2)
  THEN RETURN; END IF;
  PERFORM pg_sleep(0.02);
 END LOOP;
 RAISE EXCEPTION 'Missing finish barrier';
END
$barrier$;
SET ROLE authenticated;
SET test.race=:'race';
SET test.scenario=:'scenario';
SET test.cutoff=:'cutoff';
SET test.actor='00000000-0000-4000-8000-000000000072';
SET request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $finish$
DECLARE expired_login boolean:=current_setting('test.scenario')='session';
BEGIN
 PERFORM set_config('test.session',CASE WHEN expired_login THEN '10000000-0000-4000-8000-000000000073'
                                       ELSE '10000000-0000-4000-8000-000000000072' END,true);
 IF runnit_session_private.has_live_session() IS NOT TRUE OR clock_timestamp()>=current_setting('test.cutoff')::timestamptz
 THEN RAISE EXCEPTION 'Finish must start before the cutoff'; END IF;
 BEGIN
  PERFORM public.submit_duel_result(current_setting('test.race')::uuid,9002,p_distance_m=>60.3);
  RAISE EXCEPTION 'Late first finish survived row-lock wait';
 EXCEPTION WHEN insufficient_privilege THEN
  IF NOT expired_login OR SQLERRM<>'Login required' THEN RAISE; END IF;
 WHEN check_violation THEN
  IF expired_login OR SQLERRM<>'Duel finish recovery window expired' THEN RAISE; END IF;
 END;
END
$finish$;
SQL
  waiter=$!
  if ! PGAPPNAME=finish_holder "${sql[@]}" "${params[@]}" <<'SQL'
BEGIN;
SET LOCAL test.cutoff=:'cutoff';
SELECT id FROM public.duels WHERE id=:'race' AND status='matched' FOR UPDATE \gset
DO $holder$
DECLARE cutoff timestamptz:=current_setting('test.cutoff')::timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(399,60);
 FOR i IN 1..400 LOOP
  PERFORM pg_stat_clear_snapshot();
  IF EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database()
    AND application_name='finish_waiter' AND state='active' AND wait_event_type='Lock'
    AND pg_backend_pid()=ANY(pg_blocking_pids(pid)) AND query LIKE '%public.submit_duel_result(%')
  THEN
   IF clock_timestamp()>=cutoff THEN RAISE EXCEPTION 'Observed the blocked finish too late'; END IF;
   PERFORM pg_sleep_until(cutoff+interval '25 milliseconds');
   RETURN;
  END IF;
  PERFORM pg_sleep(0.02);
 END LOOP;
 RAISE EXCEPTION 'No pending finish behind the duel lock';
END
$holder$;
COMMIT;
SQL
  then
    wait "$waiter" || true
    exit 1
  fi
  wait "$waiter"

  # Only the host has a receipt. Even without the capability marker a live
  # owner may retrieve it after four hours, but may never improve its time.
  "${sql[@]}" "${params[@]}" <<'SQL'
SET test.race=:'race';
SET test.scenario=:'scenario';
SET test.cutoff=:'cutoff';
DO $check$
DECLARE race uuid:=current_setting('test.race')::uuid;
BEGIN
 IF clock_timestamp()<=current_setting('test.cutoff')::timestamptz
 OR (SELECT count(*) FROM public.duel_results WHERE duel_id=race)<>1
 OR NOT EXISTS(SELECT FROM public.duels WHERE id=race AND status='matched')
 THEN RAISE EXCEPTION 'Late finish changed the stored race'; END IF;
END
$check$;
-- A nonparticipating read policy must not be needed to verify a receipt.
-- Compare only the test owner's digest against the RPC response.
SELECT encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex') AS receipt
 FROM public.duel_results r WHERE r.duel_id=:'race'
 AND r.user_id='00000000-0000-4000-8000-000000000071' AND r.time_ms=9001 \gset
SET test.receipt=:'receipt';
SET ROLE authenticated;
SET test.actor='00000000-0000-4000-8000-000000000071';
SET test.session='10000000-0000-4000-8000-000000000071';
DO $retry$
DECLARE race uuid:=current_setting('test.race')::uuid; marker text;
BEGIN
 IF current_setting('test.receipt') !~ '^[a-f0-9]{64}$' OR current_setting('request.headers',true) IS NOT NULL
 THEN RAISE EXCEPTION 'Original host result or fresh login missing'; END IF;
 FOREACH marker IN ARRAY ARRAY[NULL::text,'{"x-client-info":"supabase-js-web/legacy"}',
                                '{"x-client-info":"runnit/sprint-60-v1"}'] LOOP
  IF marker IS NOT NULL THEN PERFORM set_config('request.headers',marker,true); END IF;
  IF encode(sha256(convert_to(to_jsonb(public.submit_duel_result(race,8100,p_distance_m=>60))::text,'UTF8')),'hex')
     IS DISTINCT FROM current_setting('test.receipt')
  THEN RAISE EXCEPTION 'Idempotent receipt changed or disappeared'; END IF;
 END LOOP;
END
$retry$;
SQL
  if [[ "$scenario" == session ]]; then
    # The original guest login is still live. A legitimate first finish
    # must complete this match before the next synthetic race is created.
    [[ $("${sql[@]}" "${params[@]}" <<'SQL'
SET ROLE authenticated;
SET test.actor='00000000-0000-4000-8000-000000000072';
SET test.session='10000000-0000-4000-8000-000000000072';
SET request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SELECT (public.submit_duel_result(:'race',9010,p_distance_m=>60.8)).time_ms;
SQL
) == 9010 ]]
  fi
done
echo '[sprint-finish-wait] session and four-hour cutoffs enforced after lock, 60 m headers and first receipts verified'
