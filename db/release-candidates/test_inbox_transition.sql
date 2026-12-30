-- Only as part of scripts/rehearse-inbox-transition.py after the guarded fixture.
-- This template has no standalone setup and no commit path.
-- INSERT FIXTURE setup
DO $seed$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid;
 vb uuid:=current_setting('test.version_b')::uuid;
BEGIN
 IF public.rival_inbox(a,'activity',NULL,NULL,NULL) IS DISTINCT FROM '{"ok":false}'::jsonb
 OR public.rival_inbox(a,'activity_preview',NULL,NULL,NULL) IS DISTINCT FROM '{"ok":false}'::jsonb
 OR public.rival_inbox(a,'seen',b,vb,1) IS DISTINCT FROM '{"ok":true}'::jsonb
 THEN RAISE EXCEPTION 'Expected 1500 behavior and a saved cursor'; END IF;
 PERFORM set_config('test.previous_inbox',public.rival_inbox(a,'list',NULL,NULL,NULL)::text,true);
 IF (current_setting('test.previous_inbox')::jsonb->>'unread')::integer IS DISTINCT FROM 2
 THEN RAISE EXCEPTION 'Invalid baseline'; END IF;
END
$seed$;
RESET ROLE;
CREATE TEMP TABLE inbox_before ON COMMIT DROP AS
 SELECT * FROM runnit_private.rival_inbox_seen;
CREATE TEMP TABLE api_before ON COMMIT DROP AS
 SELECT oid,proname,proacl,proowner FROM pg_catalog.pg_proc WHERE pronamespace='public'::regnamespace
 AND proname IN ('rival_inbox','runnit_street_capability','runnit_replay_capability');
DO $identity$
BEGIN
 IF (SELECT count(DISTINCT proname) FROM api_before)<>3 OR (SELECT count(*) FROM api_before)<>3
 THEN RAISE EXCEPTION 'Missing or overloaded 1500 functions'; END IF;
END
$identity$;
SET LOCAL ROLE anon;
DO $baseline$
BEGIN
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 THEN RAISE EXCEPTION 'Broken 1500 baseline'; END IF;
END
$baseline$;
RESET ROLE;
SAVEPOINT beta_1500;
-- INSERT FIXTURE inbox
SET LOCAL ROLE anon;
DO $partial$
BEGIN
 IF public.runnit_street_capability() IS NOT NULL
 THEN RAISE EXCEPTION 'A partial upgrade must not pass the old Street check'; END IF;
END
$partial$;
RESET ROLE;
-- INSERT FIXTURE check
SET LOCAL ROLE anon;
DO $new$
BEGIN
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 THEN RAISE EXCEPTION 'Complete inbox transition failed the Street check'; END IF;
END
$new$;
RESET ROLE;
-- INSERT FIXTURE extensions
DO $together$
BEGIN
 IF EXISTS(TABLE runnit_private.chat_receipts) OR EXISTS(TABLE runnit_private.podium_looks)
 THEN RAISE EXCEPTION 'Installing the extensions retroactively shared information'; END IF;
END
$together$;
SET LOCAL ROLE anon;
DO $public$
BEGIN
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 OR public.list_runnit_sprint_page(60,'global',NULL,NULL,0)->>'max_page_size' IS DISTINCT FROM '1000'
 OR public.list_runnit_record_page('wins','global',NULL,NULL,100,1000)->'rows' IS DISTINCT FROM '[]'::jsonb
 THEN RAISE EXCEPTION 'Chat and rankings are incompatible with the Street contract'; END IF;
END
$public$;
RESET ROLE;
DO $kept$
BEGIN
 IF NOT EXISTS(SELECT FROM inbox_before)
 OR EXISTS(TABLE inbox_before EXCEPT TABLE runnit_private.rival_inbox_seen)
 OR EXISTS(TABLE runnit_private.rival_inbox_seen EXCEPT TABLE inbox_before)
 OR EXISTS(TABLE api_before EXCEPT SELECT oid,proname,proacl,proowner FROM pg_catalog.pg_proc)
 THEN RAISE EXCEPTION 'Inbox cursors, function identity or permissions changed'; END IF;
END
$kept$;
SET LOCAL ROLE authenticated;
DO $activity$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.b')::uuid;
 vb uuid:=current_setting('test.version_b')::uuid;
 first_view jsonb; second_view jsonb;
BEGIN
 PERFORM inbox_fixture.expect_inbox(current_setting('test.previous_inbox')::jsonb);
 first_view:=public.rival_inbox(a,'activity_preview',NULL,NULL,NULL);
 IF first_view->>'preview' IS DISTINCT FROM 'Other contact'
 OR public.rival_inbox(a,'activity',NULL,NULL,NULL) IS DISTINCT FROM first_view-'preview'
 THEN RAISE EXCEPTION 'Optional projection leaked text or missed the latest message'; END IF;
 PERFORM public.rival_inbox(a,'seen',b,vb,3);
 PERFORM inbox_fixture.login('b');
 PERFORM public.rival_messages(b,'send',a,vb,gen_random_uuid(),'Other contact',NULL);
 PERFORM inbox_fixture.login('a');
 second_view:=public.rival_inbox(a,'activity_preview',NULL,NULL,NULL);
 IF (first_view-'latest_us') IS DISTINCT FROM (second_view-'latest_us')
 OR ((second_view->>'latest_us')::bigint>(first_view->>'latest_us')::bigint) IS NOT TRUE
 THEN RAISE EXCEPTION 'An identical notification at a constant count went undetected'; END IF;
 -- First three direct messages predate receipts. The fourth arrived after
 -- installing both extensions. A menu visit must never acknowledge reading.
 IF jsonb_array_length(public.rival_crew_inbox(a,'list','{}')->'delivery') IS DISTINCT FROM 1
 THEN RAISE EXCEPTION 'Missing or retroactive delivery tokens'; END IF;
 PERFORM inbox_fixture.login('b');
 IF public.rival_chat_receipts(b,a,NULL,vb,'{}','{}','{1,3,4}') IS DISTINCT FROM
   '{"ok":true,"statuses":[{"id":4,"total":1,"delivered":0,"read":0}]}'::jsonb
 THEN RAISE EXCEPTION 'Retroactive or premature receipts'; END IF;
 PERFORM inbox_fixture.login('a');
 PERFORM public.rival_chat_receipts(a,b,NULL,vb,'{4}','{4}','{}');
 PERFORM inbox_fixture.login('b');
 IF public.rival_chat_receipts(b,a,NULL,vb,'{}','{}','{1,3,4}') IS DISTINCT FROM
   '{"ok":true,"statuses":[{"id":4,"total":1,"delivered":1,"read":1}]}'::jsonb
 THEN RAISE EXCEPTION 'New message was not acknowledged'; END IF;
 PERFORM inbox_fixture.login('a');
END
$activity$;
RESET ROLE;
ROLLBACK TO beta_1500;
DO $absent$
BEGIN
 IF to_regclass('runnit_private.chat_receipts') IS NOT NULL
 OR to_regclass('runnit_private.podium_looks') IS NOT NULL
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
   AND proname IN ('list_runnit_sprint_page','list_runnit_record_page','runnit_podium_look',
                   'rival_crew_inbox','rival_chat_receipts'))
 THEN RAISE EXCEPTION 'Rollback retained optional chat or ranking objects'; END IF;
END
$absent$;
SET LOCAL ROLE anon;
DO $restored$
BEGIN
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 THEN RAISE EXCEPTION '1500 check did not recover'; END IF;
END
$restored$;
SET LOCAL ROLE authenticated;
DO $original$
BEGIN
 PERFORM inbox_fixture.expect_inbox(current_setting('test.previous_inbox')::jsonb);
 IF public.rival_inbox(auth.uid(),'activity',NULL,NULL,NULL) IS DISTINCT FROM '{"ok":false}'::jsonb
 THEN RAISE EXCEPTION '1500 inbox did not recover'; END IF;
END
$original$;
RESET ROLE;
ROLLBACK;
