-- Disposable 951 restore or its private PostgREST fixture after the 60 m duel.
-- Keep real transaction boundaries for start_at, statement_timestamp and created_at.
\set ON_ERROR_STOP on
SET test.meters=:'meters';
DO $guard$
DECLARE
 m integer:=current_setting('test.meters')::integer;
 expected integer:=CASE WHEN m=50 THEN 2 ELSE 3 END;
BEGIN
 IF (current_database()<>'runnit_951_restored' AND
     (current_database()<>'runnit_http_fixture' OR to_regprocedure('public.runnit_http_identity()') IS NULL))
 OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE OR m NOT IN (50,100)
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users)<>2 OR (SELECT count(*) FROM public.duels)<>expected
 OR (SELECT count(*) FROM public.duel_results)<>2*expected
 OR NOT EXISTS(SELECT FROM public.duels WHERE target_distance_m=60 AND status='completed')
 OR EXISTS(SELECT FROM public.duels WHERE status IS DISTINCT FROM 'completed' OR target_distance_m=m)
 THEN RAISE EXCEPTION 'Missing isolated mixed sprint fixture'; END IF;
END
$guard$;
SET SESSION AUTHORIZATION authenticator;
SET ROLE authenticated;
-- The older client hosts 50 m and joins 100 m. Each runner wins once.
SELECT CASE WHEN :meters=50 THEN 'supabase-js-web/legacy' ELSE 'runnit/sprint-60-v1' END AS host_client,
       CASE WHEN :meters=50 THEN 'runnit/sprint-60-v1' ELSE 'supabase-js-web/legacy' END AS guest_client,
       CASE WHEN :meters=50 THEN 7510 ELSE 14010 END AS host_ms,
       CASE WHEN :meters=50 THEN 7500 ELSE 14020 END AS guest_ms
\gset
SELECT json_build_object('x-client-info',:'host_client')::text AS host_headers,
       json_build_object('x-client-info',:'guest_client')::text AS guest_headers
\gset
SET test.actor='00000000-0000-4000-8000-000000000071';
SET test.session='10000000-0000-4000-8000-000000000071';
SET request.headers=:'host_headers';
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES(auth.uid(),'SRID=4326;POINT(0 0)',1,:meters,'open') RETURNING id AS race
\gset
SET test.actor='00000000-0000-4000-8000-000000000072';
SET test.session='10000000-0000-4000-8000-000000000072';
SET request.headers=:'guest_headers';
SELECT id FROM public.join_duel(:'race') WHERE id=:'race' AND target_distance_m=:meters AND status='matched'
   AND runnit_session_private.supports_sprint_60()=(:meters=50)
\gset
SELECT id FROM public.ready_for_duel(:'race') WHERE challenger_ready AND NOT host_ready AND start_at IS NULL
\gset
SET test.actor='00000000-0000-4000-8000-000000000071';
SET test.session='10000000-0000-4000-8000-000000000071';
SET request.headers=:'host_headers';
SELECT start_at FROM public.ready_for_duel(:'race')
 WHERE id=:'race' AND host_ready AND challenger_ready
   AND runnit_session_private.supports_sprint_60()=(:meters=100)
   AND start_at BETWEEN statement_timestamp()+interval '10 seconds'
   AND clock_timestamp()+interval '10 seconds'
\gset
SELECT pg_sleep(greatest(0,extract(epoch FROM (:'start_at'::timestamptz-clock_timestamp()))
                            + greatest(:host_ms,:guest_ms)/1000.0));

-- Submit the host first even when the guest is faster. A lost response
-- followed by a faster claim must still return the original slower result.
SELECT id AS receipt FROM public.submit_duel_result(:'race',:host_ms,p_distance_m=>:meters+0.4)
 WHERE duel_id=:'race' AND user_id=auth.uid() AND time_ms=:host_ms
\gset
SET test.actor='00000000-0000-4000-8000-000000000072';
SET test.session='10000000-0000-4000-8000-000000000072';
SET request.headers=:'guest_headers';
SELECT id AS receipt_b FROM public.submit_duel_result(:'race',:guest_ms,p_distance_m=>:meters+0.2)
 WHERE duel_id=:'race' AND user_id=auth.uid() AND time_ms=:guest_ms
\gset
SELECT id FROM public.submit_duel_result(:'race',:guest_ms-500,p_distance_m=>:meters)
 WHERE id=:'receipt_b' AND time_ms=:guest_ms AND distance_m=(:meters+0.2)::double precision
\gset
SET test.actor='00000000-0000-4000-8000-000000000071';
SET test.session='10000000-0000-4000-8000-000000000071';
SET request.headers=:'host_headers';
SELECT id FROM public.submit_duel_result(:'race',:host_ms-500,p_distance_m=>:meters)
 WHERE id=:'receipt' AND time_ms=:host_ms AND distance_m=(:meters+0.4)::double precision
\gset
SELECT id FROM public.duels WHERE id=:'race' AND status='completed' AND target_distance_m=:meters
\gset
