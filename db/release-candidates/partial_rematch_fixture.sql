-- Synthetic CI only. The generator places this entire fixture inside a
-- rollback-only savepoint, after the original partial-beta assertions.
SET LOCAL test.actor='90000000-0000-4000-8000-000000000081';
SET LOCAL test.session='90000000-0000-4000-8000-000000000082';
SET LOCAL test.peer='90000000-0000-4000-8000-000000000085';
SET LOCAL test.peer_session='90000000-0000-4000-8000-000000000086';
SET LOCAL test.history='90000000-0000-4000-8000-000000000087';
SET LOCAL test.training='90000000-0000-4000-8000-000000000088';
DO $fixture$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regclass('pg_temp.rematch_base') IS NULL
 OR (SELECT evidence FROM partial_beta_rows) IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 OR EXISTS(SELECT FROM runnit_private.route_training_slots)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 THEN RAISE EXCEPTION 'Isolated rematch fixture required'; END IF;
 INSERT INTO auth.users(id,email,raw_user_meta_data)
  VALUES(current_setting('test.peer')::uuid,'rematch-beta@example.invalid','{"display_name":"Rival"}');
 INSERT INTO auth.sessions(id,user_id)
  VALUES(current_setting('test.peer_session')::uuid,current_setting('test.peer')::uuid);

 -- The more recent retired pair remains intact. Only the earlier
 -- active-distance result may contribute to the contact list.
 ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
 INSERT INTO public.duels(id,host_user_id,challenger_user_id,location,max_distance_km,
  target_distance_m,status,created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
  VALUES(current_setting('test.history')::uuid,auth.uid(),current_setting('test.peer')::uuid,
  'SRID=4326;POINT(0 0)',1,75,'completed',now()-interval '2 hours',now()-interval '1 hour',
  now()-interval '119 minutes',now()-interval '118 minutes',true,true),
  ('90000000-0000-4000-8000-000000000089',auth.uid(),current_setting('test.peer')::uuid,
  'SRID=4326;POINT(0 0)',1,50,'completed',now()-interval '4 hours',now()-interval '3 hours',
  now()-interval '239 minutes',now()-interval '238 minutes',true,true);
 ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
 INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at,steps_count,distance_m)
  SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds',v.steps,v.meters
  FROM public.duels d CROSS JOIN LATERAL (VALUES
   (75,d.host_user_id,12340,48,75.25),(75,d.challenger_user_id,12800,51,75.5),
   (50,d.host_user_id,8240,33,50.25),(50,d.challenger_user_id,8600,36,50.5)
  ) v(target,runner,ms,steps,meters) WHERE d.target_distance_m=v.target;
END
$fixture$;

SET LOCAL ROLE authenticated;
DO $training$
BEGIN
 IF public.route_training_slot(auth.uid(),'claim',current_setting('test.training')::uuid,1)->>'ok'
    IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Could not establish existing training slot'; END IF;
 IF runnit_session_private.can_enter_duel() IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Training did not exclude duel admission'; END IF;
END
$training$;
RESET ROLE;
-- Include the original fixture's credentials, profiles, preferences, deletion
-- request, archive and Ghost diagnostics, plus all results and slot bindings.
CREATE TEMP VIEW rematch_snapshot AS SELECT jsonb_build_object(
 'accounts',(SELECT evidence FROM partial_beta_rows),
 'duels',(SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) FROM public.duels d),
 'results',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.duel_results r),
 'slots',(SELECT jsonb_agg(to_jsonb(s) ORDER BY s.user_id) FROM runnit_private.route_training_slots s),
 'slot_table',(SELECT jsonb_build_array(oid,relacl,relrowsecurity) FROM pg_class
               WHERE oid='runnit_private.route_training_slots'::regclass),
 'entry',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.oid) FROM pg_proc p WHERE p.oid IN (
    'public.join_duel(uuid)'::regprocedure,'public.ready_for_duel(uuid)'::regprocedure,
    'public.get_duel_history_pairs(uuid[])'::regprocedure,'public.get_duel_results(uuid)'::regprocedure,
    'public.route_training_slot(uuid,text,uuid,integer)'::regprocedure,
    'runnit_session_private.can_enter_duel()'::regprocedure,'runnit_private.lock_race_actor()'::regprocedure)),
 'policies',(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.oid) FROM pg_policy p WHERE p.polrelid IN (
    'public.duels'::regclass,'public.duel_results'::regclass,'public.users'::regclass,
    'runnit_private.route_training_slots'::regclass))
) AS evidence;
CREATE TEMP TABLE rematch_before AS SELECT evidence,catalog FROM rematch_snapshot CROSS JOIN release_catalog_snapshot;
