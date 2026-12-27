#!/usr/bin/env bash
# Disposable CI only, between test_fresh_schema.sql and test_fresh_schema_finish.sql.
set -euo pipefail
db="${1:?disposable PostGIS container required}"
here="$(cd "$(dirname "$0")" && pwd)"
query="$here/sprint_transition_preflight.sql"
{
cat <<'SQL'
BEGIN READ ONLY;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT 1 FROM public.duels) OR EXISTS(SELECT 1 FROM auth.users)
 OR EXISTS(SELECT 1 FROM public.users) OR EXISTS(SELECT 1 FROM auth.sessions)
 THEN RAISE EXCEPTION 'Fresh isolated sprint fixture required'; END IF;
END
$guard$;
SQL
cat "$query"
cat <<'SQL'
ROLLBACK;
BEGIN ISOLATION LEVEL READ COMMITTED;
CREATE TEMP VIEW transition_report AS
SQL
cat "$query"
cat <<'SQL'
DO $baseline$
DECLARE report record;
BEGIN
 SELECT * INTO STRICT report FROM transition_report;
 IF (SELECT count(*) FROM jsonb_each(to_jsonb(report)))<>16
 OR EXISTS(SELECT 1 FROM jsonb_each(to_jsonb(report))
   WHERE jsonb_typeof(value)<>'boolean' OR value<>to_jsonb(key NOT IN ('private_courses','training_slot_guards')))
 THEN RAISE EXCEPTION 'Unexpected baseline: %',to_jsonb(report); END IF;
END
$baseline$;
\i /tmp/db/release-candidates/private_courses.sql
\i /tmp/db/release-candidates/route_training_slots.sql
DO $installed$
BEGIN
 IF EXISTS(SELECT 1 FROM transition_report r, jsonb_each(to_jsonb(r)) WHERE value<>'true'::jsonb)
 THEN RAISE EXCEPTION 'Missing installed checks: %',(SELECT to_jsonb(r) FROM transition_report r); END IF;
END
$installed$;
CREATE FUNCTION pg_temp.check_slot_report(acl boolean, guards boolean)
RETURNS void LANGUAGE plpgsql AS $check$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM transition_report
  WHERE duel_client_acl=acl AND training_slot_guards=guards AND duel_slot_guards=guards)
 THEN RAISE EXCEPTION 'Duel ACL or slot protection mismatch'; END IF;
END
$check$;
SAVEPOINT drift;
ALTER TABLE public.ghost_run_sessions ALTER COLUMN created_at SET DEFAULT '2000-01-01 00:00:00+00';
SELECT pg_temp.check_slot_report(true,false);
ROLLBACK TO drift;
GRANT INSERT(created_at) ON public.ghost_run_sessions TO authenticated;
SELECT pg_temp.check_slot_report(true,false);
ROLLBACK TO drift;
GRANT INSERT(steps_count) ON public.ghost_run_sessions TO PUBLIC;
SELECT pg_temp.check_slot_report(true,false);
ROLLBACK TO drift;
REVOKE INSERT(steps_count) ON public.ghost_run_sessions FROM authenticated;
SELECT pg_temp.check_slot_report(true,false);
ROLLBACK TO drift;
SELECT pg_temp.check_slot_report(true,true);
-- An obsolete eligibility filter changes wins and Elo even when every
-- distance parameter on every public reader still rejects 75 m.
DO $retired$
DECLARE ddl text := pg_get_functiondef('runnit_private.beta_eligible_pairs()'::regprocedure);
BEGIN
 IF cardinality(string_to_array(ddl,'d.target_distance_m IN (50,60,100)'))<>2
 THEN RAISE EXCEPTION 'Missing active ranking filter'; END IF;
 EXECUTE replace(ddl,'d.target_distance_m IN (50,60,100)','d.target_distance_m IN (50,60,75,100)');
 IF (SELECT distance_result_and_ranking_rpcs FROM transition_report) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Retired distance accepted in aggregate rankings'; END IF;
END
$retired$;
ROLLBACK TO drift;
-- The fresh catalog must include the reader and its private implementation.
REVOKE EXECUTE ON FUNCTION public.list_beta_runnit_regional_elo(integer,text,text,text) FROM anon;
DO $elo$
BEGIN
 IF (SELECT distance_result_and_ranking_rpcs FROM transition_report) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Incomplete regional Elo access passed'; END IF;
END
$elo$;
ROLLBACK TO drift;
GRANT EXECUTE ON FUNCTION runnit_private.replay_beta_elo() TO authenticated;
DO $elo$
BEGIN
 IF (SELECT distance_result_and_ranking_rpcs FROM transition_report) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Exposed private Elo calculation passed'; END IF;
END
$elo$;
ROLLBACK TO drift;
GRANT INSERT(start_at) ON public.duels TO authenticated;
SELECT pg_temp.check_slot_report(false,false);
ROLLBACK TO drift;
GRANT UPDATE(host_ready) ON public.duels TO PUBLIC;
SELECT pg_temp.check_slot_report(false,false);
ROLLBACK TO drift;
REVOKE UPDATE(status) ON public.duels FROM authenticated;
SELECT pg_temp.check_slot_report(false,false);
ROLLBACK TO drift;
GRANT SELECT(location) ON public.duels TO anon;
SELECT pg_temp.check_slot_report(false,false);
ROLLBACK TO drift;
ALTER TABLE runnit_private.route_training_slots DROP CONSTRAINT route_training_slots_pkey;
ALTER TABLE runnit_private.route_training_slots ADD UNIQUE(user_id,generation);
CREATE UNIQUE INDEX partial_training_key ON runnit_private.route_training_slots(user_id) WHERE binding IS NOT NULL;
SELECT pg_temp.check_slot_report(true,false);
ALTER TABLE runnit_private.route_training_slots ADD UNIQUE(user_id);
SELECT pg_temp.check_slot_report(true,true);
ROLLBACK TO drift;
ALTER PUBLICATION supabase_realtime ADD TABLE runnit_private.route_training_slots;
SELECT pg_temp.check_slot_report(true,false);
ROLLBACK TO drift;
GRANT UPDATE(name) ON public.private_courses TO authenticated;
REVOKE EXECUTE ON FUNCTION public.route_training_slot(uuid,text,uuid,integer) FROM authenticated;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
ALTER TABLE public.ghost_run_sessions DROP CONSTRAINT ghost_run_sessions_target_distance_m_check,
 ADD CONSTRAINT ghost_run_sessions_target_distance_m_check CHECK(target_distance_m IN (50,75,100));
ALTER POLICY runnit_compatible_read ON public.duels USING (true);
ALTER POLICY runnit_active_distance ON public.ghost_run_sessions WITH CHECK (true);
REVOKE EXECUTE ON FUNCTION public.list_beta_duel_leaderboard(integer,integer) FROM authenticated;
DO $drift$
BEGIN
 IF (SELECT private_courses OR training_slot_guards OR duel_lifecycle OR duel_slot_guards
    OR ghost_history_domain OR build_951_read_guards OR active_distance_policies
    OR distance_result_and_ranking_rpcs OR NOT live_session_rls FROM transition_report)
 THEN RAISE EXCEPTION 'Catalog drift passed'; END IF;
END
$drift$;
ROLLBACK TO drift;
ALTER POLICY runnit_live_session ON public.users WITH CHECK (true);
DO $session$
BEGIN
 IF (SELECT live_session_rls OR private_courses OR training_slot_guards OR duel_slot_guards FROM transition_report)
 THEN RAISE EXCEPTION 'Weak live-session RLS passed'; END IF;
END
$session$;
ROLLBACK TO drift;
CREATE OR REPLACE FUNCTION runnit_session_private.can_enter_duel()
 RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog'
 AS $stub$ BEGIN RETURN true; END $stub$;
DO $helper$
BEGIN
 IF (SELECT duel_slot_guards OR training_slot_guards FROM transition_report)
 THEN RAISE EXCEPTION 'Unexpected slot implementation passed'; END IF;
END
$helper$;
ROLLBACK TO drift;
INSERT INTO auth.users(id,email,raw_user_meta_data)
 VALUES ('00000000-0000-4000-8000-000000000091','transition-a@example.invalid','{"display_name":"TransitionA"}'),
        ('00000000-0000-4000-8000-000000000092','transition-b@example.invalid','{"display_name":"TransitionB"}');
DO $races$
DECLARE item integer; r record; host uuid:='00000000-0000-4000-8000-000000000091';
BEGIN
 FOREACH item IN ARRAY ARRAY[50,100,75,60,101,NULL] LOOP
  INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
    VALUES(host,ST_GeogFromText('SRID=4326;POINT(0 0)'),1,item,'open');
  SELECT * INTO STRICT r FROM transition_report;
  IF item IS NULL OR item=101 THEN
   IF r.trusted_active_snapshot OR r.no_open_75 OR r.no_matched_75 OR r.no_open_60 OR r.no_matched_60
   THEN RAISE EXCEPTION 'Unknown active distance passed'; END IF;
  ELSE
   IF NOT r.trusted_active_snapshot OR r.no_open_75<>(item<>75) OR r.no_open_60<>(item<>60)
    OR NOT r.no_matched_75 OR NOT r.no_matched_60
   THEN RAISE EXCEPTION 'Open race classification failed'; END IF;
   UPDATE public.duels SET status='matched',challenger_user_id='00000000-0000-4000-8000-000000000092';
   SELECT * INTO STRICT r FROM transition_report;
   IF NOT r.trusted_active_snapshot OR NOT r.no_open_75 OR NOT r.no_open_60
    OR r.no_matched_75<>(item<>75) OR r.no_matched_60<>(item<>60)
   THEN RAISE EXCEPTION 'Matched race classification failed'; END IF;
  END IF;
  DELETE FROM public.duels WHERE host_user_id=host;
 END LOOP;
END
$races$;
ROLLBACK;
SQL
} | docker exec -i "$db" psql -X -q -U postgres -d runnit_schema_test -v ON_ERROR_STOP=1

# A successful ROLLBACK does not test the backup media. Exercise a separate
# committed copy before the next test uses the unchanged schema database.
[[ $(docker inspect --format '{{.HostConfig.NetworkMode}}' "$db") == none ]]
docker exec "$db" bash /tmp/db/release-candidates/test_sprint_restore.sh
# Exercise the private verifier's Docker transport on the disposable source
# only. Keep the operator entry point, libpq services and real copies out of CI.
(
  set +x
  cd "$here"
  source ../../scripts/sprint-restore-docker.sh
  [[ $db =~ ^[a-f0-9]{64}$ ]]
  streamed=$(local_inventory "$db" runnit_951_source)
  baseline=$(local_docker exec "$db" psql -X -qAtw -U postgres -d runnit_951_source \
    -v ON_ERROR_STOP=1 -f /tmp/db/release-candidates/sprint_restore_951.sql)
  [[ $streamed == "$baseline" && ${streamed%%$'\n'*} =~ ^t(\|t){17}$ &&
     ${streamed#*$'\n'} =~ ^[a-f0-9]{64}\|[a-f0-9]{64}$ ]]
  echo '[sprint-docker] isolated stdin and in-container 951 inventories match'
  # Use a third disposable database, never the source or a real login.
  # Rehearse the same session protocol, including both rollback paths.
  source ../../scripts/sprint-copy-catalog.sh
  cid=$db
  local_docker exec "$cid" createdb -U postgres -T runnit_951_source runnit_catalog_fixture
  copy_catalog_session() {
    docker --host unix:///var/run/docker.sock exec -i "$cid" psql -X -qAtw -U postgres -d runnit_catalog_fixture -v ON_ERROR_STOP=1 -f -
  }
  copy_catalog_session <<'FIXTURE'
SET client_min_messages=error;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS created_at timestamptz,
  ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS raw_user_meta_data jsonb,
  ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz;
-- The scheduled cleanup is installed separately from the fresh schema.
-- This fixture needs its signature and ACL, never the scheduled task.
DO $fixture$
BEGIN
  IF to_regprocedure('public.runnit_close_stale_duels()') IS NULL THEN
    CREATE FUNCTION public.runnit_close_stale_duels() RETURNS integer
      LANGUAGE sql AS 'SELECT 0';
  END IF;
END
$fixture$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
GRANT ALL ON public.users TO anon;
-- Model both narrow 951 permissions and overlapping table-level bootstrap
-- permissions. A successful post-repair digest alone is not the oracle.
GRANT SELECT (id,username,leaderboard_opt_in), UPDATE (leaderboard_opt_in) ON public.users TO authenticated;
GRANT INSERT (host_user_id,location,max_distance_km,status,target_distance_m), UPDATE (status) ON public.duels TO authenticated;
GRANT SELECT (requested_at,user_id), INSERT (user_id) ON public.account_deletion_requests TO authenticated;
GRANT SELECT ON public.users TO authenticated;
GRANT INSERT, UPDATE ON public.duels TO authenticated;
GRANT SELECT, INSERT ON public.account_deletion_requests TO authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_auth_user() TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
FIXTURE
  echo '[sprint-catalog] disposable template and local grants prepared'
  column_snapshot() {
    copy_catalog_session <<'COLUMNS'
SELECT c.relname,a.attname,g.privilege_type,g.is_grantable
 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid
 CROSS JOIN LATERAL pg_catalog.aclexplode(a.attacl) g
 WHERE c.relnamespace='public'::regnamespace AND c.relname IN ('users','duels','account_deletion_requests')
   AND a.attnum>0 AND NOT a.attisdropped AND g.grantee='authenticated'::regrole
 ORDER BY 1,2,3,4;
COLUMNS
  }
  columns_before=$(column_snapshot)
  [[ -n $columns_before ]]
  # Reproduce the old regression in a separate transaction.
  [[ $(copy_catalog_session <<'CONTROL'
BEGIN;
REVOKE SELECT ON public.users FROM authenticated;
SELECT NOT has_column_privilege('authenticated','public.users','username','SELECT');
ROLLBACK;
CONTROL
  ) == t ]]
  [[ $(column_snapshot) == "$columns_before" ]]
  old=$(copy_catalog_session < sprint_restore_inventory.sql)
  # Exercise the trigger as the synthetic Auth owner, never as the operator.
  # The same signup must fail to produce profiles on the broken control.
  signup_probe() {
    local state
    state=$(copy_catalog_session <<'SIGNUP'
BEGIN;
DO $guard$
BEGIN
 IF current_database()<>'runnit_catalog_fixture'
   OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
   OR NOT EXISTS(SELECT FROM public.users)
 THEN RAISE EXCEPTION 'Disposable seeded copy required'; END IF;
END
$guard$;
SET LOCAL ROLE supabase_auth_admin;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000531','recovered-1@example.invalid',
  '{"display_name":"  Sprint Neustart  ","leaderboard_opt_in":true}'),
 ('00000000-0000-4000-8000-000000000532','recovered-2@example.invalid',
  '{"display_name":"   "}');
RESET ROLE;
SELECT CASE WHEN count(*)=0 THEN 'absent'
  WHEN count(*)=2 AND bool_and(leaderboard_opt_in IS FALSE AND joined_at IS NOT NULL)
   AND count(*) FILTER (WHERE id='00000000-0000-4000-8000-000000000531' AND username='Sprint Neustart')=1
   AND count(*) FILTER (WHERE id='00000000-0000-4000-8000-000000000532' AND username='Runnit-Läufer')=1
   AND NOT has_function_privilege('anon','public.handle_new_auth_user()','EXECUTE')
   AND NOT has_function_privilege('authenticated','public.handle_new_auth_user()','EXECUTE')
   THEN 'private' ELSE 'unexpected' END
FROM public.users WHERE id IN ('00000000-0000-4000-8000-000000000531','00000000-0000-4000-8000-000000000532');
ROLLBACK;
SIGNUP
    )
    [[ $state == "$1" ]] || { echo '[sprint-catalog] unexpected signup state' >&2; exit 1; }
  }
  signup_probe absent
  [[ $(copy_catalog_session < sprint_restore_inventory.sql) == "$old" ]]
  projected=$({
    echo 'BEGIN; SET LOCAL client_min_messages=error;'
    copy_catalog_sql
    copy_catalog_inventory
    echo 'ROLLBACK;'
  } | copy_catalog_session)
  [[ $projected =~ ^[0-9a-f]{64}\|[0-9a-f]{64}$ && $old != "$projected" ]]
  source_before=stable
  inventory() { echo "$mock_source"; }
  mock_source=stable
  if align_copy "$old" "${old#*|}"; then exit 1; fi
  [[ $(copy_catalog_session < sprint_restore_inventory.sql) == "$old" ]]
  mock_source=changed
  if align_copy "$old" "${projected#*|}"; then exit 1; fi
  [[ $(copy_catalog_session < sprint_restore_inventory.sql) == "$old" ]]
  mock_source=stable
  align_copy "$old" "${projected#*|}"
  [[ $(copy_catalog_session < sprint_restore_inventory.sql) == "$projected" ]]
  [[ $(copy_catalog_session <<'VERIFY'
SELECT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass
  AND tgname='on_auth_user_created' AND tgenabled='O')
  AND to_regclass('auth.idx_users_name') IS NOT NULL
  AND NOT has_table_privilege('anon','public.users','SELECT');
VERIFY
  ) == t ]]
  echo '[sprint-catalog] wrong target and source change rolled back, verified copy committed'
  [[ $(column_snapshot) == "$columns_before" ]]
  [[ $(copy_catalog_session <<'NARROW'
SELECT NOT has_table_privilege('authenticated','public.users','SELECT')
   AND has_column_privilege('authenticated','public.users','username','SELECT')
   AND NOT has_table_privilege('authenticated','public.duels','UPDATE')
   AND has_column_privilege('authenticated','public.duels','status','UPDATE')
   AND NOT has_column_privilege('authenticated','public.duels','start_at','UPDATE')
   AND NOT has_table_privilege('authenticated','public.account_deletion_requests','INSERT')
   AND has_column_privilege('authenticated','public.account_deletion_requests','user_id','INSERT');
NARROW
  ) == t ]]
  echo '[sprint-catalog] reproduced column loss and preserved scoped profile, duel and erasure grants'
  signup_probe private
  [[ $(copy_catalog_session < sprint_restore_inventory.sql) == "$projected" ]]
  echo '[sprint-catalog] Auth owner: no profiles before repair, two private profiles after repair, signup rollback verified'
)
# Only these two generated scripts may inherit a restrictive runner umask.
docker exec "$db" chmod 0644 /tmp/db/release-candidates/upgrade_sprint_slots.sql \
  /tmp/db/release-candidates/test_clock_in_transaction.sql
docker exec --user postgres "$db" bash /tmp/db/release-candidates/test_sprint_cluster_restore.sh
# Run the HTTP check on the host against a clone of the primary synthetic restore.
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  bash "$here/../../scripts/test-sprint-http.sh" "$db"
fi
