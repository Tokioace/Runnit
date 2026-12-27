-- Disposable CI only, same empty PostGIS fixture as test_rival_calendar.sql.
-- Install the candidate, run synthetic account checks and roll back everything.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM auth.sessions) OR EXISTS(SELECT FROM public.users)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM public.archived_personal_duel_times) OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 THEN RAISE EXCEPTION 'Empty isolated contact fixture required'; END IF;
END
$guard$;
\ir rival_crews.sql
DO $privacy$
DECLARE role_name text; relation text;
 rpc regprocedure:='public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid)'::regprocedure;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(role_name,rpc,'EXECUTE')<>(role_name='authenticated')
  OR has_function_privilege(role_name,'runnit_private.crew_title_valid(text)','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.crew_compatible(uuid[])','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.cleanup_crew_cooldowns()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.rotate_crew_revision()','EXECUTE')
  OR has_function_privilege(role_name,'runnit_private.retire_crew_pair()','EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected crew function privilege for %',role_name; END IF;
  FOREACH relation IN ARRAY ARRAY['rival_crews','rival_crew_guests','rival_crew_roster','rival_crew_cooldowns'] LOOP
   IF has_table_privilege(role_name,'runnit_private.'||relation,
       'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR has_any_column_privilege(role_name,'runnit_private.'||relation,'SELECT,INSERT,UPDATE,REFERENCES')
   OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename=relation)
   OR EXISTS(SELECT FROM pg_policy WHERE polrelid=('runnit_private.'||relation)::regclass)
   OR EXISTS(SELECT FROM pg_class WHERE oid=('runnit_private.'||relation)::regclass
             AND relkind='r' AND NOT relrowsecurity)
   THEN RAISE EXCEPTION 'Crew storage exposed'; END IF;
  END LOOP;
 END LOOP;
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=rpc AND proowner='postgres'::regrole
   AND prosecdef AND provolatile='v' AND 'search_path=pg_catalog'=ANY(proconfig))
 THEN RAISE EXCEPTION 'Unexpected crew definer'; END IF;
END
$privacy$;

CREATE SCHEMA crew_fixture;
GRANT USAGE ON SCHEMA crew_fixture TO authenticated;
CREATE FUNCTION crew_fixture.uid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $uid$
 SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$uid$;
CREATE FUNCTION crew_fixture.login(n integer) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $login$
DECLARE account text:=crew_fixture.uid(n)::text;
BEGIN
 PERFORM set_config('test.actor',account,true);
 PERFORM set_config('test.session','1'||substr(account,2),true);
END
$login$;
CREATE FUNCTION crew_fixture.call_rpc(action text DEFAULT 'list',crew jsonb DEFAULT NULL,
 peer integer DEFAULT NULL,version uuid DEFAULT NULL,title text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER AS $rpc$
 SELECT public.rival_crews(auth.uid(),action,(crew->>'id')::uuid,(crew->>'revision')::uuid,
    title,crew_fixture.uid(peer),version)
$rpc$;
CREATE FUNCTION crew_fixture.link_pair(a integer,b integer) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER AS $link$
DECLARE rev uuid;
BEGIN
 PERFORM crew_fixture.login(a);
 PERFORM public.rival_contacts(auth.uid(),'request',crew_fixture.uid(b),NULL);
 PERFORM crew_fixture.login(b);
 SELECT (item->>'version')::uuid INTO STRICT rev
 FROM jsonb_array_elements(public.rival_contacts(auth.uid(),'list',NULL,NULL)->'contacts') t(item)
 WHERE item->>'id'=crew_fixture.uid(a)::text AND item->>'state'='incoming';
 PERFORM public.rival_contacts(auth.uid(),'accept',crew_fixture.uid(a),rev);
 SELECT (item->>'version')::uuid INTO STRICT rev
 FROM jsonb_array_elements(public.rival_contacts(auth.uid(),'list',NULL,NULL)->'contacts') t(item)
 WHERE item->>'id'=crew_fixture.uid(a)::text AND item->>'state'='accepted';
 RETURN rev;
END
$link$;
-- Compare every returned key and value, including the absence of hidden IDs.
CREATE FUNCTION crew_fixture.expect_view(n integer,crew jsonb,access_role text,
 members integer[],invites integer[]) RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $view$
DECLARE roster jsonb; expected jsonb; guest integer;
BEGIN
 PERFORM crew_fixture.login(n);
 roster:=jsonb_build_array(jsonb_build_object('id',crew_fixture.uid(1),'state','owner','name','Crew1'));
 FOREACH guest IN ARRAY members||invites LOOP
  roster:=roster||jsonb_build_array(jsonb_build_object('id',crew_fixture.uid(guest),
    'state',CASE WHEN guest=ANY(members) THEN 'member' ELSE 'invited' END,
    'name',CASE WHEN guest=3 THEN NULL ELSE 'Crew'||guest END));
 END LOOP;
 expected:=jsonb_build_object('ok',true,'crews',jsonb_build_array(jsonb_build_object(
  'id',crew->'id','revision',crew->'revision','role',access_role,'members',roster,
  'title',CASE WHEN access_role='invited' THEN 'Private Crew' ELSE 'Night Run' END)));
 IF crew_fixture.call_rpc() IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Wrong crew visibility for %',n; END IF;
END
$view$;
-- Check the cooldown across groups with a fresh ID and current revision.
CREATE FUNCTION crew_fixture.repeat_denied(guest integer,version uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $repeat$
DECLARE other_crew jsonb;
BEGIN
 PERFORM crew_fixture.login(1);
 SELECT team INTO STRICT other_crew FROM jsonb_array_elements(
   crew_fixture.call_rpc('create',NULL,NULL,NULL,'Other Team')->'crews') t(team)
   WHERE team->>'title'='Other Team';
 IF crew_fixture.call_rpc('invite',other_crew,guest,version) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Owner repeated invitation across crews'; END IF;
 IF crew_fixture.call_rpc('disband',other_crew)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Temporary crew not removed'; END IF;
END
$repeat$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA crew_fixture TO authenticated;

INSERT INTO auth.users(id,email,raw_user_meta_data)
 SELECT crew_fixture.uid(n),'runner'||n||'@example.invalid',
        jsonb_build_object('display_name',CASE WHEN n=3 THEN 'hide@example.invalid' ELSE 'Crew'||n END)
 FROM generate_series(1,13) n;
INSERT INTO auth.sessions SELECT ('1'||substr(id::text,2))::uuid,id,NULL FROM auth.users;
-- Completed history exists for all pairs. History alone never grants access.
ALTER TABLE public.duels DISABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duels(host_user_id,challenger_user_id,max_distance_km,target_distance_m,status,
 created_at,expires_at,matched_at,start_at,host_ready,challenger_ready)
 SELECT a.id,b.id,1,50,'completed',now()-interval '2 hours',now()-interval '1 hour',
  now()-interval '119 minutes',now()-interval '118 minutes',true,true
 FROM public.users a JOIN public.users b ON a.id<b.id;
ALTER TABLE public.duels ENABLE TRIGGER runnit_duel_lifecycle_guard;
INSERT INTO public.duel_results(duel_id,user_id,time_ms,created_at)
 SELECT d.id,v.runner,v.ms,d.start_at+interval '20 seconds'
 FROM public.duels d CROSS JOIN LATERAL (VALUES(d.host_user_id,10500),(d.challenger_user_id,11000)) v(runner,ms);
SET LOCAL test.denied='{"ok":false}';
SET LOCAL test.empty='{"ok":true,"crews":[]}';
SET LOCAL ROLE authenticated;
SAVEPOINT validation;
DO $validation$
DECLARE denied jsonb:=current_setting('test.denied')::jsonb; invalid text;
BEGIN
 PERFORM crew_fixture.login(1);
 FOREACH invalid IN ARRAY ARRAY['',' ',' leading','trailing ',U&'\00A0Crew',U&'Crew\3000',
   E'Hi\nTeam',E'A\tB',U&'A\007FB',U&'A\009FB',U&'A\061CB',U&'A\2028B',U&'A\2029B',
   U&'A\202EB',U&'A\2066B',U&'A\200BB',U&'A\FEFFB',repeat('🏁',49)] LOOP
  IF crew_fixture.call_rpc('create',NULL,NULL,NULL,invalid) IS DISTINCT FROM denied
  THEN RAISE EXCEPTION 'Invalid title accepted'; END IF;
 END LOOP;
 IF public.rival_crews(crew_fixture.uid(2),'list',NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('search') IS DISTINCT FROM denied OR crew_fixture.call_rpc(NULL) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('list',NULL,2) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('create') IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('accept') IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('invite') IS DISTINCT FROM denied
 OR crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Malformed or foreign request accepted'; END IF;
 IF crew_fixture.call_rpc('create',NULL,NULL,NULL,repeat('🏁',48))#>>'{crews,0,title}' IS DISTINCT FROM repeat('🏁',48)
 THEN RAISE EXCEPTION 'Unicode codepoint limit incorrect'; END IF;
 PERFORM set_config('test.actor',crew_fixture.uid(2)::text,true);
 IF crew_fixture.call_rpc() IS DISTINCT FROM denied THEN RAISE EXCEPTION 'Foreign session read crews'; END IF;
 PERFORM set_config('test.session',gen_random_uuid()::text,true);
 IF crew_fixture.call_rpc('create',NULL,NULL,NULL,'Bad') IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Unknown session created a crew'; END IF;
END
$validation$;
ROLLBACK TO validation;

DO $initial$
DECLARE denied jsonb:=current_setting('test.denied')::jsonb; empty_view jsonb:=current_setting('test.empty')::jsonb;
 crew jsonb; pending jsonb; joined jsonb; next_crew jsonb;
 ab uuid:=crew_fixture.link_pair(1,2); ac uuid:=crew_fixture.link_pair(1,3); bc uuid;
BEGIN
 PERFORM crew_fixture.login(1);
 crew:=crew_fixture.call_rpc('create',NULL,NULL,NULL,'Night Run')#>'{crews,0}';
 IF (crew->>'id') IS NULL OR (crew->>'revision') IS NULL
 OR (crew->>'id') !~ '^[a-f0-9-]{14}4[a-f0-9]{3}-[89ab][a-f0-9-]{16}$'
 OR (crew->>'revision') !~ '^[a-f0-9-]{14}4[a-f0-9]{3}-[89ab][a-f0-9-]{16}$'
 THEN RAISE EXCEPTION 'Missing crew or UUIDv4'; END IF;
 PERFORM crew_fixture.expect_view(1,crew,'owner','{}','{}');
 IF crew_fixture.call_rpc('invite',crew,4,gen_random_uuid()) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('invite',crew,2,gen_random_uuid()) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('invite',crew,2,NULL) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('invite',crew,1,ab) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('invite',crew,2,ab,'extra') IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Invalid or unconfirmed invitation'; END IF;
 pending:=crew_fixture.call_rpc('invite',crew,2,ab)#>'{crews,0}';
 IF pending->'revision' IS NOT DISTINCT FROM crew->'revision'
 OR crew_fixture.call_rpc('disband',crew) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('invite',pending,2,ab) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('invite',pending,3,ac) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Stale revision, duplicate or missing guest contact accepted'; END IF;
 PERFORM crew_fixture.expect_view(1,pending,'owner','{}','{2}');
 PERFORM crew_fixture.expect_view(2,pending,'invited','{}','{}');
 IF crew_fixture.call_rpc('leave',pending) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('disband',pending) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Invitee exceeded permissions'; END IF;
 joined:=crew_fixture.call_rpc('accept',pending)#>'{crews,0}';
 IF joined->>'title' IS DISTINCT FROM 'Night Run' OR joined->'revision' IS NOT DISTINCT FROM pending->'revision'
 OR crew_fixture.call_rpc('accept',pending) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('decline',joined) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Stale or repeated acceptance'; END IF;
 bc:=crew_fixture.link_pair(2,3);
 PERFORM crew_fixture.login(1);
 next_crew:=crew_fixture.call_rpc('invite',joined,3,ac)#>'{crews,0}';
 PERFORM crew_fixture.expect_view(1,next_crew,'owner','{2}','{3}');
 PERFORM crew_fixture.expect_view(2,next_crew,'member','{2}','{}');
 IF crew_fixture.call_rpc('remove',next_crew,3) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('disband',next_crew) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('invite',next_crew,3,bc) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Member exceeded permissions'; END IF;
 PERFORM crew_fixture.expect_view(3,next_crew,'invited','{}','{}');
 PERFORM crew_fixture.login(4);
 IF crew_fixture.call_rpc() IS DISTINCT FROM empty_view
 OR crew_fixture.call_rpc('accept',next_crew) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('remove',next_crew,2) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Stranger saw private crew'; END IF;
 PERFORM set_config('test.crew',next_crew::text,true);
 PERFORM set_config('test.ab',ab::text,true);
 PERFORM set_config('test.ac',ac::text,true);
 PERFORM set_config('test.bc',bc::text,true);
END
$initial$;
RESET ROLE;

SAVEPOINT session_expiry;
UPDATE auth.sessions SET not_after=clock_timestamp()-interval '1 second' WHERE user_id=crew_fixture.uid(3);
SET LOCAL ROLE authenticated;
DO $expired$
BEGIN
 PERFORM crew_fixture.login(3);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.denied')::jsonb
 OR crew_fixture.call_rpc('accept',current_setting('test.crew')::jsonb) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Expired session saw crew or accepted invitation'; END IF;
END
$expired$;
ROLLBACK TO session_expiry;
-- Simulate a deadline crossing during a write. Both changes must roll back.
SAVEPOINT during_write;
CREATE FUNCTION crew_fixture.expire_login() RETURNS trigger LANGUAGE plpgsql AS $expire$
BEGIN
 UPDATE auth.sessions SET not_after=clock_timestamp()-interval '1 second' WHERE user_id=NEW.owner_id;
 RETURN NULL;
END
$expire$;
CREATE TRIGGER expire_login AFTER INSERT ON runnit_private.rival_crews
 FOR EACH ROW EXECUTE FUNCTION crew_fixture.expire_login();
SET LOCAL ROLE authenticated;
DO $late$
BEGIN
 PERFORM crew_fixture.login(1);
 IF crew_fixture.call_rpc('create',NULL,NULL,NULL,'Expired') IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Expired mutation acknowledged'; END IF;
 PERFORM crew_fixture.expect_view(1,current_setting('test.crew')::jsonb,'owner','{2}','{3}');
END
$late$;
RESET ROLE;
DO $undo$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_crews)<>1 OR EXISTS(SELECT FROM auth.sessions WHERE not_after IS NOT NULL)
 THEN RAISE EXCEPTION 'Denied mutation was committed'; END IF;
END
$undo$;
ROLLBACK TO during_write;

SAVEPOINT no_evidence;
UPDATE public.duel_results SET created_at=clock_timestamp()+interval '1 day'
 WHERE duel_id=(SELECT id FROM public.duels WHERE host_user_id=crew_fixture.uid(2) AND challenger_user_id=crew_fixture.uid(3));
SET LOCAL ROLE authenticated;
DO $evidence$
BEGIN
 PERFORM crew_fixture.login(3);
 IF crew_fixture.call_rpc('accept',current_setting('test.crew')::jsonb) IS DISTINCT FROM current_setting('test.denied')::jsonb
 OR crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Missing guest duel evidence ignored'; END IF;
END
$evidence$;
ROLLBACK TO no_evidence;

SAVEPOINT declined;
SET LOCAL ROLE authenticated;
DO $decline$
DECLARE crew jsonb:=current_setting('test.crew')::jsonb; updated jsonb;
 empty_view jsonb:=current_setting('test.empty')::jsonb; denied jsonb:=current_setting('test.denied')::jsonb;
BEGIN
 PERFORM crew_fixture.login(3);
 IF crew_fixture.call_rpc('decline',crew) IS DISTINCT FROM empty_view THEN RAISE EXCEPTION 'Decline failed'; END IF;
 PERFORM crew_fixture.login(1);
 updated:=crew_fixture.call_rpc()#>'{crews,0}';
 IF updated->'revision' IS NOT DISTINCT FROM crew->'revision'
 OR crew_fixture.call_rpc('invite',crew,3,current_setting('test.ac')::uuid) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Decline did not fence stale invitation'; END IF;
 IF crew_fixture.call_rpc('invite',updated,3,current_setting('test.ac')::uuid) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Decline allowed immediate re-invite'; END IF;
 PERFORM crew_fixture.repeat_denied(3,current_setting('test.ac')::uuid);
 -- Another owner is unaffected.
 PERFORM crew_fixture.login(2);
 SELECT team INTO STRICT crew FROM jsonb_array_elements(
   crew_fixture.call_rpc('create',NULL,NULL,NULL,'Separate')->'crews') t(team)
   WHERE team->>'title'='Separate';
 IF crew_fixture.call_rpc('invite',crew,3,current_setting('test.bc')::uuid)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Cooldown restricted another owner'; END IF;
END
$decline$;
RESET ROLE;
DO $duration$
BEGIN
 IF (SELECT count(*) FROM runnit_private.rival_crew_cooldowns)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.rival_crew_cooldowns
    WHERE owner_id=crew_fixture.uid(1) AND guest_id=crew_fixture.uid(3)
      AND until_at BETWEEN clock_timestamp()+interval '23 hours 59 minutes' AND clock_timestamp()+interval '24 hours')
 THEN RAISE EXCEPTION 'Unexpected cooldown duration or scope'; END IF;
END
$duration$;
UPDATE runnit_private.rival_crew_cooldowns SET until_at=clock_timestamp()-interval '1 minute';
SET LOCAL ROLE authenticated;
DO $again$
DECLARE crew jsonb;
BEGIN
 PERFORM crew_fixture.login(1);
 crew:=crew_fixture.call_rpc()#>'{crews,0}';
 IF crew_fixture.call_rpc('invite',crew,3,current_setting('test.ac')::uuid)->>'ok' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'Expired cooldown still restricted invitations'; END IF;
END
$again$;
RESET ROLE;
DO $cleanup$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crew_cooldowns) THEN RAISE EXCEPTION 'Expired cooldown retained'; END IF;
END
$cleanup$;
ROLLBACK TO declined;

SAVEPOINT individual_actions;
SET LOCAL ROLE authenticated;
DO $actions$
DECLARE crew jsonb:=current_setting('test.crew')::jsonb; updated jsonb;
 empty_view jsonb:=current_setting('test.empty')::jsonb; denied jsonb:=current_setting('test.denied')::jsonb;
BEGIN
 PERFORM crew_fixture.repeat_denied(3,current_setting('test.ac')::uuid);
 IF crew_fixture.call_rpc('remove',crew,3,current_setting('test.ac')::uuid) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('remove',crew,4) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('remove',crew,1) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Invalid removal accepted'; END IF;
 updated:=crew_fixture.call_rpc('remove',crew,3)#>'{crews,0}';
 PERFORM crew_fixture.repeat_denied(3,current_setting('test.ac')::uuid);
 PERFORM crew_fixture.expect_view(1,updated,'owner','{2}','{}');
 PERFORM crew_fixture.login(3);
 IF crew_fixture.call_rpc('accept',crew) IS DISTINCT FROM denied OR crew_fixture.call_rpc() IS DISTINCT FROM empty_view
 THEN RAISE EXCEPTION 'Withdrawn invitation usable'; END IF;
 PERFORM crew_fixture.login(2);
 IF crew_fixture.call_rpc('leave',updated) IS DISTINCT FROM empty_view THEN RAISE EXCEPTION 'Leave failed'; END IF;
 PERFORM crew_fixture.repeat_denied(2,current_setting('test.ab')::uuid);
 PERFORM crew_fixture.login(1);
 crew:=crew_fixture.call_rpc()#>'{crews,0}';
 PERFORM crew_fixture.expect_view(1,crew,'owner','{}','{}');
 IF crew_fixture.call_rpc('disband',updated) IS DISTINCT FROM denied
 OR crew_fixture.call_rpc('leave',crew) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Owner role or revision mismatch'; END IF;
 IF crew_fixture.call_rpc('disband',crew) IS DISTINCT FROM empty_view THEN RAISE EXCEPTION 'Disband failed'; END IF;
END
$actions$;
ROLLBACK TO individual_actions;

SAVEPOINT owner_stop;
SET LOCAL ROLE authenticated;
DO $stop$
DECLARE crew jsonb:=current_setting('test.crew')::jsonb; updated jsonb;
BEGIN
 PERFORM crew_fixture.login(1);
 PERFORM public.rival_contacts(auth.uid(),'remove',crew_fixture.uid(3),current_setting('test.ac')::uuid);
 updated:=crew_fixture.call_rpc()#>'{crews,0}';
 IF updated->'revision' IS NOT DISTINCT FROM crew->'revision' THEN RAISE EXCEPTION 'Contact removal kept revision'; END IF;
 PERFORM crew_fixture.expect_view(1,updated,'owner','{2}','{}');
 PERFORM crew_fixture.login(3);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR crew_fixture.call_rpc('accept',crew) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Removed contact kept invitation'; END IF;
END
$stop$;
ROLLBACK TO owner_stop;

-- Prior to acceptance, C cannot see the title or B's identity. A contact
-- stop by C retires only the invitation. B keeps the existing membership.
SAVEPOINT pending_stop;
SET LOCAL ROLE authenticated;
DO $pending$
DECLARE crew jsonb:=current_setting('test.crew')::jsonb; remaining jsonb; invite jsonb;
BEGIN
 PERFORM crew_fixture.expect_view(3,crew,'invited','{}','{}');
 invite:=crew_fixture.call_rpc()#>'{crews,0}';
 IF invite->>'title' IS DISTINCT FROM 'Private Crew' OR invite::text LIKE '%Night Run%'
 THEN RAISE EXCEPTION 'Invitation exposed owner-written text'; END IF;
 PERFORM public.rival_contacts(auth.uid(),'block',crew_fixture.uid(2),current_setting('test.bc')::uuid);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 OR crew_fixture.call_rpc('accept',invite) IS DISTINCT FROM current_setting('test.denied')::jsonb
 THEN RAISE EXCEPTION 'Stopped guest retained the invitation'; END IF;
 PERFORM crew_fixture.login(2);
 remaining:=crew_fixture.call_rpc()#>'{crews,0}';
 IF remaining->'revision' IS NOT DISTINCT FROM crew->'revision'
 THEN RAISE EXCEPTION 'Invitation loss kept a stale revision'; END IF;
 PERFORM crew_fixture.expect_view(2,remaining,'member','{2}','{}');
 PERFORM crew_fixture.expect_view(1,remaining,'owner','{2}','{}');
END
$pending$;
ROLLBACK TO pending_stop;

-- Model the earlier state with two pending invitees. Neither may remain.
SAVEPOINT both_pending;
UPDATE runnit_private.rival_crew_guests SET joined=false WHERE user_id=crew_fixture.uid(2);
SET LOCAL ROLE authenticated;
DO $both$
DECLARE remaining jsonb;
BEGIN
 PERFORM crew_fixture.login(2);
 PERFORM public.rival_contacts(auth.uid(),'remove',crew_fixture.uid(3),current_setting('test.bc')::uuid);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'First pending invitation survived contact removal'; END IF;
 PERFORM crew_fixture.login(3);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Second pending invitation survived contact removal'; END IF;
 PERFORM crew_fixture.login(1);
 remaining:=crew_fixture.call_rpc()#>'{crews,0}';
 PERFORM crew_fixture.expect_view(1,remaining,'owner','{}','{}');
END
$both$;
ROLLBACK TO both_pending;

SAVEPOINT guest_stop;
SET LOCAL ROLE authenticated;
DO $blocked$
DECLARE crew jsonb:=current_setting('test.crew')::jsonb; joined jsonb; remaining jsonb;
BEGIN
 PERFORM crew_fixture.login(3);
 joined:=crew_fixture.call_rpc('accept',crew)#>'{crews,0}';
 PERFORM crew_fixture.expect_view(3,joined,'member','{2,3}','{}');
 PERFORM crew_fixture.expect_view(2,joined,'member','{2,3}','{}');
 PERFORM public.rival_contacts(auth.uid(),'block',crew_fixture.uid(3),current_setting('test.bc')::uuid);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Blocking guest kept membership'; END IF;
 PERFORM crew_fixture.login(3);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Blocked guest kept membership'; END IF;
 PERFORM crew_fixture.login(1);
 remaining:=crew_fixture.call_rpc()#>'{crews,0}';
 IF remaining->'revision' IS NOT DISTINCT FROM joined->'revision' THEN RAISE EXCEPTION 'Block did not fence roster'; END IF;
 PERFORM crew_fixture.expect_view(1,remaining,'owner','{}','{}');
END
$blocked$;
ROLLBACK TO guest_stop;

SAVEPOINT kick_member;
SET LOCAL ROLE authenticated;
DO $kick$
DECLARE crew jsonb:=current_setting('test.crew')::jsonb; updated jsonb;
BEGIN
 PERFORM crew_fixture.login(1);
 updated:=crew_fixture.call_rpc('remove',crew,2)#>'{crews,0}';
 PERFORM crew_fixture.repeat_denied(2,current_setting('test.ab')::uuid);
 PERFORM crew_fixture.expect_view(1,updated,'owner','{}','{3}');
 PERFORM crew_fixture.login(2);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Removed member retained access'; END IF;
 PERFORM crew_fixture.login(1);
 IF crew_fixture.call_rpc('disband',updated) IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Disband with invitation failed'; END IF;
 PERFORM crew_fixture.repeat_denied(3,current_setting('test.ac')::uuid);
 PERFORM crew_fixture.login(3);
 IF crew_fixture.call_rpc() IS DISTINCT FROM current_setting('test.empty')::jsonb
 THEN RAISE EXCEPTION 'Disband retained an invitation'; END IF;
END
$kick$;
RESET ROLE;
DELETE FROM auth.users WHERE id=crew_fixture.uid(3);
DO $cooldown_erase$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crew_cooldowns WHERE guest_id=crew_fixture.uid(3))
 OR (SELECT count(*) FROM runnit_private.rival_crew_cooldowns)<>1
 THEN RAISE EXCEPTION 'Cooldown did not follow guest erasure'; END IF;
END
$cooldown_erase$;
DELETE FROM auth.users WHERE id=crew_fixture.uid(1);
DO $owner_erase$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crew_cooldowns) THEN RAISE EXCEPTION 'Owner cooldown survived erasure'; END IF;
END
$owner_erase$;
ROLLBACK TO kick_member;

SAVEPOINT account_limit;
SET LOCAL ROLE authenticated;
DO $limit$
DECLARE denied jsonb:=current_setting('test.denied')::jsonb; owned jsonb; response jsonb;
BEGIN
 PERFORM crew_fixture.login(3);
 FOR i IN 1..7 LOOP
  response:=crew_fixture.call_rpc('create',NULL,NULL,NULL,'Team '||i);
  IF jsonb_array_length(response->'crews') IS DISTINCT FROM i+1 THEN RAISE EXCEPTION 'Early account limit'; END IF;
 END LOOP;
 IF crew_fixture.call_rpc('create',NULL,NULL,NULL,'Ninth') IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Invitation not counted against account limit'; END IF;
 PERFORM crew_fixture.login(2);
 SELECT team INTO STRICT owned FROM jsonb_array_elements(
   crew_fixture.call_rpc('create',NULL,NULL,NULL,'Guest Team')->'crews') t(team) WHERE team->>'role'='owner';
 IF crew_fixture.call_rpc('invite',owned,3,current_setting('test.bc')::uuid) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Cross-owner invitation exceeded account limit'; END IF;
END
$limit$;
ROLLBACK TO account_limit;

SAVEPOINT crew_limit;
-- Synthetic clique for the capacity boundary. All 78 pairs have genuine
-- completed fixture results. The smaller role tests used the real contact RPC.
WITH pairs AS MATERIALIZED (
 SELECT host_user_id AS lo,challenger_user_id AS hi,gen_random_uuid() AS version FROM public.duels
)
INSERT INTO runnit_private.rival_contacts(lo,hi,revision_lo,revision_hi,accepted,stopped_lo,stopped_hi)
 SELECT lo,hi,version,version,true,false,false FROM pairs ON CONFLICT(lo,hi) DO NOTHING;
SET LOCAL ROLE authenticated;
DO $capacity$
DECLARE crew jsonb:=current_setting('test.crew')::jsonb; version uuid; contacts jsonb;
BEGIN
 PERFORM crew_fixture.login(1);
 contacts:=public.rival_contacts(auth.uid(),'list',NULL,NULL)->'contacts';
 FOR i IN 4..13 LOOP
  SELECT (item->>'version')::uuid INTO STRICT version FROM jsonb_array_elements(contacts) t(item)
   WHERE item->>'id'=crew_fixture.uid(i)::text AND item->>'state'='accepted';
  IF i=13 THEN
   IF crew_fixture.call_rpc('invite',crew,i,version) IS DISTINCT FROM current_setting('test.denied')::jsonb
   THEN RAISE EXCEPTION 'Thirteenth participant admitted'; END IF;
  ELSE
   crew:=crew_fixture.call_rpc('invite',crew,i,version)#>'{crews,0}';
   IF jsonb_array_length(crew->'members') IS DISTINCT FROM i THEN RAISE EXCEPTION 'Early crew limit'; END IF;
  END IF;
 END LOOP;
 PERFORM crew_fixture.expect_view(12,crew,'invited','{}','{}');
 PERFORM crew_fixture.expect_view(2,crew,'member','{2}','{}');
END
$capacity$;
ROLLBACK TO crew_limit;

-- Cascading account erasure rotates the surviving crew but leaves the
-- unrelated guest intact. Deleting the owner removes all crew data.
DELETE FROM auth.users WHERE id=crew_fixture.uid(2);
SET LOCAL ROLE authenticated;
DO $erasure$
DECLARE crew jsonb;
BEGIN
 PERFORM crew_fixture.login(1);
 crew:=crew_fixture.call_rpc()#>'{crews,0}';
 IF crew->'revision' IS NOT DISTINCT FROM current_setting('test.crew')::jsonb->'revision'
 THEN RAISE EXCEPTION 'Guest erasure kept revision'; END IF;
 PERFORM crew_fixture.expect_view(1,crew,'owner','{}','{3}');
 PERFORM crew_fixture.expect_view(3,crew,'invited','{}','{}');
END
$erasure$;
RESET ROLE;
DELETE FROM auth.users WHERE id=crew_fixture.uid(1);
DO $gone$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.rival_crews) OR EXISTS(SELECT FROM runnit_private.rival_crew_guests)
 OR EXISTS(SELECT FROM runnit_private.route_training_slots) OR EXISTS(SELECT FROM public.duels WHERE status<>'completed')
 THEN RAISE EXCEPTION 'Orphaned crew data or unintended race'; END IF;
END
$gone$;
ROLLBACK;
\echo [rival-crews] private roles, revision checks, capacity, stops, sessions and erasure passed
