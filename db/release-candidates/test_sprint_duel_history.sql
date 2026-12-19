-- CI only. Open a fresh connection per runner (71/72) and client
-- (legacy/current), passing the completed 60 m duel ID as :race.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL test.race = :'race';
SET LOCAL test.runner = :'runner';
SET LOCAL test.client = :'client';
SET LOCAL ROLE authenticated;
DO $history$
DECLARE
 race_id uuid := current_setting('test.race')::uuid;
 archive_id constant uuid := '30000000-0000-4000-8000-000000000075';
 runner text := current_setting('test.runner');
 client text := current_setting('test.client');
 a constant uuid := '00000000-0000-4000-8000-000000000071';
 b constant uuid := '00000000-0000-4000-8000-000000000072';
 actor uuid;
 envelopes integer;
 batch jsonb;
 expected record;
 pair jsonb;
 projection jsonb;
BEGIN
 IF current_database()<>'runnit_951_restored' OR race_id=archive_id
 OR runner NOT IN ('71','72') OR client NOT IN ('legacy','current')
 OR current_setting('request.headers',true) IS NOT NULL
 OR current_setting('test.actor',true) IS NOT NULL OR current_setting('test.session',true) IS NOT NULL
 THEN RAISE EXCEPTION 'Expected a fresh isolated duel history client'; END IF;
 actor := CASE WHEN runner='71' THEN a ELSE b END;
 PERFORM set_config('test.actor',actor::text,true);
 PERFORM set_config('test.session','10000000-0000-4000-8000-0000000000'||runner,true);
 PERFORM set_config('request.headers',CASE WHEN client='current'
   THEN '{"x-client-info":"runnit/sprint-60-v1"}' ELSE '{"x-client-info":"supabase-js-web/legacy"}' END,true);
 IF auth.uid() IS DISTINCT FROM actor OR runnit_session_private.has_live_session() IS NOT TRUE
 OR runnit_session_private.supports_sprint_60() IS DISTINCT FROM (client='current')
 THEN RAISE EXCEPTION 'Unexpected duel history session'; END IF;

 -- Only the new 60 m finish makes the other runner available. Read
 -- the exact public response, excluding all private contact metadata.
 IF public.rival_contacts(actor,'list',NULL,NULL) IS DISTINCT FROM
    jsonb_build_object('ok',true,'contacts',jsonb_build_array(jsonb_build_object(
      'id',CASE WHEN actor=a THEN b ELSE a END,
      'name',CASE WHEN actor=a THEN 'SlotB' ELSE 'SlotA' END,
      'state','available','version',NULL)))
 THEN RAISE EXCEPTION 'Unexpected opponent after the restored 60 m sprint'; END IF;

 -- Compatibility hides active 60 m duels from 951, not a participant's
 -- completed history. Direct result reads must still be owner-only.
 IF (SELECT count(*) FROM public.duel_results WHERE duel_id IN (race_id,archive_id))<>2
 THEN RAISE EXCEPTION 'Unexpected direct result visibility'; END IF;
 SELECT count(*),jsonb_object_agg(h.duel_id::text,h.results) INTO envelopes,batch
 FROM public.get_duel_history_pairs(ARRAY[race_id,archive_id]) h;
 IF envelopes<>2 THEN RAISE EXCEPTION 'Missing or repeated history envelope'; END IF;

 FOR expected IN SELECT * FROM (VALUES
   (race_id,60,9001,9002,61.4,60.3),
   (archive_id,75,12581,12582,75.25,75.5)
 ) AS races(id,target,ms_a,ms_b,meters_a,meters_b) LOOP
  IF NOT EXISTS(SELECT FROM public.duels d WHERE d.id=expected.id AND d.status='completed'
     AND d.target_distance_m=expected.target AND a IN (d.host_user_id,d.challenger_user_id)
     AND b IN (d.host_user_id,d.challenger_user_id))
  OR NOT EXISTS(SELECT FROM public.duel_results r WHERE r.duel_id=expected.id AND r.user_id=actor
     AND r.time_ms=CASE WHEN actor=a THEN expected.ms_a ELSE expected.ms_b END
     AND r.distance_m=CASE WHEN actor=a THEN expected.meters_a ELSE expected.meters_b END::double precision)
  THEN RAISE EXCEPTION 'Incorrect owner result or target for % m',expected.target; END IF;

  -- The single RPC includes observed distance. The batch intentionally
  -- exposes only identity, display name and time, ordered as in the RPC.
  SELECT jsonb_agg(jsonb_build_object('user_id',r.user_id,'time_ms',r.time_ms,'distance_m',r.distance_m)
           ORDER BY r.user_id),
         jsonb_agg(jsonb_build_object('user_id',r.user_id,'username',r.username,'time_ms',r.time_ms)
           ORDER BY r.created_at,r.user_id)
    INTO pair,projection FROM public.get_duel_results(expected.id) r;
  IF pair IS DISTINCT FROM jsonb_build_array(
    jsonb_build_object('user_id',a,'time_ms',expected.ms_a,'distance_m',expected.meters_a),
    jsonb_build_object('user_id',b,'time_ms',expected.ms_b,'distance_m',expected.meters_b))
  OR (batch->(expected.id::text)) IS DISTINCT FROM projection
  THEN RAISE EXCEPTION 'Incorrect duel history pair for % m',expected.target; END IF;
 END LOOP;
END
$history$;
ROLLBACK;
