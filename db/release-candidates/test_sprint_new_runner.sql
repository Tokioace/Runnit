-- Disposable, networkless PG17 restore only. Model the database side of
-- signup, then use the gateway role. Do not create credentials or send mail.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM auth.refresh_tokens)<>3 OR (SELECT count(*) FROM public.users)<>2
 OR (SELECT count(*) FROM public.duel_results)<>8
 OR (SELECT count(DISTINCT target_distance_m) FROM public.duels
     WHERE status='completed' AND target_distance_m IN (50,60,100))<>3
 THEN RAISE EXCEPTION 'Missing restarted three-distance Auth fixture'; END IF;
END
$guard$;

-- The Auth role must still be able to create a profile after restore.
-- Leave out display_name so the nickname cannot come from the email.
SET LOCAL SESSION AUTHORIZATION supabase_auth_admin;
INSERT INTO auth.users(id,email,raw_user_meta_data)
 VALUES ('00000000-0000-4000-8000-000000000073','private-address@example.invalid','{}');
INSERT INTO auth.identities(user_id,provider) VALUES ('00000000-0000-4000-8000-000000000073','email');
INSERT INTO auth.sessions(id,user_id)
 VALUES ('10000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000073');
RESET SESSION AUTHORIZATION;
DO $profile$
BEGIN
 IF NOT EXISTS (SELECT FROM public.users WHERE id='00000000-0000-4000-8000-000000000073'
     AND username='Runnit-Läufer' AND leaderboard_opt_in IS FALSE AND joined_at IS NOT NULL)
 THEN RAISE EXCEPTION 'New profile missing or not private after upgrade'; END IF;
END
$profile$;

SET LOCAL SESSION AUTHORIZATION authenticator;
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET LOCAL test.actor='00000000-0000-4000-8000-000000000073';
SET LOCAL test.session='10000000-0000-4000-8000-000000000073';
DO $new_runner$
DECLARE
 runner constant uuid:='00000000-0000-4000-8000-000000000073';
 peer constant uuid:='00000000-0000-4000-8000-000000000071';
 course constant uuid:=gen_random_uuid();
 revision constant uuid:=gen_random_uuid();
 missing_id constant uuid:=gen_random_uuid();
 no_messages constant jsonb:='{"ok":false,"messages":[],"more":false}';
BEGIN
 IF session_user<>'authenticator' OR current_user<>'authenticated'
 OR auth.uid() IS DISTINCT FROM runner OR runnit_session_private.has_live_session() IS NOT TRUE
 OR NOT EXISTS (SELECT id FROM public.users WHERE id=runner AND username='Runnit-Läufer')
 OR EXISTS (SELECT FROM public.duel_results) OR EXISTS (SELECT FROM public.ghost_run_sessions)
 OR EXISTS (SELECT FROM public.archived_personal_duel_times)
 OR EXISTS (SELECT FROM public.runner_ranking_regions)
 OR EXISTS (SELECT user_id FROM public.account_deletion_requests)
 OR EXISTS (SELECT FROM public.runner_stats_preferences WHERE user_id<>runner)
 THEN RAISE EXCEPTION 'New runner session or private history isolation failed'; END IF;

 -- Use all 16 installed Street signatures. A new runner may train but
 -- cannot inherit a meeting, conversation or membership from the old pair.
 IF public.route_training_slot(runner,'probe',NULL,NULL)
      IS DISTINCT FROM '{"ok":true,"generation":1,"ttl_ms":0}'::jsonb
 OR public.shared_courses('mine') IS DISTINCT FROM '{"ok":true,"items":[]}'::jsonb
 OR EXISTS (SELECT FROM public.private_courses)
 THEN RAISE EXCEPTION 'New runner inherited a training slot or course'; END IF;
 IF public.save_private_course(runner,course,'First path','[[0,0],[0.001,0]]'::jsonb,NULL)
      IS DISTINCT FROM course
 THEN RAISE EXCEPTION 'New runner could not save a course'; END IF;
 IF NOT EXISTS (SELECT FROM public.private_courses WHERE id=course AND user_id=runner)
 THEN RAISE EXCEPTION 'New private course missing'; END IF;
 PERFORM set_config('test.actor',peer::text,true),
         set_config('test.session','10000000-0000-4000-8000-000000000071',true);
 IF runnit_session_private.has_live_session() IS NOT TRUE
 OR EXISTS (SELECT FROM public.private_courses WHERE id=course)
 OR public.delete_private_course(peer,course) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Recovered account could access new private course'; END IF;
 PERFORM set_config('test.actor',runner::text,true),
         set_config('test.session','10000000-0000-4000-8000-000000000073',true);
 IF public.delete_private_course(runner,course) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'New runner could not remove own course'; END IF;

 IF public.rival_contacts(runner,'list',NULL,NULL) IS DISTINCT FROM '{"ok":true,"contacts":[]}'::jsonb
 OR public.rival_inbox(runner,'list',NULL,NULL,NULL)
      IS DISTINCT FROM '{"ok":true,"requests":0,"plans":0,"unread":0,"threads":[]}'::jsonb
 OR public.rival_calendar(runner) IS DISTINCT FROM '{"ok":true,"entries":[]}'::jsonb
 OR public.rival_crews(runner,'list',NULL,NULL,NULL,NULL,NULL)
      IS DISTINCT FROM '{"ok":true,"crews":[]}'::jsonb
 THEN RAISE EXCEPTION 'New runner did not start with empty community views'; END IF;
 IF public.rival_duel_plans(runner,'list',peer,revision,NULL,NULL,NULL,NULL,NULL)
      IS DISTINCT FROM '{"ok":false,"plan":null}'::jsonb
 OR public.rival_duel_start(runner,'probe',peer,revision,missing_id,revision,NULL,NULL)
      IS DISTINCT FROM '{"ok":false,"state":"denied","generation":null,"ttl_ms":0,"duel_id":null}'::jsonb
 THEN RAISE EXCEPTION 'Unrelated runner could access duel planning'; END IF;

 -- No moderation policy is activated in this restored fixture.
 IF public.rival_reporting_available() IS DISTINCT FROM false
 OR public.rival_messages(runner,'list',peer,revision,NULL,NULL,NULL) IS DISTINCT FROM no_messages
 OR public.report_rival_message(peer,revision,missing_id,'other') IS DISTINCT FROM false
 OR public.rival_crew_messages(runner,'list',missing_id,revision,NULL,NULL,NULL) IS DISTINCT FROM no_messages
 OR public.report_rival_crew(runner,missing_id,revision,'other') IS DISTINCT FROM false
 OR public.report_rival_crew_message(runner,missing_id,revision,peer,missing_id,'other') IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Unexpected messaging or moderation access for new runner'; END IF;
END
$new_runner$;
ROLLBACK;
