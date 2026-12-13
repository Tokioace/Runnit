#!/usr/bin/env bash
# Disposable fresh schema only. Run after test_fresh_schema.sql, before
# test_fresh_schema_finish.sql. Two app connections share one actor and
# target different rows, so a lock on the target duel alone cannot pass.
set -euo pipefail
db="${1:?disposable PostGIS service required}"
sql() { docker exec -i "$db" psql -X -q -U postgres -d runnit_schema_test -v ON_ERROR_STOP=1 "$@"; }

writer=''
seeded=false
cleanup() {
  if [[ -n "$writer" ]]; then
    wait "$writer" || true  # bounded by the writer's statement timeout
    writer=''
  fi
  if [[ "$seeded" == true ]]; then
    sql <<'SQL'
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 THEN RAISE EXCEPTION 'Disposable fixture required for cleanup'; END IF;
END
$guard$;
DELETE FROM public.duels WHERE host_user_id IN
 ('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000062','00000000-0000-4000-8000-000000000063');
DELETE FROM auth.users WHERE id IN
 ('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000062','00000000-0000-4000-8000-000000000063');
DO $empty$
BEGIN
 IF EXISTS(SELECT 1 FROM public.duels) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM auth.sessions)
 THEN RAISE EXCEPTION 'Duel slot fixture not cleaned up'; END IF;
END
$empty$;
COMMIT;
SQL
    seeded=false
  fi
}
trap cleanup EXIT

race() {
  local first="$1" second="$2" started=false
  sql <<'SQL'
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT 1 FROM public.duels) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM auth.sessions)
 THEN RAISE EXCEPTION 'Fresh disposable schema rehearsal required'; END IF;
END
$guard$;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000061','actor@example.invalid','{"display_name":"Actor"}'),
 ('00000000-0000-4000-8000-000000000062','host-a@example.invalid','{"display_name":"HostA"}'),
 ('00000000-0000-4000-8000-000000000063','host-b@example.invalid','{"display_name":"HostB"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000061',NULL);
INSERT INTO public.duels(id,host_user_id,location,max_distance_km,target_distance_m,status) VALUES
 ('20000000-0000-4000-8000-000000000062','00000000-0000-4000-8000-000000000062','SRID=4326;POINT(0 0)',1,60,'open'),
 ('20000000-0000-4000-8000-000000000063','00000000-0000-4000-8000-000000000063','SRID=4326;POINT(0 0)',1,100,'open');
COMMIT;
SQL
  seeded=true
  sql -v action="$first" <<'SQL' &
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='30s';
SET LOCAL application_name='runnit_slot_first';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000061';
SET LOCAL test.session='10000000-0000-4000-8000-000000000061';
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SELECT :'action'='host' AS hosting \gset
\if :hosting
 INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,50,'open') RETURNING id AS created_id \gset
\else
 SELECT (public.join_duel('20000000-0000-4000-8000-000000000062')).id AS joined_id \gset
\endif
RESET ROLE;
-- This marker is never requested by the competitor. Require evidence that
-- the application statements actually contested an advisory lock.
SELECT pg_advisory_xact_lock(870,251);
DO $wait$
DECLARE deadline timestamptz:=clock_timestamp()+interval '20 seconds';
BEGIN
 LOOP
  PERFORM pg_stat_clear_snapshot();
  EXIT WHEN EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_locks l USING(pid)
    WHERE a.application_name='runnit_slot_second' AND l.locktype='advisory'
      AND NOT l.granted AND pg_backend_pid()=ANY(pg_blocking_pids(a.pid)));
  IF clock_timestamp()>deadline THEN RAISE EXCEPTION 'No concurrent duel slot contention observed'; END IF;
  PERFORM pg_sleep(0.05);
 END LOOP;
END
$wait$;
COMMIT;
SQL
  writer=$!
  for attempt in {1..100}; do
    if [[ "$(sql -At -c "SELECT EXISTS(SELECT 1 FROM pg_locks JOIN pg_stat_activity USING(pid)
      WHERE application_name='runnit_slot_first' AND locktype='advisory' AND granted
      AND classid=870 AND objid=251 AND objsubid=2)")" == t ]]; then
      started=true
      break
    fi
    sleep 0.05
  done
  [[ "$started" == true ]]
  sql -v action="$second" <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='30s';
SET LOCAL application_name='runnit_slot_second';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000061';
SET LOCAL test.session='10000000-0000-4000-8000-000000000061';
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET LOCAL test.action=:'action';
DO $compete$
BEGIN
 IF current_setting('test.action')='host' THEN
  BEGIN
   INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,50,'open');
   RAISE EXCEPTION 'Host accepted after concurrent join';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 ELSE
  BEGIN
   PERFORM public.join_duel('20000000-0000-4000-8000-000000000063');
   RAISE EXCEPTION 'Second duel joined after concurrent slot reservation';
  EXCEPTION WHEN check_violation THEN NULL; END;
 END IF;
END
$compete$;
COMMIT;
SQL
  wait "$writer"
  writer=''
  sql -v action="$first" <<'SQL'
SET test.action=:'action';
DO $verify$
DECLARE actor uuid:='00000000-0000-4000-8000-000000000061';
BEGIN
 IF (SELECT count(*) FROM public.duels WHERE actor IN (host_user_id,challenger_user_id))<>1
 OR NOT EXISTS(SELECT 1 FROM public.duels WHERE id='20000000-0000-4000-8000-000000000063'
               AND status='open' AND challenger_user_id IS NULL)
 THEN RAISE EXCEPTION 'Unexpected participant or second offer state'; END IF;
 IF current_setting('test.action')='host' THEN
  IF NOT EXISTS(SELECT 1 FROM public.duels WHERE host_user_id=actor AND status='open')
  THEN RAISE EXCEPTION 'First insert missing'; END IF;
 ELSIF NOT EXISTS(SELECT 1 FROM public.duels WHERE id='20000000-0000-4000-8000-000000000062'
                  AND challenger_user_id=actor AND status='matched')
 THEN RAISE EXCEPTION 'First join missing'; END IF;
END
$verify$;
SQL
  cleanup
  echo "[duel-slot] $first committed, concurrent $second rejected"
}

race host join
race join host
race join join
