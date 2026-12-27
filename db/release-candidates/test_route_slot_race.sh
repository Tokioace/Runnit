#!/usr/bin/env bash
# Run only after the rollback rehearsal on the disposable PostGIS service.
# Install once so separate connections exercise the actual committed policy.
set -euo pipefail
db="${1:?disposable PostGIS service required}"
sql() { docker exec -i "$db" psql -X -q -U postgres -d runnit_schema_test -v ON_ERROR_STOP=1 "$@"; }

sql <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT 1 FROM auth.sessions) OR EXISTS(SELECT 1 FROM public.duels)
 THEN RAISE EXCEPTION 'Fresh isolated schema required'; END IF;
END
$guard$;
\i /tmp/db/release-candidates/route_training_slots.sql
COMMIT;
SQL

writer=''
seeded=false
cleanup() {
  if [[ -n "$writer" ]]; then
    wait "$writer" || true
    writer=''
  fi
  if [[ "$seeded" == true ]]; then
    sql <<'SQL'
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 THEN RAISE EXCEPTION 'Disposable fixture required for cleanup'; END IF;
END
$guard$;
DELETE FROM public.duels WHERE host_user_id IN
 ('00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000082');
DELETE FROM auth.users WHERE id IN
 ('00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000082');
DO $empty$
BEGIN
 IF EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 OR EXISTS(SELECT 1 FROM auth.sessions) OR EXISTS(SELECT 1 FROM public.duels)
 OR EXISTS(SELECT 1 FROM runnit_private.route_training_slots)
 THEN RAISE EXCEPTION 'Route slot fixture not cleaned up'; END IF;
END
$empty$;
COMMIT;
SQL
    seeded=false
  fi
}
trap cleanup EXIT

race() {
  local first="$1" second="$2" outcome="${3:-commit}" started=false
  sql <<'SQL'
BEGIN;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000081','practice-a@example.invalid','{"display_name":"PracticeA"}'),
 ('00000000-0000-4000-8000-000000000082','practice-b@example.invalid','{"display_name":"PracticeB"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000081',NULL),
 ('10000000-0000-4000-8000-000000000083','00000000-0000-4000-8000-000000000081',NULL);
INSERT INTO public.duels(id,host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES('30000000-0000-4000-8000-000000000082','00000000-0000-4000-8000-000000000082','SRID=4326;POINT(0 0)',1,100,'open');
COMMIT;
SQL
  seeded=true
  sql -v action="$first" -v outcome="$outcome" <<'SQL' &
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='30s';
SET LOCAL application_name='runnit_training_first';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000081';
SET LOCAL test.session='10000000-0000-4000-8000-000000000081';
SET LOCAL test.action=:'action';
SET LOCAL test.outcome=:'outcome';
SET LOCAL request.headers='{}';
DO $first$
BEGIN
 CASE current_setting('test.action')
 WHEN 'train' THEN
  IF (public.route_training_slot(auth.uid(),'claim','20000000-0000-4000-8000-000000000081',1)->>'ok')
      IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'First training blocked'; END IF;
 WHEN 'host' THEN
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
   VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,50,'open');
 WHEN 'join' THEN
  PERFORM public.join_duel('30000000-0000-4000-8000-000000000082');
 WHEN 'hold' THEN
  IF runnit_session_private.can_enter_duel() IS NOT TRUE THEN RAISE EXCEPTION 'Empty slot blocked'; END IF;
 END CASE;
END
$first$;
RESET ROLE;
-- The second transaction never requests the marker. It must wait on the
-- same actor advisory lock, not a row, a unique index or a sleep interval.
SELECT pg_advisory_xact_lock(870,261);
DO $wait$
DECLARE deadline timestamptz:=clock_timestamp()+interval '20 seconds'; expiry timestamptz;
BEGIN
 LOOP
  PERFORM pg_stat_clear_snapshot();
  EXIT WHEN EXISTS(SELECT 1 FROM pg_stat_activity a JOIN pg_locks l USING(pid)
    WHERE a.application_name='runnit_training_second' AND l.locktype='advisory'
    AND NOT l.granted AND pg_backend_pid()=ANY(pg_blocking_pids(a.pid)));
  IF clock_timestamp()>deadline THEN RAISE EXCEPTION 'No concurrent training contention observed'; END IF;
  PERFORM pg_sleep(0.05);
 END LOOP;
 IF current_setting('test.outcome')='revoke' THEN
  DELETE FROM auth.sessions WHERE id='10000000-0000-4000-8000-000000000083';
  IF NOT FOUND THEN RAISE EXCEPTION 'Expected a live session at contention'; END IF;
 ELSIF current_setting('test.outcome')='expire' THEN
  UPDATE runnit_private.route_training_slots SET expires_at=clock_timestamp()+interval '200 milliseconds'
   WHERE user_id='00000000-0000-4000-8000-000000000081' RETURNING expires_at INTO STRICT expiry;
  PERFORM pg_sleep_until(expiry);
 END IF;
END
$wait$;
SELECT :'outcome'='rollback' AS undo \gset
\if :undo
 ROLLBACK;
\else
 COMMIT;
\endif
SQL
  writer=$!
  for attempt in {1..100}; do
    if [[ "$(sql -At -c "SELECT EXISTS(SELECT 1 FROM pg_locks JOIN pg_stat_activity USING(pid)
      WHERE application_name='runnit_training_first' AND locktype='advisory' AND granted
      AND classid=870 AND objid=261 AND objsubid=2)")" == t ]]; then
      started=true
      break
    fi
    sleep 0.05
  done
  [[ "$started" == true ]]
  sql -v action="$second" -v outcome="$outcome" <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='30s';
SET LOCAL application_name='runnit_training_second';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000081';
SET LOCAL test.session='10000000-0000-4000-8000-000000000083';
SET LOCAL test.action=:'action';
SET LOCAL test.outcome=:'outcome';
SET LOCAL request.headers='{}';
DO $compete$
DECLARE action text:=current_setting('test.action'); outcome text:=current_setting('test.outcome');
        accepted boolean:=false; ack jsonb;
BEGIN
 BEGIN
  CASE action
  WHEN 'train' THEN
   ack:=public.route_training_slot(auth.uid(),'claim','20000000-0000-4000-8000-000000000083',1);
   accepted:=(ack->>'ok')::boolean;
  WHEN 'renew' THEN
   -- The same login and exact attempt must not revive an expired lease.
   PERFORM set_config('test.session','10000000-0000-4000-8000-000000000081',true);
   ack:=public.route_training_slot(auth.uid(),'renew','20000000-0000-4000-8000-000000000081',1);
   accepted:=(ack->>'ok')::boolean;
  WHEN 'host' THEN
   INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
    VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,50,'open');
   accepted:=true;
  WHEN 'join' THEN
   PERFORM public.join_duel('30000000-0000-4000-8000-000000000082');
   accepted:=true;
  END CASE;
  IF outcome='revoke' THEN RAISE EXCEPTION 'Lost session was not rejected'; END IF;
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN
  IF NOT ((SQLSTATE='42501' AND (action='host' OR outcome='revoke'))
       OR (SQLSTATE='23514' AND action='join')) THEN RAISE; END IF;
 END;
 IF accepted IS DISTINCT FROM (outcome='rollback')
 THEN RAISE EXCEPTION 'Unexpected admission for % after %',action,outcome; END IF;
END
$compete$;
COMMIT;
SQL
  wait "$writer"
  writer=''
  sql -v first="$first" -v second="$second" -v outcome="$outcome" <<'SQL'
SET test.first=:'first';
SET test.second=:'second';
SET test.outcome=:'outcome';
DO $verify$
DECLARE actor uuid:='00000000-0000-4000-8000-000000000081';
 outcome text:=current_setting('test.outcome');
 winner text:=CASE WHEN outcome='rollback' THEN current_setting('test.second') ELSE current_setting('test.first') END;
BEGIN
 IF EXISTS(SELECT 1 FROM runnit_private.route_training_slots WHERE user_id=actor AND expires_at>clock_timestamp())
     IS DISTINCT FROM (winner='train' AND outcome<>'expire')
 OR (SELECT count(*) FROM public.duels WHERE actor IN (host_user_id,challenger_user_id))
     <> (CASE WHEN winner IN ('host','join') THEN 1 ELSE 0 END)
 THEN RAISE EXCEPTION 'Unexpected simultaneous or missing admission'; END IF;
 IF winner='host' AND NOT EXISTS(SELECT 1 FROM public.duels WHERE host_user_id=actor AND status='open')
 THEN RAISE EXCEPTION 'Missing hosted offer'; END IF;
 IF winner='join' AND NOT EXISTS(SELECT 1 FROM public.duels WHERE challenger_user_id=actor AND status='matched')
 THEN RAISE EXCEPTION 'Missing matched offer'; END IF;
 IF (outcome='revoke') IS DISTINCT FROM (NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id='10000000-0000-4000-8000-000000000083'))
 THEN RAISE EXCEPTION 'Unexpected login state'; END IF;
END
$verify$;
SQL
  cleanup
  echo "[training-slot] $first vs $second: $outcome verified"
}

race train host
race train join
race host train
race join train
race train train
race train host rollback
race join train rollback
race train train rollback
race hold train revoke
race train renew expire
