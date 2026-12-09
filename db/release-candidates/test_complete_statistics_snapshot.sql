-- Disposable experiment, not an installed release candidate or client RPC.
-- Reuse the initial 150-pair fixture; rollback all changes before later benchmarks.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM public.duels)<>150
 OR (SELECT count(*) FROM public.duel_results)<>300
 OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 THEN RAISE EXCEPTION 'Expected disposable snapshot fixture'; END IF;
END
$guard$;
SAVEPOINT complete_statistics_snapshot;
\ir ghost_acceleration_storage.sql
INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,
 elapsed_ms,observed_distance_m,steps_count,gps_accepted,gps_rejected,
 motion_samples,motion_gaps,max_speed_mps,motion_permission,interrupted,created_at,max_accel_mps2)
 SELECT md5('snapshot-ghost-'||n)::uuid,
 CASE WHEN n<=151 THEN '00000000-0000-4000-8000-000000000051'::uuid
 ELSE '00000000-0000-4000-8000-000000000053'::uuid END,
 50,CASE WHEN n=151 THEN 'stopped' ELSE 'finished' END,
 CASE WHEN n=151 THEN NULL::integer ELSE 6000 END,
 CASE WHEN n=151 THEN 25 ELSE 50 END,25,15,0,300,0,9,'granted',
 false,now()-(n/13)*interval '1 minute',4
 FROM generate_series(1,152) g(n);
INSERT INTO public.archived_personal_duel_times(id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m)
 VALUES (md5('snapshot-archive-own')::uuid,'00000000-0000-4000-8000-000000000051',now()-interval '2 days',50,6000,25,50),
 (md5('snapshot-archive-foreign')::uuid,'00000000-0000-4000-8000-000000000053',now()-interval '2 days',50,7000,30,50);
-- Deliberately non-exposed schema, exists only during this savepoint.
CREATE SCHEMA runnit_test_statistics_snapshot;
REVOKE ALL ON SCHEMA runnit_test_statistics_snapshot FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA runnit_test_statistics_snapshot TO authenticated;
CREATE FUNCTION runnit_test_statistics_snapshot.read_snapshot(include_archive boolean, row_cap integer, byte_cap integer DEFAULT 8388608, compact boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $snapshot$
DECLARE
 actor uuid:=auth.uid();
 own_rows jsonb;
 ghost_rows jsonb;
 archive_rows jsonb:='[]'::jsonb;
 metadata_rows jsonb;
 pair_rows jsonb;
 result_json jsonb;
BEGIN
 IF NOT runnit_session_private.has_live_session() THEN
  RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
 END IF;
 IF include_archive IS NULL OR row_cap IS NULL OR row_cap<1 OR row_cap>3000
 OR byte_cap IS NULL OR byte_cap<1 OR byte_cap>8388608 OR compact IS NULL THEN
  RAISE EXCEPTION 'Invalid snapshot cap' USING ERRCODE='22023';
 END IF;
 -- Stable function uses the calling statement snapshot for all these reads.
 -- Keep exact existing client projection, no copied metric or outcome rules.
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.duel_id DESC),'[]'::jsonb)
 INTO own_rows FROM (
  SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,
   CASE WHEN NOT compact THEN metrics_json
    WHEN jsonb_typeof(metrics_json)='object' THEN (
     SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}'::jsonb) FROM jsonb_each(metrics_json) e
     WHERE e.key IN ('motionEvidence','motionSamples','motionCoverage','motionGapCount')
    ) ELSE NULL::jsonb END AS metrics_json,step_length_m_avg
  FROM public.duel_results WHERE user_id=actor
  ORDER BY created_at DESC,duel_id DESC LIMIT row_cap+1
 ) r;
 -- Mirror the existing client's optional Ghost acceleration projection:
 -- absent column => absent JSON key; installed column => preserve null/value.
 -- Only a fixed, catalog-selected suffix is dynamic; owner/cap are parameters.
 EXECUTE format($ghost$
  SELECT coalesce(jsonb_agg(to_jsonb(g) ORDER BY g.created_at DESC,g.id DESC),'[]'::jsonb)
  FROM (
   SELECT id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted%s
   FROM public.ghost_run_sessions WHERE user_id=$1
   ORDER BY created_at DESC,id DESC LIMIT $2
  ) g
 $ghost$,CASE WHEN EXISTS(
  SELECT 1 FROM pg_catalog.pg_attribute
  WHERE attrelid='public.ghost_run_sessions'::regclass
   AND attname='max_accel_mps2' AND attnum>0 AND NOT attisdropped
 ) THEN ',max_accel_mps2' ELSE '' END)
 INTO ghost_rows USING actor,row_cap+1;
 IF include_archive AND compact THEN
  -- Complete-mode UI sorts by Date.parse (millisecond precision), then
  -- ascending canonical UUID. A raw microsecond/descending-ID LIMIT would
  -- discard the wrong entries at tied millisecond boundaries.
  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY date_trunc('milliseconds',a.occurred_at) DESC,a.id),'[]'::jsonb)
  INTO archive_rows FROM (
   SELECT id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m
   FROM public.archived_personal_duel_times WHERE user_id=actor
   ORDER BY date_trunc('milliseconds',occurred_at) DESC,id LIMIT 150
  ) a;
 ELSIF include_archive THEN
  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.occurred_at DESC,a.id DESC),'[]'::jsonb)
  INTO archive_rows FROM (
   SELECT id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m
   FROM public.archived_personal_duel_times WHERE user_id=actor
   ORDER BY occurred_at DESC,id DESC LIMIT row_cap+1
  ) a;
 END IF;
 IF jsonb_array_length(own_rows)>row_cap OR jsonb_array_length(ghost_rows)>row_cap
 OR jsonb_array_length(archive_rows)>row_cap THEN
  RAISE EXCEPTION 'Snapshot row budget exceeded' USING ERRCODE='54000';
 END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.id),'[]'::jsonb) INTO metadata_rows
 FROM (
  SELECT d.id,d.status,d.target_distance_m,d.host_user_id,d.challenger_user_id,d.created_at
  FROM public.duels d JOIN jsonb_to_recordset(own_rows) AS r(duel_id uuid) ON r.duel_id=d.id
  WHERE actor IN (d.host_user_id,d.challenger_user_id)
 ) d;
 IF jsonb_array_length(metadata_rows)<>jsonb_array_length(own_rows) THEN
  RAISE EXCEPTION 'Incomplete snapshot metadata' USING ERRCODE='23514';
 END IF;
 -- Reuse the existing authorized 150-ID batch transport inside the same
 -- statement snapshot; no second participant/pair policy or formulas.
 WITH numbered AS (
  SELECT id,row_number() OVER (ORDER BY id) AS n
  FROM jsonb_to_recordset(metadata_rows) AS d(id uuid,status text)
  WHERE status='completed'
 ), chunks AS (
  SELECT array_agg(id ORDER BY id) AS ids FROM numbered GROUP BY (n-1)/150
 )
 SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.duel_id),'[]'::jsonb) INTO pair_rows
 FROM chunks CROSS JOIN LATERAL public.get_duel_history_pairs(chunks.ids) b;
 result_json:=jsonb_build_object('ownerId',actor,'duels',own_rows,'ghosts',ghost_rows,
  'archive',archive_rows,'metadata',metadata_rows,'pairs',pair_rows);
 -- Limit serialized JSON text bytes, not compressed wire bytes or peak
 -- memory: the row cap bounds cardinality; this check happens after assembly.
 IF octet_length(result_json::text)>byte_cap THEN
  RAISE EXCEPTION 'Snapshot response byte budget exceeded' USING ERRCODE='54000';
 END IF;
 RETURN result_json;
END
$snapshot$;
REVOKE ALL ON FUNCTION runnit_test_statistics_snapshot.read_snapshot(boolean,integer,integer,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION runnit_test_statistics_snapshot.read_snapshot(boolean,integer,integer,boolean) TO authenticated;
-- The concurrent test commits only the setup; normal tests retain savepoint rollback.
\if :{?snapshot_mvcc_setup}
\else
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $before$
DECLARE
 snap jsonb;
 expected jsonb;
 started timestamptz;
 elapsed double precision;
BEGIN
 started:=clock_timestamp();
 snap:=runnit_test_statistics_snapshot.read_snapshot(true,3000);
 elapsed:=1000*extract(epoch FROM clock_timestamp()-started);
 SELECT jsonb_agg(to_jsonb(b) ORDER BY b.duel_id) INTO expected
 FROM public.get_duel_history_pairs(current_setting('test.history_ids')::uuid[]) b;
 IF snap->'pairs' IS DISTINCT FROM expected
 OR jsonb_array_length(snap->'duels')<>150 OR jsonb_array_length(snap->'metadata')<>150
 OR jsonb_array_length(snap->'ghosts')<>151 OR jsonb_array_length(snap->'archive')<>1
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(snap->'duels'||snap->'ghosts'||snap->'archive') e(v)
  WHERE e.v->>'user_id' IS DISTINCT FROM auth.uid()::text)
 OR jsonb_array_length(runnit_test_statistics_snapshot.read_snapshot(false,3000)->'archive')<>0
 THEN RAISE EXCEPTION 'Snapshot projection mismatch'; END IF;
 PERFORM set_config('test.snapshot_before',snap::text,true);
 RAISE NOTICE '[complete-snapshot-experiment] %',jsonb_build_object('duels',150,'ghosts',151,
  'archive',1,'pairs',150,'json_text_bytes',octet_length(snap::text),'sql_ms',elapsed);
 BEGIN
  PERFORM runnit_test_statistics_snapshot.read_snapshot(true,150);
  RAISE EXCEPTION 'Over-cap snapshot returned partial data';
 EXCEPTION WHEN program_limit_exceeded THEN NULL;
 END;
END
$before$;
\if :{?snapshot_decoder_export}
\pset format unaligned
\pset tuples_only on
SELECT current_setting('test.snapshot_before')::jsonb \g /tmp/runnit-snapshot-decoder/installed.json
\pset tuples_only off
\pset format aligned
\endif
\if :{?snapshot_decoder_export}
\pset format unaligned
\pset tuples_only on
SELECT runnit_test_statistics_snapshot.read_snapshot(false,3000) \g /tmp/runnit-snapshot-decoder/opt-out.json
\pset tuples_only off
\pset format aligned
\endif
RESET ROLE;
-- Exercise the exact same function on an actual absent optional column.
-- The surrounding fixture remains isolated and its installed schema restored.
SAVEPOINT snapshot_legacy_ghost;
ALTER TABLE public.ghost_run_sessions DROP COLUMN max_accel_mps2;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $legacy_ghost$
DECLARE
 prior jsonb:=current_setting('test.snapshot_before')::jsonb;
 snap jsonb:=runnit_test_statistics_snapshot.read_snapshot(true,3000);
 expected jsonb;
BEGIN
 SELECT jsonb_agg(v-'max_accel_mps2' ORDER BY n) INTO expected
 FROM jsonb_array_elements(prior->'ghosts') WITH ORDINALITY e(v,n);
 IF jsonb_array_length(snap->'ghosts')<>151
 OR snap->'ghosts' IS DISTINCT FROM expected
 OR (snap-'ghosts') IS DISTINCT FROM (prior-'ghosts')
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(snap->'ghosts') e(v) WHERE v ? 'max_accel_mps2')
 THEN RAISE EXCEPTION 'Legacy Ghost snapshot projection changed'; END IF;
 IF runnit_test_statistics_snapshot.read_snapshot(true,3000,8388608,true)->'ghosts'
 IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Compact legacy Ghost projection changed'; END IF;
 RAISE NOTICE '[complete-snapshot-ghost-schema] absent acceleration key, 151 exact legacy rows';
END
$legacy_ghost$;
\if :{?snapshot_decoder_export}
\pset format unaligned
\pset tuples_only on
SELECT runnit_test_statistics_snapshot.read_snapshot(true,3000) \g /tmp/runnit-snapshot-decoder/legacy.json
\pset tuples_only off
\pset format aligned
\endif
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
DO $legacy_denied$
BEGIN
 PERFORM runnit_test_statistics_snapshot.read_snapshot(true,3000);
 RAISE EXCEPTION 'Legacy snapshot accepted mismatched session';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END
$legacy_denied$;
RESET ROLE;
ROLLBACK TO SAVEPOINT snapshot_legacy_ghost;
RELEASE SAVEPOINT snapshot_legacy_ghost;
-- Check both measured and explicit NULL values on installed schema.
SAVEPOINT snapshot_nullable_ghost;
UPDATE public.ghost_run_sessions SET max_accel_mps2=NULL
 WHERE id=md5('snapshot-ghost-151')::uuid;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $installed_ghost$
DECLARE
 snap jsonb:=runnit_test_statistics_snapshot.read_snapshot(true,3000);
 expected jsonb;
BEGIN
 SELECT jsonb_agg(to_jsonb(g) ORDER BY g.created_at DESC,g.id DESC) INTO expected
 FROM (SELECT id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted,max_accel_mps2
 FROM public.ghost_run_sessions WHERE user_id=auth.uid()) g;
 IF snap->'ghosts' IS DISTINCT FROM expected
 OR (SELECT count(*) FROM jsonb_array_elements(snap->'ghosts') e(v) WHERE v->'max_accel_mps2'='null'::jsonb)<>1
 OR (SELECT count(*) FROM jsonb_array_elements(snap->'ghosts') e(v) WHERE v->'max_accel_mps2'='4'::jsonb)<>150
 THEN RAISE EXCEPTION 'Installed Ghost acceleration projection changed'; END IF;
 RAISE NOTICE '[complete-snapshot-ghost-schema] installed acceleration preserves 150 values and one null';
END
$installed_ghost$;
RESET ROLE;
ROLLBACK TO SAVEPOINT snapshot_nullable_ghost;
RELEASE SAVEPOINT snapshot_nullable_ghost;
\ir test_complete_statistics_snapshot_scale.sql
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000053',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
DO $outsider$
DECLARE snap jsonb:=runnit_test_statistics_snapshot.read_snapshot(true,3000);
BEGIN
 IF jsonb_array_length(snap->'duels')<>0 OR jsonb_array_length(snap->'pairs')<>0
 OR jsonb_array_length(snap->'metadata')<>0 OR jsonb_array_length(snap->'ghosts')<>1
 OR jsonb_array_length(snap->'archive')<>1
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(snap->'ghosts'||snap->'archive') e(v)
 WHERE e.v->>'user_id' IS DISTINCT FROM auth.uid()::text)
 THEN RAISE EXCEPTION 'Snapshot owner scope leaked'; END IF;
END
$outsider$;
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $denied$
BEGIN
 PERFORM runnit_test_statistics_snapshot.read_snapshot(true,3000);
 RAISE EXCEPTION 'Mismatched snapshot session accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END
$denied$;
RESET ROLE;
-- Sequential mutation rehearsal: saved response before a real fixture
-- erasure and response after it. Not a concurrent two-connection test.
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000000052';
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $after$
DECLARE
 prior jsonb:=current_setting('test.snapshot_before')::jsonb;
 snap jsonb:=runnit_test_statistics_snapshot.read_snapshot(true,3000);
BEGIN
 IF jsonb_array_length(prior->'duels')<>150 OR jsonb_array_length(prior->'archive')<>1
 OR jsonb_array_length(snap->'duels')<>0 OR jsonb_array_length(snap->'metadata')<>0
 OR jsonb_array_length(snap->'pairs')<>0 OR jsonb_array_length(snap->'archive')<>151
 OR snap->'ghosts' IS DISTINCT FROM prior->'ghosts'
 THEN RAISE EXCEPTION 'Post-erasure snapshot mismatch'; END IF;
 -- A paged scan that mixed the earlier duel response with the later
 -- archive response would show 301 race entries instead of 151.
 RAISE NOTICE '[complete-snapshot-erasure] before=151 after=151 mixed=301; sequential mutation rehearsal';
END
$after$;
\if :{?snapshot_decoder_export}
\pset format unaligned
\pset tuples_only on
SELECT runnit_test_statistics_snapshot.read_snapshot(true,3000) \g /tmp/runnit-snapshot-decoder/erased.json
\pset tuples_only off
\pset format aligned
\endif
RESET ROLE;
ROLLBACK TO SAVEPOINT complete_statistics_snapshot;
RELEASE SAVEPOINT complete_statistics_snapshot;
DO $restored$
BEGIN
 IF to_regnamespace('runnit_test_statistics_snapshot') IS NOT NULL
 OR (SELECT count(*) FROM public.duels)<>150
 OR (SELECT count(*) FROM public.duel_results)<>300
 OR (SELECT count(*) FROM auth.users)<>3
 OR EXISTS(SELECT 1 FROM public.ghost_run_sessions)
 OR EXISTS(SELECT 1 FROM public.archived_personal_duel_times)
 THEN RAISE EXCEPTION 'Snapshot experiment rollback failed'; END IF;
END
$restored$;
\echo [complete-snapshot-experiment] owner scope, cap, pair parity, erasure and rollback verified
\endif
