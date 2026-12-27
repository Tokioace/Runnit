#!/usr/bin/env bash
# Disposable PostGIS after test_rival_crews.sql rolled back. Leave the candidate
# installed for subsequent CI checks, remove only this run's synthetic rows.
set -euo pipefail
[[ $# == 1 && $1 =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]]
db=$1
token=$(cat /proc/sys/kernel/random/uuid)
holder=''
seeded=false
sql() {
  docker exec -i "$db" psql -X -qAt -h /var/run/postgresql -U postgres -d runnit_schema_test \
    -v ON_ERROR_STOP=1 -v token="$token" "$@"
}
fixture() {
  {
    cat <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='25s';
SET LOCAL idle_in_transaction_session_timeout='30s';
SET LOCAL test.run=:'token';
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM runnit_rehearsal_fixture.crew_race
      WHERE run=current_setting('test.run')::uuid)<>3
 THEN RAISE EXCEPTION 'Wrong private crew race fixture'; END IF;
END
$guard$;
SQL
    cat
    echo 'COMMIT;'
  } | sql "$@"
}

cleanup() {
  if [[ -n "$holder" ]]; then wait "$holder" || true; holder=''; fi
  if [[ "$seeded" == true ]]; then
    fixture <<'SQL'
LOCK TABLE auth.users,auth.sessions,public.users,public.duels,public.duel_results IN ACCESS EXCLUSIVE MODE;
DO $clean$
BEGIN
 IF (SELECT count(*) FROM auth.users)<>3 OR (SELECT count(*) FROM public.duels)<>2
 OR (SELECT count(*) FROM auth.users u JOIN runnit_rehearsal_fixture.crew_race f
     ON f.actor=u.id AND u.email='crew-race-'||f.n||'@example.invalid')<>3
 OR (SELECT count(*) FROM public.duels d JOIN runnit_rehearsal_fixture.crew_race f
     ON d.id=f.duel AND d.host_user_id=f.actor AND d.status='completed'
     WHERE d.challenger_user_id=(SELECT actor FROM runnit_rehearsal_fixture.crew_race WHERE n=3))<>2
 OR EXISTS(SELECT FROM auth.sessions s WHERE NOT EXISTS(SELECT FROM runnit_rehearsal_fixture.crew_race f
      WHERE s.id=f.login AND s.user_id=f.actor))
 THEN RAISE EXCEPTION 'Unexpected account or race, cleanup refused'; END IF;
 DELETE FROM public.duels d USING runnit_rehearsal_fixture.crew_race f WHERE d.id=f.duel AND f.n IN (1,2);
 DELETE FROM auth.users u USING runnit_rehearsal_fixture.crew_race f WHERE u.id=f.actor;
 IF EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM runnit_private.rival_contacts) OR EXISTS(SELECT FROM runnit_private.rival_crews)
 OR EXISTS(SELECT FROM runnit_private.rival_crew_guests) OR EXISTS(SELECT FROM runnit_private.rival_crew_cooldowns)
 OR EXISTS(SELECT FROM public.archived_personal_duel_times)
 THEN RAISE EXCEPTION 'Crew race cleanup incomplete'; END IF;
END
$clean$;
DROP TABLE runnit_rehearsal_fixture.crew_race;
SQL
    seeded=false
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

sql <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='25s';
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM public.archived_personal_duel_times) OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 THEN RAISE EXCEPTION 'Empty disposable contact fixture required'; END IF;
END
$guard$;
\i /tmp/db/release-candidates/rival_crews.sql
CREATE TABLE runnit_rehearsal_fixture.crew_race(
 n integer PRIMARY KEY CHECK(n BETWEEN 1 AND 3),run uuid NOT NULL,actor uuid DEFAULT gen_random_uuid(),
 login uuid DEFAULT gen_random_uuid(),duel uuid DEFAULT gen_random_uuid(),prior_revision uuid
);
REVOKE ALL ON runnit_rehearsal_fixture.crew_race FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO runnit_rehearsal_fixture.crew_race(n,run) SELECT i,:'token' FROM generate_series(1,3) i;
INSERT INTO auth.users(id,email) SELECT actor,'crew-race-'||n||'@example.invalid' FROM runnit_rehearsal_fixture.crew_race;
INSERT INTO auth.sessions(id,user_id) SELECT login,actor FROM runnit_rehearsal_fixture.crew_race;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,max_distance_km,target_distance_m,status,
 created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT f.duel,f.actor,g.actor,1,50,'completed',now()-interval '2 hours',now()-interval '1 hour',
  now()-interval '119 minutes',now()-interval '118 minutes',true,true
 FROM runnit_rehearsal_fixture.crew_race f CROSS JOIN runnit_rehearsal_fixture.crew_race g
 WHERE f.n IN (1,2) AND g.n=3;
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds' FROM public.duels d
 CROSS JOIN LATERAL (VALUES(d.host_user_id,10500),(d.challenger_user_id,11000)) v(runner,ms);
WITH pairs AS MATERIALIZED (
 SELECT least(host_user_id,challenger_user_id) lo,greatest(host_user_id,challenger_user_id) hi,
   gen_random_uuid() AS version FROM public.duels
)
INSERT INTO runnit_private.rival_contacts(lo,hi,revision_lo,revision_hi,accepted,stopped_lo,stopped_hi)
 SELECT lo,hi,version,version,true,false,false FROM pairs;
INSERT INTO runnit_private.rival_crews(owner_id,title)
 SELECT f.actor,'Synthetic '||i FROM runnit_rehearsal_fixture.crew_race f
 CROSS JOIN LATERAL generate_series(1,CASE WHEN f.n=3 THEN 7 ELSE 1 END) i;
UPDATE runnit_rehearsal_fixture.crew_race f SET prior_revision=c.revision
 FROM runnit_private.rival_crews c WHERE c.owner_id=f.actor AND f.n IN (1,2);
COMMIT;
SQL
seeded=true

# Phase 1: two different owners call invite for the same seven-crew account.
# Phase 2: first prove accept works and roll it back. Then hold the same
# guest lock, wait for the real accept RPC, revoke its session and commit.
compete() {
  fixture -v phase="$1" -v lead="$2" <<'SQL'
SET LOCAL test.phase=:'phase';
SELECT :'phase'='2' AS revoke, 'runnit_crew_'||:'phase'||'_'||:'lead' AS app \gset
SET LOCAL application_name=:'app';
SELECT o.actor AS owner_id,o.login AS owner_login,g.actor AS guest,g.login AS guest_login,
 c.id AS crew,c.revision AS rev,p.revision_lo AS version
 FROM runnit_rehearsal_fixture.crew_race o CROSS JOIN runnit_rehearsal_fixture.crew_race g
 JOIN runnit_private.rival_contacts p ON p.lo=least(o.actor,g.actor) AND p.hi=greatest(o.actor,g.actor)
 JOIN runnit_private.rival_crews c ON c.owner_id=o.actor
 WHERE g.n=3 AND o.n=CASE WHEN :'lead'::boolean OR :'revoke'::boolean THEN 1 ELSE 2 END \gset
SET LOCAL test.guest=:'guest';
\if :lead
 SAVEPOINT valid;
\else
 DO $marker$
 BEGIN
  LOOP
   PERFORM pg_stat_clear_snapshot();
   EXIT WHEN EXISTS(SELECT FROM pg_locks l JOIN pg_stat_activity a USING(pid)
     WHERE a.application_name='runnit_crew_'||current_setting('test.phase')||'_true'
       AND l.locktype='advisory' AND l.granted AND l.classid=872
       AND l.objid=current_setting('test.phase')::oid AND l.objsubid=2);
   PERFORM pg_sleep(0.05);
  END LOOP;
 END
 $marker$;
\endif
SET LOCAL ROLE authenticated;
\if :revoke
 SET LOCAL test.actor=:'guest';
 SET LOCAL test.session=:'guest_login';
 SELECT public.rival_crews(auth.uid(),'accept',:'crew',:'rev',NULL,NULL,NULL) AS ack \gset
\else
 SET LOCAL test.actor=:'owner_id';
 SET LOCAL test.session=:'owner_login';
 SELECT public.rival_crews(auth.uid(),'invite',:'crew',:'rev',NULL,:'guest',:'version') AS ack \gset
\endif
RESET ROLE;
SET LOCAL test.ack=:'ack';
\if :lead
 DO $won$
 BEGIN
  IF current_setting('test.ack')::jsonb->>'ok' IS DISTINCT FROM 'true'
  OR NOT EXISTS(SELECT FROM runnit_private.rival_crew_guests WHERE user_id=current_setting('test.guest')::uuid
     AND joined=(current_setting('test.phase')='2'))
  THEN RAISE EXCEPTION 'Expected valid invitation or control acceptance'; END IF;
 END
 $won$;
 \if :revoke
  ROLLBACK TO valid;
  SELECT pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||:'guest',0));
 \endif
 SELECT pg_advisory_xact_lock(872,:'phase'::integer);
 DO $blocked$
 DECLARE key_id bigint:=hashtextextended('runnit:contacts:'||current_setting('test.guest'),0);
 BEGIN
  LOOP
   PERFORM pg_stat_clear_snapshot();
   EXIT WHEN EXISTS(SELECT FROM pg_locks l JOIN pg_stat_activity a USING(pid)
    WHERE a.application_name='runnit_crew_'||current_setting('test.phase')||'_false'
     AND l.locktype='advisory' AND NOT l.granted AND l.objsubid=1
     AND l.classid::bigint=((key_id>>32)&4294967295) AND l.objid::bigint=(key_id&4294967295)
     AND pg_backend_pid()=ANY(pg_blocking_pids(a.pid)));
   PERFORM pg_sleep(0.05);
  END LOOP;
 END
 $blocked$;
 \if :revoke
  DELETE FROM auth.sessions WHERE id=:'guest_login' AND user_id=:'guest';
 \endif
\else
 DO $lost$
 BEGIN
  IF current_setting('test.ack')::jsonb IS DISTINCT FROM '{"ok":false}'::jsonb
  THEN RAISE EXCEPTION 'Contending invite or revoked acceptance admitted'; END IF;
 END
 $lost$;
\endif
SQL
}

for phase in 1 2; do
  compete "$phase" true &
  holder=$!
  compete "$phase" false
  wait "$holder"
  holder=''
  fixture -v phase="$phase" <<'SQL'
SET LOCAL test.phase=:'phase';
DO $result$
DECLARE recipient uuid:=(SELECT actor FROM runnit_rehearsal_fixture.crew_race WHERE n=3);
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_crew_roster WHERE user_id=recipient)<>8
 OR (SELECT count(*) FROM runnit_private.rival_crew_guests)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.rival_crew_guests g JOIN runnit_private.rival_crews c ON c.id=g.crew_id
    JOIN runnit_rehearsal_fixture.crew_race f ON f.actor=c.owner_id
    WHERE f.n=1 AND NOT g.joined AND g.user_id=recipient
      AND (c.revision=f.prior_revision)=(current_setting('test.phase')='2'))
 OR EXISTS(SELECT FROM runnit_rehearsal_fixture.crew_race f JOIN runnit_private.rival_crews c
    ON c.owner_id=f.actor WHERE f.n=2 AND c.revision<>f.prior_revision)
 OR (EXISTS(SELECT FROM auth.sessions WHERE user_id=recipient))<>(current_setting('test.phase')='1')
 THEN RAISE EXCEPTION 'Unexpected capacity, roster, revision or login state'; END IF;
END
$result$;
UPDATE runnit_rehearsal_fixture.crew_race f SET prior_revision=c.revision
 FROM runnit_private.rival_crews c WHERE f.n=1 AND c.owner_id=f.actor;
SQL
done
cleanup
echo '[rival-crews] one last slot, one invitation, blocked acceptance revoked without a roster change'
