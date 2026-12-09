-- CI experiment only. Reuse the scaled History fixture and its rollback.
-- Rehearse the selected challenger candidate; spatial experiment #851 is not installed.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database() <> 'runnit_schema_test' OR current_user <> 'postgres'
 OR NOT public.runnit_test_erasure_gate()
 OR (SELECT count(*) FROM public.duels WHERE status='completed')<>5250
 OR (SELECT count(*) FROM public.duels)<>5250
 OR (SELECT count(*) FROM public.duel_results)<>10500
 OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.duels'::regclass
    AND tgname='runnit_duel_lifecycle_guard' AND tgenabled='O')
 OR NOT EXISTS (SELECT 1 FROM pg_index i
  WHERE i.indexrelid=to_regclass('public.duels_active_challenger_idx')
   AND i.indrelid='public.duels'::regclass AND i.indisvalid
   AND NOT i.indisunique AND i.indpred IS NOT NULL
   AND pg_get_indexdef(i.indexrelid) =
    'CREATE INDEX duels_active_challenger_idx ON public.duels USING btree (challenger_user_id) WHERE ((challenger_user_id IS NOT NULL) AND (status = ANY (ARRAY[''open''::text, ''matched''::text])))'
   AND NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conindid=i.indexrelid))
 THEN RAISE EXCEPTION 'Unexpected disposable discovery benchmark baseline'; END IF;
END
$guard$;
-- Drop only the exact reviewed, nonconstraint index inside the rollbackable fixture.
DROP INDEX public.duels_active_challenger_idx;
-- Unique hosts preserve the real one-inflight-host constraint. No real accounts.
INSERT INTO auth.users(id,email,raw_user_meta_data)
 SELECT md5('discovery-host-'||n)::uuid,'discovery-host-'||n||'@example.invalid',
 jsonb_build_object('display_name','Discovery fixture '||n)
 FROM generate_series(1,1200) g(n);
-- Historical timestamps require the same narrowly scoped fixture technique
-- used by the existing History benchmark. Restore the trigger before any read.
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
 target_distance_m,status,created_at,expires_at,matched_at)
 SELECT md5('discovery-duel-'||n)::uuid,
 CASE WHEN n=1201 THEN '00000000-0000-4000-8000-000000000051'::uuid
      ELSE md5('discovery-host-'||n)::uuid END,
 CASE WHEN n<=1000 THEN NULL::uuid
      WHEN n<=1004 THEN '00000000-0000-4000-8000-000000000051'::uuid
      ELSE '00000000-0000-4000-8000-000000000052'::uuid END,
 ST_MakePoint(CASE WHEN n<=20 THEN n*0.0001 ELSE 2+(n%40)*0.1 END,0)::geography,
 1,50,CASE WHEN n<=1000 THEN 'open' ELSE 'matched' END,
 seed.created_at,seed.created_at+interval '60 minutes',
 CASE WHEN n>1000 THEN seed.created_at+interval '1 second' END
 FROM generate_series(1,1201) g(n)
 CROSS JOIN LATERAL (SELECT now()-n*interval '1 second'-
   CASE WHEN n<=5 THEN interval '2 hours' ELSE interval '0 seconds' END AS created_at) seed;
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
DO $seed$
BEGIN
 IF (SELECT count(*) FROM public.duels)<>6451
 OR (SELECT count(*) FROM public.duels WHERE status='open' AND expires_at>now())<>995
 OR (SELECT count(*) FROM public.duels WHERE status='matched')<>201
 THEN RAISE EXCEPTION 'Incomplete discovery fixture'; END IF;
END
$seed$;
ANALYZE public.duels;
SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public'
 AND tablename IN ('duels','runner_ranking_regions','ghost_run_sessions','duel_results')
 ORDER BY tablename,indexname;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000051',true);
-- Assert the actual RPC, including its order, not merely its underlying predicate.
SELECT set_config('test.discovery_baseline',(
 SELECT jsonb_agg(to_jsonb(d)-'ordinality' ORDER BY d.ordinality)::text
 FROM public.get_duels_nearby(0,0,5) WITH ORDINALITY d),true) IS NOT NULL AS nearby_captured;
SELECT set_config('test.recovery_baseline',(
 SELECT to_jsonb(d)::text FROM (
  SELECT id,status,host_user_id,challenger_user_id,target_distance_m,host_ready,challenger_ready,start_at
  FROM public.duels WHERE status='matched'
  AND (host_user_id=auth.uid() OR challenger_user_id=auth.uid())
  ORDER BY created_at DESC LIMIT 1
 ) d),true) IS NOT NULL AS recovery_captured;
DO $baseline$
BEGIN
 IF (SELECT array_agg(d.id ORDER BY d.ordinality) FROM public.get_duels_nearby(0,0,5) WITH ORDINALITY d)
   IS DISTINCT FROM ARRAY(SELECT md5('discovery-duel-'||n)::uuid FROM generate_series(6,20) g(n) ORDER BY n)
 OR current_setting('test.recovery_baseline')::jsonb->>'id' IS DISTINCT FROM md5('discovery-duel-1001')::uuid::text
 OR (SELECT count(*) FROM public.duels WHERE status='matched')<>5
 OR NOT EXISTS(SELECT id FROM public.duels WHERE status IN ('open','matched')
   AND (host_user_id=auth.uid() OR challenger_user_id=auth.uid()) LIMIT 1)
 OR (SELECT count(*) FROM (SELECT id,location,expires_at FROM public.duels
     WHERE status='open' AND expires_at>now() LIMIT 500) q)<>500
 THEN RAISE EXCEPTION 'Discovery/recovery baseline contract failed'; END IF;
END
$baseline$;
-- Both the actual RPC and its exact SQL body are measured: the outer
-- Function Scan may hide the spatial plan because of the fixed search_path.
\echo [discovery-baseline] actual Nearby RPC
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.get_duels_nearby(0,0,5);
\echo [discovery-baseline] Nearby body, authenticated RLS
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.duels WHERE status='open' AND expires_at>now()
 AND ST_DWithin(location,ST_MakePoint(0,0)::geography,5000) ORDER BY created_at DESC;
\echo [regional-baseline] current unordered 500-row discovery
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now() LIMIT 500;
\echo [recovery-baseline] current participant OR, latest matched
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,status,host_user_id,challenger_user_id,target_distance_m,host_ready,challenger_ready,start_at
 FROM public.duels WHERE status='matched'
 AND (host_user_id='00000000-0000-4000-8000-000000000051' OR challenger_user_id='00000000-0000-4000-8000-000000000051')
 ORDER BY created_at DESC LIMIT 1;
\echo [ghost-active-baseline] current Ghost/Solo active-duel gate
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id FROM public.duels WHERE status IN ('open','matched')
 AND (host_user_id='00000000-0000-4000-8000-000000000051' OR challenger_user_id='00000000-0000-4000-8000-000000000051')
 LIMIT 1;
RESET ROLE;
-- Reinstall exactly the selected release candidate; no duplicate DDL.
-- Existing expiry/host/PK and regional membership indexes remain untouched.
\ir duels_active_challenger_index.sql
SELECT pg_relation_size('public.duels_active_challenger_idx') AS recovery_index_bytes;
SET LOCAL ROLE authenticated;
\echo [discovery-candidate] actual Nearby RPC
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.get_duels_nearby(0,0,5);
\echo [discovery-candidate] Nearby body, authenticated RLS
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT * FROM public.duels WHERE status='open' AND expires_at>now()
 AND ST_DWithin(location,ST_MakePoint(0,0)::geography,5000) ORDER BY created_at DESC;
\echo [regional-candidate] current unordered 500-row discovery
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,location,expires_at FROM public.duels WHERE status='open' AND expires_at>now() LIMIT 500;
\echo [recovery-candidate] current participant OR, latest matched
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id,status,host_user_id,challenger_user_id,target_distance_m,host_ready,challenger_ready,start_at
 FROM public.duels WHERE status='matched'
 AND (host_user_id='00000000-0000-4000-8000-000000000051' OR challenger_user_id='00000000-0000-4000-8000-000000000051')
 ORDER BY created_at DESC LIMIT 1;
\echo [ghost-active-candidate] current Ghost/Solo active-duel gate
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
 SELECT id FROM public.duels WHERE status IN ('open','matched')
 AND (host_user_id='00000000-0000-4000-8000-000000000051' OR challenger_user_id='00000000-0000-4000-8000-000000000051')
 LIMIT 1;
DO $compare$
DECLARE nearby jsonb; recovery jsonb;
BEGIN
 SELECT jsonb_agg(to_jsonb(d)-'ordinality' ORDER BY d.ordinality) INTO nearby
 FROM public.get_duels_nearby(0,0,5) WITH ORDINALITY d;
 SELECT to_jsonb(d) INTO recovery FROM (
  SELECT id,status,host_user_id,challenger_user_id,target_distance_m,host_ready,challenger_ready,start_at
  FROM public.duels WHERE status='matched'
  AND (host_user_id=auth.uid() OR challenger_user_id=auth.uid()) ORDER BY created_at DESC LIMIT 1
 ) d;
 IF nearby IS DISTINCT FROM current_setting('test.discovery_baseline')::jsonb
 OR recovery IS DISTINCT FROM current_setting('test.recovery_baseline')::jsonb
 OR (SELECT count(*) FROM public.duels WHERE status='matched')<>5
 OR NOT EXISTS(SELECT id FROM public.duels WHERE status IN ('open','matched')
   AND (host_user_id=auth.uid() OR challenger_user_id=auth.uid()) LIMIT 1)
 OR (SELECT count(*) FROM (SELECT id,location,expires_at FROM public.duels
   WHERE status='open' AND expires_at>now() LIMIT 500) q)<>500
 THEN RAISE EXCEPTION 'Index changed discovery or recovery contract'; END IF;
END
$compare$;
-- Another valid session can discover public open duels, but cannot read
-- the target account's matched rows. No ordered-subset equality is asserted
-- for the intentionally unordered regional LIMIT 500 query.
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000053',true);
SELECT set_config('test.session','10000000-0000-4000-8000-000000000053',true);
DO $outsider$
BEGIN
 IF (SELECT count(*) FROM public.get_duels_nearby(0,0,5))<>15
 OR EXISTS(SELECT 1 FROM public.duels WHERE status='matched')
 OR EXISTS(SELECT id FROM public.duels WHERE status IN ('open','matched')
   AND (host_user_id=auth.uid() OR challenger_user_id=auth.uid()) LIMIT 1)
 THEN RAISE EXCEPTION 'Discovery/recovery index changed outsider visibility'; END IF;
END
$outsider$;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000051',true);
DO $session$
BEGIN
 IF EXISTS(SELECT 1 FROM public.get_duels_nearby(0,0,5))
 OR EXISTS(SELECT 1 FROM public.duels) THEN
  RAISE EXCEPTION 'Mismatched session exposed discovery or recovery rows';
 END IF;
END
$session$;
RESET ROLE;
\echo [discovery-index-summary] 6451 duels, 995 active open, 201 matched; RPC/order/recovery/RLS verified
