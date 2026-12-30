-- Only inside test_rival_crew_messages.sql. No permanent installation.
SAVEPOINT receipt_fixture;
\ir rival_chat_receipts.sql
DO $guard$
DECLARE role_name text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','service_role','authenticated'] LOOP
  IF has_table_privilege(role_name,'runnit_private.chat_receipts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  OR has_function_privilege(role_name,'runnit_private.address_chat_message()','EXECUTE')
  OR has_function_privilege(role_name,'public.rival_chat_receipts(uuid,uuid,uuid,uuid,bigint[],bigint[],bigint[])','EXECUTE')<>(role_name='authenticated')
  OR has_function_privilege(role_name,'public.rival_crew_inbox(uuid,text,uuid[])','EXECUTE')<>(role_name='authenticated')
  THEN RAISE EXCEPTION 'Unexpected grants'; END IF;
 END LOOP;
END
$guard$;
SELECT set_config('test.direct',revision_lo::text,true) FROM runnit_private.rival_contacts
 WHERE lo=current_setting('test.a')::uuid AND hi=current_setting('test.b')::uuid;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
 a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
 team uuid:=current_setting('test.crew')::uuid; rev uuid:=current_setting('test.rev')::uuid;
 direct uuid:=current_setting('test.direct')::uuid; fresh uuid;
 packet jsonb; ticket uuid; rejected constant jsonb:='{"ok":false}';
BEGIN
 PERFORM crew_chat_fixture.login('a');
 IF crew_chat_fixture.chat('send',gen_random_uuid(),'Test A')#>>'{messages,0,id}' IS DISTINCT FROM '1'
 OR public.rival_messages(a,'send',b,direct,gen_random_uuid(),'Test B',NULL)#>>'{messages,0,id}' IS DISTINCT FROM '1'
 THEN RAISE EXCEPTION 'Expected two isolated sends'; END IF;
 PERFORM crew_chat_fixture.login('c');
 IF public.rival_crew_inbox(auth.uid(),'list','{}') IS DISTINCT FROM '{"ok":true,"crews":[],"delivery":[]}'::jsonb
 OR public.rival_chat_receipts(auth.uid(),NULL,team,rev,'{1}','{1}','{}')<>rejected
 THEN RAISE EXCEPTION 'Invitee saw private data'; END IF;
 fresh:=(public.rival_crews(auth.uid(),'accept',team,rev,NULL,NULL,NULL)#>>'{crews,0,revision}')::uuid;
 IF fresh IS NULL OR fresh=rev THEN RAISE EXCEPTION 'Join failed'; END IF;
 PERFORM set_config('test.rev',fresh::text,true);
 IF public.rival_crew_inbox(auth.uid(),'list','{}') IS DISTINCT FROM '{"ok":true,"crews":[],"delivery":[]}'::jsonb
 THEN RAISE EXCEPTION 'History became unread on join'; END IF;
 PERFORM crew_chat_fixture.login('a');
 IF crew_chat_fixture.chat('send',gen_random_uuid(),'Test C')#>>'{messages,0,id}' IS DISTINCT FROM '2'
 THEN RAISE EXCEPTION 'Expected 2nd crew post'; END IF;
 PERFORM crew_chat_fixture.login('b');
 packet:=public.rival_crew_inbox(b,'list','{}');
 IF packet#>>'{crews,0,unread}' IS DISTINCT FROM '2' OR jsonb_array_length(packet->'delivery')<>3
 OR packet::text LIKE '%Test %' OR public.rival_crew_inbox(a,'list','{}')<>rejected
 OR public.rival_chat_receipts(b,NULL,team,rev,'{1}','{1}','{}')<>rejected
 OR public.rival_chat_receipts(b,a,direct::uuid,direct,'{1}','{}','{}')<>rejected
 OR public.rival_chat_receipts(b,a,NULL,direct,'{}','{1}','{}')<>rejected
 THEN RAISE EXCEPTION 'Bad membership or mailbox'; END IF;
 ticket:=(packet#>>'{delivery,0}')::uuid;
 PERFORM crew_chat_fixture.login('a');
 PERFORM public.rival_crew_inbox(a,'delivered',ARRAY[ticket]);
 IF public.rival_chat_receipts(a,b,NULL,direct,'{}','{}','{1}')#>'{statuses,0}' IS DISTINCT FROM
  '{"id":1,"total":1,"delivered":0,"read":0}'::jsonb
 OR public.rival_chat_receipts(a,NULL,team,fresh,'{}','{}','{1,2}')->'statuses' IS DISTINCT FROM
  '[{"id":1,"total":1,"delivered":0,"read":0},{"id":2,"total":2,"delivered":0,"read":0}]'::jsonb
 THEN RAISE EXCEPTION 'Directory request or foreign token advanced a receipt'; END IF;
 PERFORM crew_chat_fixture.login('b');
 PERFORM public.rival_crew_inbox(b,'delivered',ARRAY(SELECT jsonb_array_elements_text(packet->'delivery')::uuid));
 IF public.rival_crew_inbox(b,'list','{}')#>>'{crews,0,unread}' IS DISTINCT FROM '2'
 THEN RAISE EXCEPTION 'Delivery changed unread count'; END IF;
 PERFORM public.rival_chat_receipts(b,NULL,team,fresh,'{1,2}','{2}','{}');
 IF public.rival_crew_inbox(b,'list','{}')#>>'{crews,0,unread}' IS DISTINCT FROM '1'
 OR public.rival_chat_receipts(b,NULL,team,fresh,'{}','{}','{1,2}')->'statuses'<>'[]'::jsonb
 THEN RAISE EXCEPTION 'Hidden message read or someone else’s statuses disclosed'; END IF;
 PERFORM crew_chat_fixture.login('a');
 IF public.rival_chat_receipts(a,b,NULL,direct,'{}','{}','{1}')#>'{statuses,0}' IS DISTINCT FROM
  '{"id":1,"total":1,"delivered":1,"read":0}'::jsonb
 OR public.rival_chat_receipts(a,NULL,team,fresh,'{}','{}','{2}')#>'{statuses,0}' IS DISTINCT FROM
  '{"id":2,"total":2,"delivered":1,"read":1}'::jsonb
 THEN RAISE EXCEPTION 'Partial confirmation lost'; END IF;
 PERFORM crew_chat_fixture.login('b');
 PERFORM public.rival_chat_receipts(b,a,NULL,direct,'{1}','{1}','{}');
 PERFORM crew_chat_fixture.login('c');
 PERFORM public.rival_chat_receipts(auth.uid(),NULL,team,fresh,'{2}','{}','{}');
 PERFORM crew_chat_fixture.login('a');
 IF public.rival_chat_receipts(a,b,NULL,direct,'{}','{}','{1}')#>>'{statuses,0,read}' IS DISTINCT FROM '1'
 OR public.rival_chat_receipts(a,NULL,team,fresh,'{}','{}','{2}')#>'{statuses,0}' IS DISTINCT FROM
  '{"id":2,"total":2,"delivered":2,"read":1}'::jsonb
 THEN RAISE EXCEPTION 'All delivered is not all read'; END IF;
 PERFORM crew_chat_fixture.login('c');
 PERFORM public.rival_chat_receipts(auth.uid(),NULL,team,fresh,'{2}','{2}','{}');
 PERFORM public.rival_chat_receipts(auth.uid(),NULL,team,fresh,'{2}','{}','{}');
 PERFORM crew_chat_fixture.login('a');
 IF public.rival_chat_receipts(a,NULL,team,fresh,'{}','{}','{2}')#>'{statuses,0}' IS DISTINCT FROM
  '{"id":2,"total":2,"delivered":2,"read":2}'::jsonb
 THEN RAISE EXCEPTION 'Read confirmation lost'; END IF;
END
$test$;
RESET ROLE;
DELETE FROM runnit_private.rival_crew_guests WHERE user_id=current_setting('test.c')::uuid;
DELETE FROM runnit_private.rival_contacts;
DO $cleanup$
BEGIN
 IF EXISTS(SELECT FROM runnit_private.chat_receipts WHERE recipient=current_setting('test.c')::uuid OR crew_id IS NULL)
 THEN RAISE EXCEPTION 'Orphaned receipts'; END IF;
END
$cleanup$;
ROLLBACK TO receipt_fixture;
