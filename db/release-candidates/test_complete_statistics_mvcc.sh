#!/usr/bin/env bash
# Run only inside the ephemeral PostGIS CI service, after the history rollback.
set -euo pipefail
sql() { psql -X -U postgres -d runnit_schema_test -v ON_ERROR_STOP=1 "$@"; }
column_before="$(sql -Atq -c "SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.ghost_run_sessions'::regclass AND attname='max_accel_mps2' AND attnum>0 AND NOT attisdropped)")"
[[ "$column_before" == t || "$column_before" == f ]]
# Both the fixture and the actual candidate definition come from the normal
# guarded benchmark. No second implementation or production schema installation.
sql -v snapshot_mvcc_setup=1 -f /tmp/db/release-candidates/test_history_pair_batch_load.sql
writer=""
trap 'if [[ -n "$writer" ]]; then kill "$writer" 2>/dev/null || true; wait "$writer" 2>/dev/null || true; fi' EXIT
# Writer holds a transaction-scoped lock until it observes the authenticated
# reader blocked on that very lock. No sleep-duration race assumptions.
PGAPPNAME=runnit_snapshot_writer sql <<'SQL' &
BEGIN;
SET LOCAL statement_timeout='30s';
SELECT pg_advisory_xact_lock(870,151);
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000000052';
DO $wait$
DECLARE deadline timestamptz:=clock_timestamp()+interval '20 seconds';
BEGIN
 LOOP
  PERFORM pg_stat_clear_snapshot();
  IF EXISTS(SELECT 1 FROM pg_stat_activity a
    WHERE a.application_name='runnit_snapshot_reader'
     AND pg_backend_pid()=ANY(pg_blocking_pids(a.pid))) THEN
   EXIT;
  END IF;
  IF clock_timestamp()>deadline THEN RAISE EXCEPTION 'MVCC reader did not reach writer lock'; END IF;
  PERFORM pg_sleep(0.05);
 END LOOP;
END
$wait$;
COMMIT;
SQL
writer=$!
locked=false
for attempt in {1..100}; do
 if [[ "$(sql -Atq -c "SELECT EXISTS(SELECT 1 FROM pg_locks l JOIN pg_stat_activity a USING(pid) WHERE a.application_name='runnit_snapshot_writer' AND l.locktype='advisory' AND l.granted AND l.classid=870 AND l.objid=151 AND l.objsubid=2)")" == t ]]; then
  locked=true
  break
 fi
 sleep 0.05
done
[[ "$locked" == true ]]
PGAPPNAME=runnit_snapshot_reader sql <<'SQL'
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL statement_timeout='30s';
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
-- The uncommitted erasure must still be invisible here.
SELECT runnit_test_statistics_snapshot.read_snapshot(true,3000) AS prior \gset
SELECT (jsonb_array_length(:'prior'::jsonb->'duels')=150
 AND jsonb_array_length(:'prior'::jsonb->'metadata')=150
 AND jsonb_array_length(:'prior'::jsonb->'pairs')=150
 AND jsonb_array_length(:'prior'::jsonb->'ghosts')=151
 AND jsonb_array_length(:'prior'::jsonb->'archive')=1) AS prior_ok \gset
\if :prior_ok
\else
 \echo Unexpected pre-commit snapshot
 SELECT 1/0;
\endif
-- This SELECT has acquired its MVCC snapshot before reaching the barrier.
-- The materialized row must be produced before the outer candidate is called.
-- The writer commits while this statement is blocked; the stable candidate
-- must nevertheless read the original coherent view in this statement.
WITH gate AS MATERIALIZED (SELECT pg_advisory_xact_lock(870,151) AS barrier,3000 AS cap)
SELECT runnit_test_statistics_snapshot.read_snapshot(true,gate.cap) AS during
FROM gate \gset
SELECT (:'during'::jsonb=:'prior'::jsonb) AS during_ok \gset
\if :during_ok
\else
 \echo In-flight statement mixed pre/post-erasure data
 SELECT 1/0;
\endif
-- READ COMMITTED starts a fresh snapshot for the next statement.
SELECT runnit_test_statistics_snapshot.read_snapshot(true,3000) AS after \gset
SELECT (jsonb_array_length(:'after'::jsonb->'duels')=0
 AND jsonb_array_length(:'after'::jsonb->'metadata')=0
 AND jsonb_array_length(:'after'::jsonb->'pairs')=0
 AND jsonb_array_length(:'after'::jsonb->'archive')=151
 AND (:'after'::jsonb->'ghosts')=(:'prior'::jsonb->'ghosts')
 AND (:'after'::jsonb->>'ownerId')=auth.uid()::text
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(:'after'::jsonb->'archive') e(v)
                WHERE v->>'user_id' IS DISTINCT FROM auth.uid()::text)) AS after_ok \gset
\if :after_ok
\else
 \echo Post-commit snapshot is incomplete or inconsistent
 SELECT 1/0;
\endif
COMMIT;
\echo [complete-snapshot-mvcc] in-flight snapshot exactly unchanged; fresh statement 0 duels/151 archive/151 unchanged Ghosts
SQL
wait "$writer"
writer=""
# Independently verify the committed erasure, then restore the empty fixture
# expected by the next existing fresh-schema integration step.
sql -v column_before="$column_before" <<'SQL'
DO $committed$
BEGIN
 IF EXISTS(SELECT 1 FROM auth.users WHERE id='00000000-0000-4000-8000-000000000052')
 OR EXISTS(SELECT 1 FROM public.duels)
 OR EXISTS(SELECT 1 FROM public.duel_results)
 OR (SELECT count(*) FROM public.archived_personal_duel_times WHERE user_id='00000000-0000-4000-8000-000000000051')<>151
 THEN RAISE EXCEPTION 'Independent committed erasure check failed'; END IF;
END
$committed$;
BEGIN;
DROP SCHEMA runnit_test_statistics_snapshot CASCADE;
DELETE FROM auth.users WHERE id IN ('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000053');
\if :column_before
\else
 ALTER TABLE public.ghost_run_sessions DROP COLUMN max_accel_mps2;
\endif
DO $cleanup$
BEGIN
 IF EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM auth.sessions)
 OR EXISTS(SELECT 1 FROM public.users) OR EXISTS(SELECT 1 FROM public.duels)
 OR EXISTS(SELECT 1 FROM public.duel_results) OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 OR to_regnamespace('runnit_test_statistics_snapshot') IS NOT NULL
 THEN RAISE EXCEPTION 'Concurrent snapshot fixture not cleaned up'; END IF;
END
$cleanup$;
COMMIT;
SELECT (EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.ghost_run_sessions'::regclass AND attname='max_accel_mps2' AND attnum>0 AND NOT attisdropped)=:'column_before'::boolean) AS schema_restored \gset
\if :schema_restored
\else
 SELECT 1/0;
\endif
\echo [complete-snapshot-mvcc] committed fixture and original optional schema cleaned up
SQL
