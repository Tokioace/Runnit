-- CI only. Commit one synthetic appointment on the disposable, restarted
-- 951 copy. On a fresh connection after another restart, exercise both
-- cancellation and admission from that same appointment, then roll back.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL test.save=:'save';
DO $guard$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR (SELECT count(*) FROM auth.users)<>2 OR (SELECT count(*) FROM auth.sessions)<>2
 OR (SELECT count(*) FROM public.users)<>2 OR (SELECT count(*) FROM public.duels)<>2
 OR (SELECT count(*) FROM public.duel_results)<>4 OR (SELECT count(*) FROM public.ghost_run_sessions)<>2
 OR NOT EXISTS(SELECT FROM public.duels WHERE status='completed' AND target_distance_m=60)
 OR current_setting('test.save') NOT IN ('true','false')
 THEN RAISE EXCEPTION 'Expected the isolated restored 60 m race'; END IF;
END
$guard$;

SET LOCAL SESSION AUTHORIZATION authenticator;
SET LOCAL ROLE authenticated;
SET LOCAL request.headers='{"x-client-info":"runnit/sprint-60-v1"}';
SET LOCAL test.actor='00000000-0000-4000-8000-000000000071';
SET LOCAL test.session='10000000-0000-4000-8000-000000000071';
DO $appointment$
DECLARE
 a constant uuid:=auth.uid();
 b constant uuid:='00000000-0000-4000-8000-000000000072';
 login_a constant text:=current_setting('test.session');
 login_b constant text:='10000000-0000-4000-8000-000000000072';
 pid constant uuid:='30000000-0000-4000-8000-000000000060';
 no_plan constant jsonb:='{"ok":true,"plan":null}';
 no_entries constant jsonb:='{"ok":true,"entries":[]}';
 denied constant jsonb:='{"ok":false,"state":"denied","generation":null,"ttl_ms":0,"duel_id":null}';
 contact uuid; revision uuid; chosen bigint; entry jsonb; plan jsonb; result jsonb; match_id uuid;
BEGIN
 IF current_setting('test.save')='true' THEN
  contact:=(public.rival_contacts(a,'request',b,NULL)#>>'{contacts,0,version}')::uuid;
  PERFORM set_config('test.actor',b::text,true),set_config('test.session',login_b,true);
  contact:=(public.rival_contacts(b,'accept',a,contact)#>>'{contacts,0,version}')::uuid;
  PERFORM set_config('test.actor',a::text,true),set_config('test.session',login_a,true);
  chosen:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint+300000;
  IF public.rival_duel_plans(a,'propose',b,contact,pid,NULL,75,ARRAY[chosen],NULL)
      IS DISTINCT FROM '{"ok":false,"plan":null}'::jsonb
  THEN RAISE EXCEPTION 'Retired appointment target accepted'; END IF;
  revision:=(public.rival_duel_plans(a,'propose',b,contact,pid,NULL,60,ARRAY[chosen],NULL)#>>'{plan,revision}')::uuid;
  PERFORM set_config('test.actor',b::text,true),set_config('test.session',login_b,true);
  result:=public.rival_duel_plans(b,'accept',a,contact,pid,revision,NULL,NULL,chosen);
  IF (result#>>'{plan,slot}')::bigint IS DISTINCT FROM chosen
    OR public.rival_duel_plans(b,'accept',a,contact,pid,revision,NULL,NULL,chosen) IS DISTINCT FROM result
  THEN RAISE EXCEPTION 'Lost rematch acceptance or duplicate receipt'; END IF;
  PERFORM set_config('test.actor',a::text,true),set_config('test.session',login_a,true);
 END IF;

 entry:=public.rival_calendar(a)#>'{entries,0}';
 plan:=entry->'plan';
 contact:=(entry->>'version')::uuid;
 revision:=(plan->>'revision')::uuid;
 chosen:=(plan->>'slot')::bigint;
 IF contact IS NULL OR revision IS NULL OR chosen IS NULL
 OR plan IS DISTINCT FROM jsonb_build_object('id',pid,'revision',revision,'host_id',a,
    'distance',60,'slots',ARRAY[chosen],'slot',chosen)
 OR public.rival_calendar(a) IS DISTINCT FROM jsonb_build_object('ok',true,'entries',
    jsonb_build_array(jsonb_build_object('peer_id',b,'version',contact,'plan',plan)))
 THEN RAISE EXCEPTION 'Incomplete host calendar'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 IF public.rival_calendar(b) IS DISTINCT FROM '{"ok":false}'::jsonb
 THEN RAISE EXCEPTION 'Previous account session read another calendar'; END IF;
 PERFORM set_config('test.session',login_b,true);
 IF public.rival_calendar(b) IS DISTINCT FROM jsonb_build_object('ok',true,'entries',
    jsonb_build_array(jsonb_build_object('peer_id',a,'version',contact,'plan',plan)))
 THEN RAISE EXCEPTION 'Guest calendar disagrees'; END IF;
 PERFORM set_config('test.receipt',encode(sha256(convert_to(entry::text,'UTF8')),'hex'),true);
 IF current_setting('test.save')='true' THEN RETURN; END IF;

 -- Explore a cancellation on the restored plan. Roll back only this branch
 -- using a dedicated exception code, never catching an assertion failure.
 BEGIN
  PERFORM set_config('test.actor',a::text,true),set_config('test.session',login_a,true);
  IF public.rival_duel_plans(a,'cancel',b,contact,pid,revision,NULL,NULL,NULL) IS DISTINCT FROM no_plan
  THEN RAISE EXCEPTION 'Host could not cancel the rematch'; END IF;
  PERFORM set_config('test.actor',b::text,true),set_config('test.session',login_b,true);
  IF public.rival_duel_start(b,'probe',a,contact,pid,revision,NULL,NULL) IS DISTINCT FROM denied
  OR public.rival_duel_start(b,'arrive',a,contact,pid,revision,gen_random_uuid(),1) IS DISTINCT FROM denied
  OR public.rival_duel_plans(b,'list',a,contact,NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM no_plan
  OR public.rival_calendar(b) IS DISTINCT FROM no_entries
  THEN RAISE EXCEPTION 'Stale check-in survived cancellation'; END IF;
  RAISE EXCEPTION USING ERRCODE='RN507';
 EXCEPTION WHEN SQLSTATE 'RN507' THEN NULL; END;

 PERFORM set_config('request.headers','{"x-client-info":"supabase-js-web/legacy"}',true);
 IF public.rival_duel_start(b,'arrive',a,contact,pid,revision,gen_random_uuid(),1) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Legacy client entered a 60 m rematch'; END IF;
 PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
 result:=public.rival_duel_start(b,'arrive',a,contact,pid,revision,gen_random_uuid(),1);
 IF result->>'state' IS DISTINCT FROM 'waiting' THEN RAISE EXCEPTION 'Guest check-in failed'; END IF;
 PERFORM set_config('test.actor',a::text,true),set_config('test.session',login_a,true);
 result:=public.rival_duel_start(a,'arrive',b,contact,pid,revision,gen_random_uuid(),1);
 match_id:=(result->>'duel_id')::uuid;
 IF match_id IS NULL OR result->>'state' IS DISTINCT FROM 'matched'
 OR public.rival_calendar(a) IS DISTINCT FROM no_entries
 OR NOT EXISTS(SELECT FROM public.duels WHERE id=match_id AND host_user_id=a AND challenger_user_id=b
    AND target_distance_m=60 AND status='matched' AND start_at IS NULL AND location IS NULL)
 THEN RAISE EXCEPTION 'Expected an unstarted private 60 m rematch'; END IF;
 PERFORM set_config('test.actor',b::text,true),set_config('test.session',login_b,true);
 IF public.rival_duel_start(b,'probe',a,contact,pid,revision,NULL,NULL) IS DISTINCT FROM result
 OR public.rival_calendar(b) IS DISTINCT FROM no_entries
 THEN RAISE EXCEPTION 'Guest could not recover the same rematch'; END IF;
END
$appointment$;
SELECT current_setting('test.receipt');
\if :save
COMMIT;
\else
ROLLBACK;
\endif
