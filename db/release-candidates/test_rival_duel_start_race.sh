#!/usr/bin/env bash
# Disposable CI PostGIS only. Run immediately after the rollback-only
# test_rival_duel_start.sql. Install the same candidates in the disposable
# schema so four independent connections see the actual committed guards.
set -euo pipefail
db="$1"
[[ -n "$db" ]]
sql() { docker exec -i "$db" psql -X -q -U postgres -d runnit_schema_test -v ON_ERROR_STOP=1 "$@"; }

first=''
second=''
training=''
seeded=false
cleanup() {
  for pid in "$first" "$second" "$training"; do
    if [[ -n "$pid" ]]; then wait "$pid" || true; fi
  done
  if [[ "$seeded" == true ]]; then
    sql <<'SQL'
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR to_regclass('runnit_start_race_fixture.images') IS NULL
 THEN RAISE EXCEPTION 'Disposable private start fixture required'; END IF;
END
$guard$;
DROP TRIGGER audit_rival_start_race ON public.duels;
DROP FUNCTION runnit_start_race_fixture.record_insert();
DROP TABLE runnit_start_race_fixture.images;
DROP SCHEMA runnit_start_race_fixture;
DELETE FROM public.duels WHERE host_user_id IN
 ('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072');
DELETE FROM auth.users WHERE id IN
 ('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072');
DO $empty$
BEGIN
 IF EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM public.archived_personal_duel_times) OR EXISTS(SELECT FROM runnit_private.route_training_slots)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_arrivals) OR EXISTS(SELECT FROM runnit_private.rival_duel_matches)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_plans) OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 THEN RAISE EXCEPTION 'Private start fixture cleanup incomplete'; END IF;
END
$empty$;
COMMIT;
SQL
    seeded=false
  fi
}
trap cleanup EXIT

sql <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM public.archived_personal_duel_times) OR EXISTS(SELECT FROM runnit_private.route_training_slots)
 THEN RAISE EXCEPTION 'Fresh disposable schema after route-slot rehearsal required'; END IF;
END
$guard$;
\i /tmp/db/release-candidates/rival_contacts.sql
\i /tmp/db/release-candidates/rival_messages.sql
\i /tmp/db/release-candidates/rival_reports.sql
\i /tmp/db/release-candidates/rival_duel_plans.sql
\i /tmp/db/release-candidates/rival_duel_start.sql
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000071','start-a@example.invalid','{"display_name":"RunnerA"}'),
 ('00000000-0000-4000-8000-000000000072','start-b@example.invalid','{"display_name":"RunnerB"}');
INSERT INTO auth.sessions VALUES
 ('10000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000071',NULL),
 ('10000000-0000-4000-8000-000000000072','00000000-0000-4000-8000-000000000072',NULL),
 ('10000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000071',NULL),
 ('10000000-0000-4000-8000-000000000074','00000000-0000-4000-8000-000000000072',NULL);
-- Trusted historical evidence only. Restore the real lifecycle before
-- creating the plan, installing the audit trigger and admitting any runner.
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,max_distance_km,target_distance_m,status,
 created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 VALUES('20000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000071',
 '00000000-0000-4000-8000-000000000072',1,60,'completed',now()-interval '2 hours',now()-interval '1 hour',
 now()-interval '119 minutes',now()-interval '118 minutes',true,true);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds'
 FROM public.duels d CROSS JOIN LATERAL (VALUES (d.host_user_id,10500),(d.challenger_user_id,11000)) v(runner,ms);
CREATE SCHEMA runnit_start_race_fixture;
CREATE TABLE runnit_start_race_fixture.images(id uuid,status text,has_location boolean);
CREATE FUNCTION runnit_start_race_fixture.record_insert() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='pg_catalog' AS $body$
BEGIN
 INSERT INTO runnit_start_race_fixture.images VALUES(NEW.id,NEW.status,NEW.location IS NOT NULL);
 RETURN NULL;
END
$body$;
REVOKE ALL ON FUNCTION runnit_start_race_fixture.record_insert() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER audit_rival_start_race AFTER INSERT ON public.duels
 FOR EACH ROW EXECUTE FUNCTION runnit_start_race_fixture.record_insert();
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $prepare$
DECLARE a uuid:='00000000-0000-4000-8000-000000000071'; b uuid:='00000000-0000-4000-8000-000000000072';
 pid uuid:='30000000-0000-4000-8000-000000000071'; slot_ms bigint:=floor(extract(epoch FROM now())*1000)::bigint+300000;
 version uuid; rev uuid;
BEGIN
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000071',true);
 version:=(public.rival_contacts(a,'request',b,NULL)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000072',true);
 version:=(public.rival_contacts(b,'accept',a,version)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000071',true);
 rev:=(public.rival_duel_plans(a,'propose',b,version,pid,NULL,60,ARRAY[slot_ms],NULL)#>>'{plan,revision}')::uuid;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-000000000072',true);
 IF (public.rival_duel_plans(b,'accept',a,version,pid,rev,NULL,NULL,slot_ms)#>>'{plan,slot}')::bigint
   IS DISTINCT FROM slot_ms THEN RAISE EXCEPTION 'Private appointment fixture failed'; END IF;
END
$prepare$;
COMMIT;
SQL
seeded=true

# Markers establish which transaction has entered its RPC. Each writer
# also checks pg_blocking_pids and the actual hashed application lock(s).
wait_for_marker() {
  local marker="$1"
  for attempt in {1..100}; do
    if [[ "$(sql -At -c "SELECT EXISTS(SELECT FROM pg_locks l JOIN pg_stat_activity a USING(pid)
      WHERE a.application_name='runnit_start_$marker' AND l.locktype='advisory'
       AND l.granted AND l.classid=870 AND l.objid=$marker AND l.objsubid=2)")" == t ]]; then
      return 0
    fi
    sleep 0.05
  done
  echo "Private start marker $marker never reached" >&2
  return 1
}

arrive() {
  local marker="$1" who="$2" peer="$3" expected="$4"
  sql -v marker="$marker" -v who="$who" -v peer="$peer" -v expected="$expected" <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='35s';
SET LOCAL test.marker=:'marker';
SELECT 'runnit_start_'||:'marker' AS app, '00000000-0000-4000-8000-0000000000'||:'who' AS actor,
 '10000000-0000-4000-8000-0000000000'||:'who' AS login,
 '40000000-0000-4000-8000-0000000000'||:'who' AS attempt,
 '00000000-0000-4000-8000-0000000000'||:'peer' AS peer_id \gset
SELECT contact_version,revision,id AS plan_id FROM runnit_private.rival_duel_plans WHERE state='accepted' \gset
SET LOCAL application_name=:'app';
SET LOCAL test.actor=:'actor';
SET LOCAL test.session=:'login';
SET LOCAL test.expected=:'expected';
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET LOCAL ROLE authenticated;
SELECT public.rival_duel_start(auth.uid(),'arrive',:'peer_id',:'contact_version',:'plan_id',:'revision',:'attempt',1) AS ack \gset
SET LOCAL test.ack=:'ack';
DO $check$
BEGIN
 IF current_setting('test.ack')::jsonb->>'state' IS DISTINCT FROM current_setting('test.expected')
 THEN RAISE EXCEPTION 'Unexpected private arrival result'; END IF;
END
$check$;
RESET ROLE;
SELECT pg_advisory_xact_lock(870,:'marker'::integer);
DO $contention$
DECLARE deadline timestamptz:=clock_timestamp()+interval '20 seconds';
 first_writer boolean:=current_setting('test.marker')='271'; waiting integer;
BEGIN
 LOOP
  PERFORM pg_stat_clear_snapshot();
  WITH expected(app,key) AS (
   SELECT 'runnit_start_272',hashtextextended('runnit:contacts:00000000-0000-4000-8000-000000000071',0) WHERE first_writer
   UNION ALL SELECT 'runnit_start_train',hashtextextended('runnit:duel:00000000-0000-4000-8000-000000000071',0) WHERE NOT first_writer
   UNION ALL SELECT 'runnit_start_host',hashtextextended('runnit:duel:00000000-0000-4000-8000-000000000072',0) WHERE NOT first_writer
  )
  SELECT count(DISTINCT e.app) INTO waiting FROM expected e JOIN pg_stat_activity a ON a.application_name=e.app
   JOIN pg_locks l USING(pid) WHERE l.locktype='advisory' AND NOT l.granted AND l.objsubid=1
    AND l.classid::bigint=((e.key>>32)&4294967295) AND l.objid::bigint=(e.key&4294967295)
    AND pg_backend_pid()=ANY(pg_blocking_pids(a.pid));
  EXIT WHEN waiting=CASE WHEN first_writer THEN 1 ELSE 2 END;
  IF clock_timestamp()>deadline THEN RAISE EXCEPTION 'Missing real lock contention in private pairing'; END IF;
  PERFORM pg_sleep(0.05);
 END LOOP;
END
$contention$;
COMMIT;
SQL
}

arrive 271 71 72 waiting &
first=$!
wait_for_marker 271
arrive 272 72 71 matched &
second=$!
wait_for_marker 272
wait "$first"
first=''

# A starts training from another login. B simultaneously tries to host
# publicly. Both transactions started before the private pairing commits.
sql <<'SQL' &
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='30s';
SET LOCAL application_name='runnit_start_train';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000073';
DO $training$
BEGIN
 IF public.route_training_slot(auth.uid(),'claim',gen_random_uuid(),1)->>'ok' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Training overlapped the new match'; END IF;
END
$training$;
COMMIT;
SQL
training=$!
sql <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='30s';
SET LOCAL application_name='runnit_start_host';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000072';
SET LOCAL test.session='10000000-0000-4000-8000-000000000074';
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
DO $host$
BEGIN
 BEGIN
  INSERT INTO public.duels(host_user_id,max_distance_km,target_distance_m,status) VALUES(auth.uid(),1,50,'open');
  RAISE EXCEPTION 'Public hosting overlapped the new match';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$host$;
COMMIT;
SQL
wait "$second"
second=''
wait "$training"
training=''

sql <<'SQL'
BEGIN;
DO $unique$
BEGIN
 IF (SELECT count(*) FROM public.duels)<>2 OR (SELECT count(*) FROM runnit_start_race_fixture.images)<>1
 OR NOT EXISTS(SELECT FROM public.duels d JOIN runnit_start_race_fixture.images i ON i.id=d.id
   JOIN runnit_private.rival_duel_matches m ON m.duel_id=d.id
   WHERE i.status='matched' AND NOT i.has_location AND d.status='matched' AND d.location IS NULL
    AND NOT d.host_ready AND NOT d.challenger_ready AND d.start_at IS NULL AND d.target_distance_m=60
    AND d.host_user_id='00000000-0000-4000-8000-000000000071'
    AND d.challenger_user_id='00000000-0000-4000-8000-000000000072' AND m.consumed)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_arrivals)
 OR EXISTS(SELECT FROM runnit_private.route_training_slots)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_plans WHERE state='accepted')
 THEN RAISE EXCEPTION 'Non-private, missing, duplicate or overlapping pair'; END IF;
END
$unique$;
SELECT contact_version,revision,plan_id,duel_id FROM runnit_private.rival_duel_matches \gset
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET LOCAL ROLE authenticated;
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
SELECT (public.rival_duel_start(auth.uid(),'probe','00000000-0000-4000-8000-000000000072',
 :'contact_version',:'plan_id',:'revision',NULL,NULL)->>'duel_id')=:'duel_id' AS recovered \gset
\if :recovered
\else
 \echo First runner did not recover the unique shared duel.
 SELECT 1/0;
\endif
COMMIT;
SQL
cleanup
echo '[rival-duel-start] two concurrent arrivals, two competing race slots, one private match passed'
