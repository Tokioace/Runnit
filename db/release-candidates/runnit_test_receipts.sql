-- RUNNIT-TEST only. Consolidated reference for QA104 and QA106, not a forward migration.
-- Requires the original isolated fixture. Never reapply to the configured project.
-- Test identities are created and removed in a rolled-back subtransaction.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $testenv60$
BEGIN
 IF current_user<>'postgres' OR (SELECT count(*) FROM auth.users)<>2
 OR (SELECT count(*) FROM auth.users WHERE email IN ('runnit-test-a@example.com','runnit-test-b@example.com') AND email_confirmed_at IS NOT NULL)<>2
 OR (SELECT count(*) FROM public.users)<>2 OR EXISTS (SELECT FROM public.duels)
 OR EXISTS(SELECT FROM public.duel_results) OR (SELECT count(*) FROM public.ghost_run_sessions)<>3
 OR (SELECT count(*) FROM public.private_courses)<>1 OR EXISTS(SELECT FROM auth.sessions)
 OR (SELECT count(*) FROM runnit_private.course_keys)<>2
 THEN RAISE EXCEPTION 'RUNNIT-TEST baseline mismatch'; END IF;
END
$testenv60$;
DO $base66$
BEGIN
 IF session_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR (SELECT count(*) FROM public.users p JOIN auth.users u ON p.id=u.id)<>2
 OR EXISTS(SELECT FROM public.users WHERE leaderboard_opt_in IS DISTINCT FROM false)
 OR EXISTS(SELECT FROM public.runner_ranking_regions) OR EXISTS(SELECT FROM runnit_private.route_training_slots)
 OR EXISTS(SELECT FROM runnit_private.rival_contacts) OR EXISTS(SELECT FROM public.ghost_runs)
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='on_auth_user_created' AND tgenabled='O')
 OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND NOT tgisinternal AND tgname<>'on_auth_user_created')
 OR (SELECT count(*) FROM public.runner_stats_preferences)<>2
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.duel_results'::regclass AND confrelid='public.duels'::regclass AND contype='f' AND convalidated AND confdeltype='c')
 THEN RAISE EXCEPTION 'Unexpected RUNNIT-TEST data or ownership'; END IF;
END
$base66$;
DO $test71$
BEGIN
 IF EXISTS(SELECT FROM public.archived_personal_duel_times) OR EXISTS(SELECT FROM runnit_private.duel_replays)
 OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private')
 OR EXISTS(SELECT FROM pg_namespace WHERE nspname='runnit_private' AND nspowner<>current_user::regrole)
 THEN RAISE EXCEPTION 'Unexpected private state'; END IF;
END
$test71$;
DO $guard$
BEGIN
 IF to_regnamespace('runnit_mail') IS NOT NULL OR to_regclass('public.account_deletion_requests') IS NOT NULL OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('runnit_test_receipt','runnit_test_erasure_gate','runnit_test_course_count')) OR EXISTS(SELECT FROM storage.objects) OR EXISTS(SELECT FROM cron.job WHERE jobname='runnit-test-expire-receipts') THEN RAISE EXCEPTION 'test project contract'; END IF;
END $guard$;
CREATE TABLE public.account_deletion_requests (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT (user_id, requested_at), INSERT (user_id)
  ON TABLE public.account_deletion_requests TO authenticated;
CREATE POLICY deletion_request_read_own ON public.account_deletion_requests
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY deletion_request_insert_own ON public.account_deletion_requests
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
-- No client UPDATE or DELETE. No privileged deletion RPC. An operator must
-- fulfill the request after verifying identity and all associated data.

CREATE POLICY runnit_live_session ON public.account_deletion_requests AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT runnit_session_private.has_live_session()))
  WITH CHECK ((SELECT runnit_session_private.has_live_session()));
REVOKE ALL ON public.account_deletion_requests FROM service_role;

CREATE POLICY runnit_disposable_only ON public.account_deletion_requests AS RESTRICTIVE FOR ALL TO authenticated
 USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'runnit_qa') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
 WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'runnit_qa') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');
DO $session_policy_contract$
DECLARE tab text;
BEGIN
 IF (SELECT pg_catalog.count(*) FROM pg_catalog.pg_roles
     WHERE rolname IN ('anon','authenticated') AND NOT rolsuper AND NOT rolbypassrls)<>2
 THEN RAISE EXCEPTION 'Client role can bypass session policies' USING ERRCODE='RNRLS'; END IF;
 FOREACH tab IN ARRAY ARRAY['users','duels','duel_results','ghost_runs','ghost_run_sessions',
  'runner_stats_preferences','account_deletion_requests','archived_personal_duel_times','runner_ranking_regions'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.'||tab) AND c.relrowsecurity)
     OR NOT EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=to_regclass('public.'||tab)
       AND p.polname='runnit_live_session' AND NOT p.polpermissive
       AND p.polcmd='*' AND p.polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
       AND regexp_replace(pg_get_expr(p.polqual,p.polrelid),'[[:space:]]','','g')
         ='(SELECTrunnit_session_private.has_live_session()AShas_live_session)'
       AND regexp_replace(pg_get_expr(p.polwithcheck,p.polrelid),'[[:space:]]','','g')
         ='(SELECTrunnit_session_private.has_live_session()AShas_live_session)')
  THEN RAISE EXCEPTION 'Installed session policy mismatch: %',tab; END IF;
 END LOOP;
END
$session_policy_contract$;


CREATE FUNCTION public.runnit_test_erasure_gate()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $gate$
 SELECT EXISTS (
  SELECT 1 FROM pg_constraint c
  WHERE c.conrelid='public.users'::regclass AND c.confrelid='auth.users'::regclass
    AND c.conname='runnit_profile_auth_identity_fk' AND c.contype='f'
    AND c.confdeltype='c' AND c.convalidated
 ) AND EXISTS (
  SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
  JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE t.tgrelid='public.users'::regclass AND t.tgname='runnit_guard_profile_erasure'
    AND t.tgenabled IN ('O','A') AND NOT t.tgisinternal
    AND n.nspname='runnit_private' AND p.proname='guard_profile_erasure'
 ) AND to_regclass('public.account_deletion_requests') IS NOT NULL
   AND to_regclass('public.archived_personal_duel_times') IS NOT NULL
   AND EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid=to_regclass('public.runner_ranking_regions')
     AND c.confrelid='public.users'::regclass AND c.contype='f' AND c.confdeltype='c' AND c.convalidated)
$gate$;
REVOKE ALL ON FUNCTION public.runnit_test_erasure_gate() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.runnit_test_erasure_gate() TO service_role;

GRANT SELECT (user_id, requested_at) ON public.account_deletion_requests TO service_role;
GRANT SELECT (id) ON public.users TO service_role;
GRANT SELECT (user_id) ON public.ghost_runs TO service_role;
GRANT SELECT (user_id) ON public.ghost_run_sessions TO service_role;
GRANT SELECT (user_id) ON public.duel_results TO service_role;
GRANT SELECT (user_id) ON public.runner_stats_preferences TO service_role;
GRANT SELECT (user_id) ON public.archived_personal_duel_times TO service_role;
GRANT SELECT (user_id) ON public.runner_ranking_regions TO service_role;
GRANT SELECT (id, host_user_id, challenger_user_id, status) ON public.duels TO service_role;
-- Keep private_courses inaccessible to service_role, including column grants.
CREATE SCHEMA runnit_mail;
REVOKE ALL ON SCHEMA runnit_mail FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA runnit_mail TO service_role;
CREATE TABLE runnit_mail.jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subject uuid UNIQUE, sid uuid, proof text, control_id uuid, control_host uuid, control_expires timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), touched_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 phase text NOT NULL DEFAULT 'prepared' CHECK(phase IN ('prepared','dispatching','accepted','simulated','review')),
 permit_until timestamptz,
 CHECK (permit_until IS NULL OR (phase='prepared' AND permit_until<=created_at+interval '15 minutes')),
 CHECK (CASE WHEN phase='prepared' THEN subject IS NOT NULL AND sid IS NOT NULL AND proof IS NOT NULL AND proof ~ '^[a-f0-9]{64}$' AND control_id IS NOT NULL AND control_host IS NOT NULL AND control_expires IS NOT NULL
 ELSE subject IS NULL AND sid IS NULL AND proof IS NULL AND control_id IS NULL AND control_host IS NULL AND control_expires IS NULL END)
);
ALTER TABLE runnit_mail.jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_mail.jobs FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX runnit_mail_created ON runnit_mail.jobs(created_at);

-- No grant on the queue itself. Only the server can call this state machine.
CREATE FUNCTION runnit_mail.advance(p_step text, p_user uuid, p_session uuid, p_proof text, p_duel uuid, p_job uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $flow$
DECLARE j runnit_mail.jobs; ctl public.duels; now_at timestamptz:=clock_timestamp(); permitted boolean;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'server only' USING ERRCODE='42501'; END IF;
 IF p_step IN ('accepted','review','simulated') THEN
   IF p_job IS NULL OR p_user IS NOT NULL OR p_session IS NOT NULL OR p_proof IS NOT NULL OR p_duel IS NOT NULL THEN RETURN '{"state":"blocked"}'; END IF;
   UPDATE runnit_mail.jobs SET phase=p_step,touched_at=now_at WHERE id=p_job AND phase='dispatching';
   IF FOUND THEN RETURN jsonb_build_object('state',p_step); END IF;
   RETURN '{"state":"blocked"}';
 END IF;
 IF p_user IS NULL OR p_session IS NULL OR p_duel IS NULL OR p_proof IS NULL OR p_proof !~ '^[a-f0-9]{64}$' OR p_job IS NOT NULL
 OR p_step IS NULL OR p_step NOT IN ('prepare','take') OR NOT public.runnit_test_erasure_gate() OR EXISTS(SELECT FROM storage.objects)
 THEN RETURN '{"state":"blocked"}'; END IF;
 SELECT * INTO ctl FROM public.duels WHERE id=p_duel AND host_user_id<>p_user AND challenger_user_id IS NULL AND status='open'
   AND expires_at>now_at+interval '30 seconds' FOR SHARE;
 IF NOT FOUND THEN RETURN '{"state":"blocked"}'; END IF;
 IF p_step='prepare' THEN
   PERFORM 1 FROM auth.users u JOIN public.account_deletion_requests r ON r.user_id=u.id
      JOIN public.users p ON p.id=u.id
      JOIN auth.sessions s ON s.user_id=u.id AND s.id=p_session
    WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS NOT TRUE AND u.deleted_at IS NULL
      AND u.raw_app_meta_data->>'runnit_qa' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      AND u.email='runnit-test-'||(u.raw_app_meta_data->>'runnit_qa')||'@example.com'
      AND r.requested_at BETWEEN now_at-interval '1 hour' AND now_at
      AND (s.not_after IS NULL OR s.not_after>now_at+interval '30 seconds')
      AND (SELECT count(*) FROM auth.identities i WHERE i.user_id=p_user)=1
      AND EXISTS(SELECT FROM auth.identities i WHERE i.user_id=p_user AND i.provider='email')
      AND NOT EXISTS(SELECT FROM public.duels d WHERE (d.challenger_user_id=p_user OR d.host_user_id=p_user) AND d.status='matched')
      FOR SHARE OF r;
   IF NOT FOUND THEN RETURN '{"state":"blocked"}'; END IF;
   INSERT INTO runnit_mail.jobs(subject,sid,proof,control_id,control_host,control_expires)
     VALUES(p_user,p_session,p_proof,p_duel,ctl.host_user_id,ctl.expires_at) ON CONFLICT(subject) DO NOTHING;
   IF FOUND THEN RETURN '{"state":"prepared"}'; END IF;
   RETURN '{"state":"blocked"}';
 END IF;
 SELECT * INTO j FROM runnit_mail.jobs WHERE phase='prepared' AND subject=p_user AND sid=p_session AND proof=p_proof
   AND control_id=p_duel AND control_host=ctl.host_user_id AND control_expires=ctl.expires_at AND created_at>now_at-interval '15 minutes' FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"state":"blocked"}'; END IF;
 IF EXISTS(SELECT FROM auth.users WHERE id=p_user)
    OR EXISTS(SELECT FROM auth.sessions WHERE user_id=p_user)
    OR EXISTS(SELECT FROM auth.refresh_tokens WHERE user_id=p_user::text AND NOT revoked)
    OR EXISTS(SELECT FROM auth.identities WHERE user_id=p_user)
    OR EXISTS (SELECT FROM public.users WHERE id=p_user)
    OR EXISTS (SELECT FROM public.account_deletion_requests WHERE user_id=p_user)
    OR EXISTS (SELECT FROM public.duels WHERE host_user_id=p_user OR challenger_user_id=p_user)
    OR EXISTS (SELECT FROM public.archived_personal_duel_times WHERE user_id=p_user)
    OR EXISTS (SELECT FROM public.duel_results WHERE user_id=p_user)
    OR EXISTS (SELECT FROM public.ghost_runs WHERE user_id=p_user)
    OR EXISTS (SELECT FROM public.ghost_run_sessions WHERE user_id=p_user)
    OR EXISTS (SELECT FROM public.private_courses WHERE user_id=p_user)
    OR EXISTS (SELECT FROM public.runner_ranking_regions WHERE user_id=p_user)
    OR EXISTS (SELECT FROM public.runner_stats_preferences WHERE user_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.course_keys WHERE user_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.duel_replays WHERE lo=p_user OR hi=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_contacts WHERE lo=p_user OR hi=p_user OR requester=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_crew_cooldowns WHERE owner_id=p_user OR guest_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_crew_guests WHERE user_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_crew_message_reports WHERE reporter_id=p_user OR sender_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_crew_messages WHERE sender_id=p_user OR guest_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_crew_reports WHERE reporter_id=p_user OR owner_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_crews WHERE owner_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_duel_arrivals WHERE lo=p_user OR hi=p_user OR runner=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_duel_matches WHERE lo=p_user OR hi=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_duel_plans WHERE lo=p_user OR hi=p_user OR host_id=p_user OR accepted_from=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_inbox_seen WHERE lo=p_user OR hi=p_user OR reader_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_messages WHERE lo=p_user OR hi=p_user OR sender_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_reports WHERE reporter_id=p_user OR rival_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.rival_send_window WHERE sender_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.route_training_slots WHERE user_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.shared_course_keys WHERE owner_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.shared_course_reports WHERE reporter_id=p_user OR owner_id=p_user)
    OR EXISTS (SELECT FROM runnit_private.shared_courses WHERE owner_id=p_user)
 THEN RETURN '{"state":"blocked"}'; END IF;
 permitted:=coalesce(j.permit_until>clock_timestamp(),false);
 UPDATE runnit_mail.jobs SET phase='dispatching',subject=NULL,sid=NULL,proof=NULL,control_id=NULL,
  control_host=NULL,control_expires=NULL,permit_until=NULL,touched_at=clock_timestamp()
 WHERE id=j.id AND phase='prepared' AND created_at>clock_timestamp()-interval '15 minutes';
 IF NOT FOUND THEN RETURN '{"state":"blocked"}'; END IF;
 RETURN jsonb_build_object('state','dispatching','job',j.id,'permitted',permitted);
END
$flow$;
REVOKE ALL ON FUNCTION runnit_mail.advance(text,uuid,uuid,text,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION runnit_mail.advance(text,uuid,uuid,text,uuid,uuid) TO service_role;
CREATE FUNCTION public.runnit_test_receipt(p_step text,p_user uuid,p_session uuid,p_proof text,p_duel uuid,p_job uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $rpc$
 SELECT runnit_mail.advance(p_step,p_user,p_session,p_proof,p_duel,p_job);
$rpc$;
REVOKE ALL ON FUNCTION public.runnit_test_receipt(text,uuid,uuid,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.runnit_test_receipt(text,uuid,uuid,text,uuid,uuid) TO service_role;

-- The Street contract forbids all direct service_role access to private_courses.
-- Authorize a single count for a recent, confirmed disposable request, then
-- for the same subject while its verified receipt is pending after erasure.
CREATE FUNCTION runnit_mail.course_count(p_subject uuid) RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $cnt$
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR p_subject IS NULL THEN
   RAISE EXCEPTION 'No eligible rehearsal' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS (
   SELECT FROM auth.users u
   JOIN public.account_deletion_requests r ON r.user_id=u.id
   WHERE u.id=p_subject AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous IS NOT TRUE
     AND u.deleted_at IS NULL
     AND u.raw_app_meta_data->>'runnit_qa' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     AND u.email='runnit-test-'||(u.raw_app_meta_data->>'runnit_qa')||'@example.com'
     AND r.requested_at BETWEEN statement_timestamp()-interval '1 hour' AND statement_timestamp()
     AND (SELECT count(*) FROM auth.identities i WHERE i.user_id=u.id)=1
     AND EXISTS(SELECT FROM auth.identities i WHERE i.user_id=u.id AND i.provider='email')
 ) AND NOT (
   EXISTS(SELECT FROM runnit_mail.jobs j WHERE j.subject=p_subject AND j.phase='prepared'
          AND j.created_at>statement_timestamp()-interval '15 minutes')
   AND NOT EXISTS(SELECT FROM auth.users WHERE id=p_subject)
   AND NOT EXISTS(SELECT FROM public.account_deletion_requests WHERE user_id=p_subject)
 ) THEN RAISE EXCEPTION 'No eligible rehearsal' USING ERRCODE='42501'; END IF;
 RETURN (SELECT count(*) FROM public.private_courses c WHERE c.user_id=p_subject);
END $cnt$;
REVOKE ALL ON FUNCTION runnit_mail.course_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION runnit_mail.course_count(uuid) TO service_role;
CREATE FUNCTION public.runnit_test_course_count(p_subject uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $rpc$
 SELECT runnit_mail.course_count(p_subject);
$rpc$;
REVOKE ALL ON FUNCTION public.runnit_test_course_count(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.runnit_test_course_count(uuid) TO service_role;

DO $safety$
BEGIN
 IF NOT public.runnit_test_erasure_gate()
 OR EXISTS (SELECT FROM pg_publication_tables WHERE schemaname='runnit_mail' OR (schemaname='public' AND tablename='account_deletion_requests'))
 OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated') AND (has_schema_privilege(oid,'runnit_mail','USAGE') OR has_function_privilege(oid,'public.runnit_test_receipt(text,uuid,uuid,text,uuid,uuid)','EXECUTE') OR has_function_privilege(oid,'runnit_mail.advance(text,uuid,uuid,text,uuid,uuid)','EXECUTE') OR has_function_privilege(oid,'public.runnit_test_erasure_gate()','EXECUTE')))
 OR EXISTS(SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_any_column_privilege(oid,'runnit_mail.jobs','SELECT,INSERT,UPDATE') OR has_table_privilege(oid,'runnit_mail.jobs','DELETE,TRUNCATE') OR has_table_privilege(oid,'public.account_deletion_requests','DELETE,TRUNCATE') OR has_any_column_privilege(oid,'public.account_deletion_requests','UPDATE')))
 OR has_any_column_privilege('anon','public.account_deletion_requests','SELECT,INSERT')
 OR has_column_privilege('authenticated','public.account_deletion_requests','requested_at','INSERT')
 OR NOT has_column_privilege('authenticated','public.account_deletion_requests','user_id','INSERT')
 OR NOT has_function_privilege('service_role','public.runnit_test_receipt(text,uuid,uuid,text,uuid,uuid)','EXECUTE')
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='runnit_mail.jobs'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'receipt permissions'; END IF;
END $safety$;
DO $verify$
BEGIN
 IF has_any_column_privilege('service_role','public.private_courses','SELECT')
   OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.private_courses'::regclass
             AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL)
   OR EXISTS(SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated') AND
     (has_function_privilege(oid,'public.runnit_test_course_count(uuid)','EXECUTE') OR
      has_function_privilege(oid,'runnit_mail.course_count(uuid)','EXECUTE')))
   OR NOT has_function_privilege('service_role','public.runnit_test_course_count(uuid)','EXECUTE')
   OR public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 THEN RAISE EXCEPTION 'Unexpected Street or course permissions'; END IF;
END $verify$;
-- All matching identities and jobs exist only inside this rolled-back block.
DO $matrix$
DECLARE
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); tag uuid:=gen_random_uuid();
 duel uuid:=gen_random_uuid(); claim text; k text:=repeat('1',64); j uuid; r jsonb; addr text:='runnit-test-'||tag||'@example.com';
BEGIN
 IF current_user<>'postgres' OR EXISTS(SELECT FROM auth.users WHERE id IN (a,b) OR email=addr)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM runnit_mail.jobs WHERE phase IN ('prepared','dispatching') OR subject IS NOT NULL)
 OR EXISTS(SELECT FROM public.account_deletion_requests) OR EXISTS(SELECT FROM auth.sessions) OR (SELECT count(*) FROM auth.users)<>2
 THEN RAISE EXCEPTION 'refuse non-isolated test state'; END IF;
 BEGIN
  INSERT INTO auth.users(id,raw_user_meta_data) VALUES(b,'{"display_name":"Receipt Control"}');
  INSERT INTO public.duels(id,host_user_id,location,max_distance_km,target_distance_m,status)
    VALUES(duel,b,'SRID=4326;POINT(0 0)',1,60,'open');
  INSERT INTO auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
   VALUES(a,addr,clock_timestamp(),jsonb_build_object('runnit_qa',tag),'{"display_name":"Receipt Fixture"}');
  INSERT INTO auth.identities(user_id,provider_id,provider,identity_data)
   VALUES(a,a::text,'email',jsonb_build_object('sub',a,'email',addr));
  INSERT INTO auth.sessions(id,user_id,created_at,updated_at,not_after) VALUES(sid,a,now(),now(),clock_timestamp()+interval '20 minutes');
  PERFORM set_config('request.headers','{"x-client-info":"runnit/sprint-60-v1"}',true);
  claim:=jsonb_build_object('sub',a,'role','authenticated','session_id',sid,'app_metadata',jsonb_build_object('runnit_qa',tag))::text;
  SET LOCAL ROLE service_role;
  BEGIN
   PERFORM user_id FROM public.private_courses LIMIT 1;
   RAISE EXCEPTION 'direct course read';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
   PERFORM public.runnit_test_course_count(a);
   RAISE EXCEPTION 'no request';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.runnit_test_receipt('prepare',a,sid,k,duel,NULL)->>'state' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'missing request allowed'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',(claim::jsonb-'app_metadata')::text,true);
  BEGIN
   INSERT INTO public.account_deletion_requests(user_id) VALUES(a);
   RAISE EXCEPTION 'unmarked request allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims',claim,true);
  BEGIN
   INSERT INTO public.account_deletion_requests(user_id) VALUES(b);
   RAISE EXCEPTION 'cross-account insert';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.save_private_course(a,gen_random_uuid(),'Receipt course','[[0,0],[0.001,0]]');
  INSERT INTO public.account_deletion_requests(user_id) VALUES(a);
  BEGIN
   PERFORM public.runnit_test_course_count(a);
   RAISE EXCEPTION 'client reached course count';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF (SELECT count(*) FROM public.account_deletion_requests WHERE user_id=a)<>1 THEN RAISE EXCEPTION 'missing own request'; END IF;
  BEGIN
   INSERT INTO public.account_deletion_requests(user_id) VALUES(a);
   RAISE EXCEPTION 'duplicate request';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
   PERFORM public.runnit_test_receipt('prepare',a,sid,k,duel,NULL);
   RAISE EXCEPTION 'client reached worker';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims',jsonb_set(claim::jsonb,'{session_id}',to_jsonb(gen_random_uuid()))::text,true);
  IF EXISTS(SELECT FROM public.account_deletion_requests) THEN RAISE EXCEPTION 'session boundary'; END IF;
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  SET LOCAL ROLE service_role;
  IF public.runnit_test_course_count(a) IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'pre-erasure count'; END IF;
  BEGIN
   PERFORM public.runnit_test_course_count(b);
   RAISE EXCEPTION 'wrong subject';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.runnit_test_receipt('prepare',a,gen_random_uuid(),k,duel,NULL)->>'state' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'wrong session'; END IF;
  IF public.runnit_test_receipt('prepare',a,sid,k,duel,NULL)->>'state' IS DISTINCT FROM 'prepared' THEN RAISE EXCEPTION 'not prepared'; END IF;
  IF public.runnit_test_receipt('prepare',a,sid,k,duel,NULL)->>'state' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'duplicate preparation'; END IF;
  IF public.runnit_test_receipt('take',a,sid,k,duel,NULL)->>'state' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'premature delivery'; END IF;
  SET LOCAL ROLE postgres;
  -- Only the fixture above, never a pre-existing Auth account. No commit.
  DELETE FROM auth.users WHERE id=a AND email=addr AND raw_app_meta_data->>'runnit_qa'=tag::text;
  IF NOT FOUND OR EXISTS(SELECT FROM public.account_deletion_requests) THEN RAISE EXCEPTION 'fixture cascade'; END IF;
  SET LOCAL ROLE service_role;
  IF public.runnit_test_course_count(a) IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'post-erasure count'; END IF;
  IF public.runnit_test_receipt('take',a,sid,repeat('2',64),duel,NULL)->>'state' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'mismatched proof'; END IF;
  IF public.runnit_test_receipt('take',a,sid,k,gen_random_uuid(),NULL)->>'state' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'control mismatch'; END IF;
  r:=public.runnit_test_receipt('take',a,sid,k,duel,NULL);
  IF r->>'state' IS DISTINCT FROM 'dispatching' OR r->>'permitted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'unexpected dispatch'; END IF;
  j:=(r->>'job')::uuid;
  BEGIN
   PERFORM public.runnit_test_course_count(a);
   RAISE EXCEPTION 'reused job';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.runnit_test_receipt('take',a,sid,k,duel,NULL)->>'state' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'duplicate dispatch'; END IF;
  IF public.runnit_test_receipt('simulated',NULL,NULL,NULL,NULL,j)->>'state' IS DISTINCT FROM 'simulated' THEN RAISE EXCEPTION 'simulation not recorded'; END IF;
  IF public.runnit_test_receipt('accepted',NULL,NULL,NULL,NULL,j)->>'state' IS DISTINCT FROM 'blocked' THEN RAISE EXCEPTION 'result rewrite'; END IF;
  SET LOCAL ROLE postgres;
  IF NOT EXISTS(SELECT FROM runnit_mail.jobs x WHERE x.id=j AND x.phase='simulated' AND x.subject IS NULL AND x.proof IS NULL AND x.sid IS NULL AND control_id IS NULL AND permit_until IS NULL) THEN RAISE EXCEPTION 'not redacted'; END IF;
  RAISE EXCEPTION 'undo receipt fixture' USING ERRCODE='ZQ104';
 EXCEPTION WHEN SQLSTATE 'ZQ104' THEN IF SQLERRM<>'undo receipt fixture' THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM auth.users)<>2 OR EXISTS(SELECT FROM runnit_mail.jobs WHERE phase IN ('prepared','dispatching') OR subject IS NOT NULL) OR EXISTS(SELECT FROM public.account_deletion_requests) OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM auth.sessions) THEN RAISE EXCEPTION 'fixture residue'; END IF;
END $matrix$;
DO $verify$
BEGIN
 IF has_any_column_privilege('service_role','public.private_courses','SELECT')
   OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.private_courses'::regclass
             AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL)
   OR EXISTS(SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated') AND
     (has_function_privilege(oid,'public.runnit_test_course_count(uuid)','EXECUTE') OR
      has_function_privilege(oid,'runnit_mail.course_count(uuid)','EXECUTE')))
   OR NOT has_function_privilege('service_role','public.runnit_test_course_count(uuid)','EXECUTE')
   OR public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 THEN RAISE EXCEPTION 'Unexpected Street or course permissions'; END IF;
END $verify$;
-- Internal retention only. No auth, HTTP or application-table work in the scheduled statement.
SELECT cron.schedule('runnit-test-expire-receipts','17 * * * *',$task$
 UPDATE runnit_mail.jobs SET phase='review', touched_at=clock_timestamp(), subject=NULL, sid=NULL, proof=NULL, control_id=NULL, control_host=NULL,control_expires=NULL,permit_until=NULL
 WHERE (phase='prepared' AND created_at<clock_timestamp()-interval '15 minutes')
    OR (phase='dispatching' AND touched_at<clock_timestamp()-interval '5 minutes');
 DELETE FROM runnit_mail.jobs WHERE created_at<clock_timestamp()-interval '24 hours';
$task$);
NOTIFY pgrst,'reload schema';
COMMIT;
