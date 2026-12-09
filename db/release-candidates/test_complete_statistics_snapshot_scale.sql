-- Reuse the same experimental function and 150-pair fixture; nested savepoint.
-- Real database queries and JSON serialization; no network or device benchmark.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR to_regprocedure('runnit_test_statistics_snapshot.read_snapshot(boolean,integer,integer,boolean)') IS NULL
 OR (SELECT count(*) FROM public.duels)<>150
 OR (SELECT count(*) FROM public.duel_results)<>300
 OR (SELECT count(*) FROM public.ghost_run_sessions)<>152
 OR (SELECT count(*) FROM public.archived_personal_duel_times)<>2
 THEN RAISE EXCEPTION 'Expected disposable small snapshot fixture'; END IF;
END
$guard$;
SAVEPOINT complete_snapshot_scale;
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT md5('snapshot-scale-duel-'||n)::uuid,
 '00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000052',
 ST_GeogFromText('SRID=4326;POINT(0 0)'),1,
 (ARRAY[50,75,100])[1+(n%3)],'completed',
 now()-(150+n)*interval '1 day'-interval '2 hours',
 now()-(150+n)*interval '1 day'-interval '1 hour',
 now()-(150+n)*interval '1 day'-interval '119 minutes',
 now()-(150+n)*interval '1 day'-interval '118 minutes',true,true
 FROM generate_series(1,2850) g(n);
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,steps_count,step_length_m_avg,
 max_speed_mps,max_accel_mps2,distance_m,metrics_json,created_at)
 SELECT d.id,p.actor,d.target_distance_m*120+p.offset_ms,
 d.target_distance_m/2,2,9,4,d.target_distance_m,
 '{"verification":"unverified","motionCoverage":0.9,"motionSamples":300,"motionEvidence":"consistent","motionGapCount":0}'::jsonb,
 d.start_at+interval '20 seconds'+p.offset_ms*interval '1 millisecond'
 FROM public.duels d CROSS JOIN LATERAL (VALUES (d.host_user_id,0),(d.challenger_user_id,500)) p(actor,offset_ms)
 WHERE NOT EXISTS(SELECT 1 FROM public.duel_results r WHERE r.duel_id=d.id);
INSERT INTO public.ghost_run_sessions(id,user_id,target_distance_m,run_state,
 elapsed_ms,observed_distance_m,steps_count,gps_accepted,gps_rejected,
 motion_samples,motion_gaps,max_speed_mps,motion_permission,interrupted,created_at,max_accel_mps2)
 SELECT md5('snapshot-scale-ghost-'||n)::uuid,
 '00000000-0000-4000-8000-000000000051',50,'finished',6000,50,25,15,0,300,0,9,'granted',
 false,now()-(n/13)*interval '1 minute',4
 FROM generate_series(1,2849) g(n);
INSERT INTO public.archived_personal_duel_times(id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m)
 SELECT md5('snapshot-scale-archive-'||n)::uuid,'00000000-0000-4000-8000-000000000051',
 date_trunc('milliseconds',now())-(n/250)*interval '1 day'-(n%250)*interval '1 microsecond',50,6000,25,50
 FROM generate_series(1,999) g(n);
ANALYZE public.duels;
ANALYZE public.duel_results;
ANALYZE public.ghost_run_sessions;
ANALYZE public.archived_personal_duel_times;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
DO $scale$
DECLARE snap jsonb; expected jsonb; started timestamptz;
 elapsed double precision; bytes integer; rep integer;
 compact_snap jsonb; compact_bytes integer; compact_ms double precision;
BEGIN
 FOR rep IN 1..3 LOOP
  started:=clock_timestamp();
  snap:=runnit_test_statistics_snapshot.read_snapshot(true,3000);
  elapsed:=1000*extract(epoch FROM clock_timestamp()-started);
  bytes:=octet_length(snap::text);
  IF jsonb_array_length(snap->'duels')<>3000 OR jsonb_array_length(snap->'ghosts')<>3000
   OR jsonb_array_length(snap->'metadata')<>3000 OR jsonb_array_length(snap->'pairs')<>3000
   OR jsonb_array_length(snap->'archive')<>1000 OR bytes>8388608
  THEN RAISE EXCEPTION 'Scaled snapshot incomplete'; END IF;
  RAISE NOTICE '[complete-snapshot-scale] %',jsonb_build_object('sample',rep,'duels',3000,
   'ghosts',3000,'archive',1000,'json_text_bytes',bytes,'sql_ms',elapsed);
 END LOOP;
 -- Independent direct projections, with the same exact ordering/fields as
 -- the existing paged source. Compare every field including nulls, not just counts.
 SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.duel_id DESC) INTO expected FROM (
  SELECT duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json,step_length_m_avg
  FROM public.duel_results WHERE user_id=auth.uid()
 ) r;
 IF snap->'duels' IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Duel projection differs'; END IF;
 SELECT jsonb_agg(to_jsonb(g) ORDER BY g.created_at DESC,g.id DESC) INTO expected FROM (
  SELECT id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,motion_gaps,interrupted,max_accel_mps2
  FROM public.ghost_run_sessions WHERE user_id=auth.uid()
 ) g;
 IF snap->'ghosts' IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Ghost projection differs'; END IF;
 SELECT jsonb_agg(to_jsonb(a) ORDER BY a.occurred_at DESC,a.id DESC) INTO expected FROM (
  SELECT id,user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m
  FROM public.archived_personal_duel_times WHERE user_id=auth.uid()
 ) a;
 IF snap->'archive' IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Archive projection differs'; END IF;
 SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) INTO expected FROM (
  SELECT id,status,target_distance_m,host_user_id,challenger_user_id,created_at FROM public.duels d
  WHERE EXISTS(SELECT 1 FROM public.duel_results r WHERE r.user_id=auth.uid() AND r.duel_id=d.id)
 ) d;
 IF snap->'metadata' IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Metadata projection differs'; END IF;
 -- Compare all 3000 pair envelopes to the authorized legacy single RPC,
 -- independently of the snapshot's chunking and ordering.
 SELECT jsonb_agg(jsonb_build_object('duel_id',d.id,'results',
  coalesce((SELECT jsonb_agg(jsonb_build_object('user_id',r.user_id,'username',r.username,'time_ms',r.time_ms)
    ORDER BY r.created_at,r.user_id) FROM public.get_duel_results(d.id) r),'[]'::jsonb))
  ORDER BY d.id) INTO expected
 FROM public.duels d WHERE EXISTS(SELECT 1 FROM public.duel_results r WHERE r.user_id=auth.uid() AND r.duel_id=d.id);
 IF snap->'pairs' IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Scaled pair projection differs'; END IF;
 -- Actual response byte size by source; never infer network transfer savings.
 RAISE NOTICE '[complete-snapshot-payload] %',jsonb_build_object(
  'duels_bytes',octet_length((snap->'duels')::text),
  'ghosts_bytes',octet_length((snap->'ghosts')::text),
  'archive_bytes',octet_length((snap->'archive')::text),
  'metadata_bytes',octet_length((snap->'metadata')::text),
  'pairs_bytes',octet_length((snap->'pairs')::text));
 BEGIN
  PERFORM runnit_test_statistics_snapshot.read_snapshot(true,2999);
  RAISE EXCEPTION 'Over-cap data accepted';
 EXCEPTION WHEN program_limit_exceeded THEN
  IF SQLERRM<>'Snapshot row budget exceeded' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM runnit_test_statistics_snapshot.read_snapshot(true,3000,bytes-1);
  RAISE EXCEPTION 'Over-byte-budget data accepted';
 EXCEPTION WHEN program_limit_exceeded THEN
  IF SQLERRM<>'Snapshot response byte budget exceeded' THEN RAISE; END IF;
 END;
 IF runnit_test_statistics_snapshot.read_snapshot(true,3000,bytes) IS DISTINCT FROM snap
 THEN RAISE EXCEPTION 'Exact byte-cap response changed'; END IF;
 -- A/B on the identical population; no duplicated snapshot function.
 FOR rep IN 1..3 LOOP
  IF rep%2=0 THEN
   started:=clock_timestamp(); compact_snap:=runnit_test_statistics_snapshot.read_snapshot(true,3000,8388608,true);
   compact_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  END IF;
  started:=clock_timestamp(); snap:=runnit_test_statistics_snapshot.read_snapshot(true,3000);
  elapsed:=1000*extract(epoch FROM clock_timestamp()-started);
  IF rep%2=1 THEN
   started:=clock_timestamp(); compact_snap:=runnit_test_statistics_snapshot.read_snapshot(true,3000,8388608,true);
   compact_ms:=1000*extract(epoch FROM clock_timestamp()-started);
  END IF;
  bytes:=octet_length(snap::text); compact_bytes:=octet_length(compact_snap::text);
  IF compact_bytes>=bytes OR jsonb_array_length(compact_snap->'archive')<>150
   OR (compact_snap-'duels'-'archive') IS DISTINCT FROM (snap-'duels'-'archive')
   OR jsonb_array_length(compact_snap->'duels')<>3000
  THEN RAISE EXCEPTION 'Compact snapshot changed unrelated data or did not reduce bytes'; END IF;
  RAISE NOTICE '[complete-snapshot-compact] %',jsonb_build_object('sample',rep,'full_bytes',bytes,
    'compact_bytes',compact_bytes,'full_ms',elapsed,'compact_ms',compact_ms);
 END LOOP;
 -- Full vs compact own rows: preserve every field and all four evidence
 -- keys with their original JSON types and presence; only unused keys may go.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(snap->'duels') WITH ORDINALITY f(v,n)
  JOIN jsonb_array_elements(compact_snap->'duels') WITH ORDINALITY c(v,n) ON f.n=c.n
  WHERE (f.v-'metrics_json') IS DISTINCT FROM (c.v-'metrics_json')
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['motionEvidence','motionSamples','motionCoverage','motionGapCount']) k(key)
     WHERE f.v->'metrics_json'->k.key IS DISTINCT FROM c.v->'metrics_json'->k.key)
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(c.v->'metrics_json') k(key)
     WHERE k.key NOT IN ('motionEvidence','motionSamples','motionCoverage','motionGapCount')))
 THEN RAISE EXCEPTION 'Compact evidence projection changed consumed fields'; END IF;
 -- Derive the archive subset from the full response using the client sort,
 -- rather than relying on the candidate's LIMIT or original SQL ordering.
 SELECT jsonb_agg(v ORDER BY date_trunc('milliseconds',(v->>'occurred_at')::timestamptz) DESC,(v->>'id')::uuid)
 INTO expected FROM (
  SELECT v FROM jsonb_array_elements(snap->'archive') e(v)
  ORDER BY date_trunc('milliseconds',(v->>'occurred_at')::timestamptz) DESC,(v->>'id')::uuid LIMIT 150
 ) selected;
 IF compact_snap->'archive' IS DISTINCT FROM expected
  OR jsonb_array_length(runnit_test_statistics_snapshot.read_snapshot(false,3000,8388608,true)->'archive')<>0
 THEN RAISE EXCEPTION 'Compact archive boundary or opt-out changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(snap->'archive') e(v)
  WHERE date_trunc('milliseconds',(v->>'occurred_at')::timestamptz)=date_trunc('milliseconds',((expected->149)->>'occurred_at')::timestamptz)
   AND (v->>'id')::uuid>((expected->149)->>'id')::uuid)
 THEN RAISE EXCEPTION 'Archive fixture did not cross a millisecond tie'; END IF;
END
$scale$;
\if :{?snapshot_decoder_export}
\pset format unaligned
\pset tuples_only on
SELECT runnit_test_statistics_snapshot.read_snapshot(true,3000) \g /tmp/runnit-snapshot-decoder/scale.json
\pset tuples_only off
\pset format aligned
\endif
RESET ROLE;
ROLLBACK TO SAVEPOINT complete_snapshot_scale;
RELEASE SAVEPOINT complete_snapshot_scale;
DO $restored$
BEGIN
 IF (SELECT count(*) FROM public.duels)<>150 OR (SELECT count(*) FROM public.duel_results)<>300
 OR (SELECT count(*) FROM public.ghost_run_sessions)<>152
 OR (SELECT count(*) FROM public.archived_personal_duel_times)<>2
 THEN RAISE EXCEPTION 'Scaled snapshot fixture not restored'; END IF;
END
$restored$;
\echo [complete-snapshot-scale] exact projections, 3000+3000, row/byte budget and rollback verified
