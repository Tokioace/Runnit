"""Generate a rollback-only integration probe for the disposable partial-beta fixture.

No connection, CLI, migration or standalone installer. The parent builder supplies
its reviewed SQL reader and includes this probe only in --partial-output.
"""

ORDER = (
    "rival_contacts.sql", "rival_messages.sql", "rival_reports.sql",
    "rival_duel_plans.sql", "rival_duel_start.sql", "rival_inbox.sql",
    "rival_calendar.sql", "rival_crews.sql", "rival_crew_reporting.sql",
    "rival_crew_messages.sql", "shared_courses.sql",
)

START = r"""
DO $combined_guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR current_setting('transaction_isolation')<>'read committed'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regclass('pg_temp.partial_rows_before') IS NULL
 OR to_regclass('pg_temp.release_catalog_snapshot') IS NULL
 OR (SELECT evidence FROM partial_beta_rows) IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 OR (SELECT count(*) FROM auth.users)<>1
 OR NOT EXISTS(SELECT FROM auth.users WHERE id='90000000-0000-4000-8000-000000000081'
                AND email='partial-beta@example.invalid')
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM pg_class WHERE relnamespace='runnit_private'::regnamespace AND relname ~ '^(rival_|shared_course)')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname ~ '^(report_)?rival_')
 THEN RAISE EXCEPTION 'Isolated partially upgraded 951 fixture required'; END IF;
END
$combined_guard$;
CREATE TEMP TABLE combined_catalog AS
 SELECT catalog,(SELECT jsonb_agg(to_jsonb(d) ORDER BY d.oid) FROM pg_default_acl d) AS defaults_before
 FROM release_catalog_snapshot;
SAVEPOINT combined_fixture;
-- Model explicit client grants in addition to PostgreSQL's implicit PUBLIC
-- EXECUTE. The candidates must revoke these even when PUBLIC is removed.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public, runnit_private
 GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public, runnit_private
 GRANT ALL ON TABLES TO anon, authenticated, service_role;
DO $combined_defaults$
BEGIN
 IF (SELECT count(DISTINCT (d.defaclnamespace,d.defaclobjtype)) FROM pg_default_acl d
     CROSS JOIN LATERAL aclexplode(d.defaclacl) a
     WHERE d.defaclrole='postgres'::regrole AND a.grantee='service_role'::regrole
       AND d.defaclnamespace IN ('public'::regnamespace,'runnit_private'::regnamespace)
       AND (d.defaclobjtype,a.privilege_type) IN (('f','EXECUTE'),('r','SELECT')))<>4
 THEN RAISE EXCEPTION 'Explicit service defaults not exercised'; END IF;
END
$combined_defaults$;
-- The historical rematch fixture requires this sentinel. All its temporary
-- objects disappear before the independent narrower rehearsal runs.
CREATE TEMP TABLE rematch_base AS TABLE release_catalog_snapshot;
"""

BEFORE = r"""
DO $missing$
BEGIN
 IF (SELECT all_signatures_match FROM combined_api_status) IS DISTINCT FROM false
 OR EXISTS(SELECT FROM combined_api_status, LATERAL jsonb_each_text(function_status)
     WHERE value<>'missing-signature')
 THEN RAISE EXCEPTION 'Unexpected private API before upgrade'; END IF;
END
$missing$;
"""

INSTALLED = r"""
DO $installed_api$
BEGIN
 IF (SELECT all_signatures_match FROM combined_api_status) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Incomplete installed API %', (SELECT function_status FROM combined_api_status); END IF;
END
$installed_api$;
-- Isolated savepoint. Never execute these intentionally broken functions.
SAVEPOINT incompatible_api;
GRANT EXECUTE ON FUNCTION public.rival_crews(uuid,text,uuid,uuid,text,uuid,uuid) TO authenticated WITH GRANT OPTION;
GRANT EXECUTE ON FUNCTION public.shared_courses(text,uuid,uuid) TO pg_monitor;
ALTER FUNCTION runnit_private.rival_opponents(uuid) SECURITY DEFINER;
DO $delegation$
BEGIN
 IF (SELECT function_status FROM combined_api_status) @>
  '{"rival_contacts":"unsafe-definition","rival_crews":"unexpected-grants","shared_courses":"unexpected-grants"}'::jsonb IS NOT TRUE
 THEN RAISE EXCEPTION 'Delegation, extra grantee or opponent selector not checked'; END IF;
END
$delegation$;
ROLLBACK TO SAVEPOINT incompatible_api;
GRANT EXECUTE ON FUNCTION public.rival_calendar(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.route_training_slot(uuid,text,uuid,integer) TO service_role;
ALTER FUNCTION public.rival_contacts(uuid,text,uuid,uuid) STRICT;
ALTER FUNCTION public.shared_courses(text,uuid,uuid) STRICT;
ALTER FUNCTION public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint) STABLE;
CREATE FUNCTION public.rival_inbox(uuid) RETURNS integer LANGUAGE sql AS 'SELECT 1';
ALTER FUNCTION public.report_rival_crew(uuid,uuid,uuid,text) RESET search_path;
DROP FUNCTION public.delete_private_course(uuid,uuid);
CREATE FUNCTION public.delete_private_course(p_wrong uuid,p_id uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
DROP FUNCTION public.save_private_course(uuid,uuid,text,jsonb,uuid);
DO $mismatch$
BEGIN
 IF (SELECT all_signatures_match FROM combined_api_status) IS DISTINCT FROM false
 OR (SELECT function_status FROM combined_api_status) @>
  '{"rival_calendar":"unexpected-grants","rival_inbox":"overloaded",
    "route_training_slot":"unexpected-grants","rival_contacts":"incompatible",
    "rival_messages":"incompatible","shared_courses":"incompatible",
    "report_rival_crew":"unsafe-definition","delete_private_course":"incompatible",
    "save_private_course":"missing-signature"}'::jsonb IS NOT TRUE
 THEN RAISE EXCEPTION 'API inventory failed to detect a contract mismatch'; END IF;
END
$mismatch$;
ROLLBACK TO SAVEPOINT incompatible_api;
REVOKE USAGE ON SCHEMA public FROM PUBLIC, authenticated;
DO $missing_usage$
BEGIN
 IF (SELECT all_signatures_match FROM combined_api_status) IS DISTINCT FROM false
 OR (SELECT count(*) FROM combined_api_status, LATERAL jsonb_each_text(function_status)
     WHERE value='unexpected-grants')<>16
 THEN RAISE EXCEPTION 'Inventory missed loss of schema usage'; END IF;
END
$missing_usage$;
ROLLBACK TO SAVEPOINT incompatible_api;
RELEASE SAVEPOINT incompatible_api;
DO $restored_api$
BEGIN
 IF (SELECT all_signatures_match FROM combined_api_status) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'API not restored after negative control'; END IF;
END
$restored_api$;
\echo [street-contract] 16 private API signatures and negative controls verified

\ir verify_installed_acl.sql
\ir verify_installed_session_policies.sql
DO $combined_contract$
BEGIN
 IF (SELECT evidence FROM rematch_snapshot) IS DISTINCT FROM (SELECT evidence FROM rematch_before)
 OR EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private')
 OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace='runnit_private'::regnamespace
    AND c.relkind IN ('r','v') AND (c.relname ~ '^(rival_|shared_course)' OR c.relname IN ('course_keys','route_training_slots'))
    AND ((c.relkind='r' AND NOT c.relrowsecurity)
      OR EXISTS(SELECT FROM pg_policy WHERE polrelid=c.oid)
      OR EXISTS(SELECT FROM unnest(ARRAY['anon','authenticated','service_role']) AS roles(client_role)
        WHERE has_table_privilege(client_role::name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        OR has_any_column_privilege(client_role::name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))))
 OR NOT has_table_privilege('authenticated','public.private_courses','SELECT')
 OR has_table_privilege('authenticated','public.private_courses','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
 OR has_any_column_privilege('authenticated','public.private_courses','INSERT,UPDATE,REFERENCES')
 OR EXISTS(SELECT FROM unnest(ARRAY['anon','service_role']) AS roles(client_role)
    WHERE has_table_privilege(client_role::name,'public.private_courses','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
       OR has_any_column_privilege(client_role::name,'public.private_courses','SELECT,INSERT,UPDATE,REFERENCES'))
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname ~ '^(report_)?rival_')<>12
 OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname ~ '^(report_)?rival_'
    AND (p.proowner<>'postgres'::regrole OR NOT p.prosecdef OR NOT coalesce('search_path=pg_catalog'=ANY(p.proconfig),false)
     OR NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
     OR has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE')))
 OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace='runnit_private'::regnamespace
    AND (p.proname LIKE '%rival%' OR p.proname LIKE '%crew%'
         OR p.proname IN ('course_meters','lock_course_owner','lock_race_actor','retire_duel_arrivals'))
    AND (p.proowner<>'postgres'::regrole
      OR has_function_privilege('anon',p.oid,'EXECUTE')
      OR has_function_privilege('authenticated',p.oid,'EXECUTE')
      OR has_function_privilege('service_role',p.oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'Combined rival upgrade broke preservation, privacy or RPC access'; END IF;
END
$combined_contract$;
-- Replay the existing real rematch, including 951 recovery and training
-- exclusion, under every new trigger. Undo that exercise before inbox tests.
SAVEPOINT combined_match;
"""

SOCIAL = r"""
ROLLBACK TO SAVEPOINT combined_match;
RELEASE SAVEPOINT combined_match;
SET LOCAL request.headers='{}';
SET LOCAL ROLE authenticated;
DO $social$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.peer')::uuid;
 login_a text:=current_setting('test.session'); login_b text:=current_setting('test.peer_session');
 version uuid; plan jsonb; crew jsonb; slot_ms bigint:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint+600000;
 denied constant jsonb:='{"ok":false,"messages":[],"more":false}';
BEGIN
 PERFORM set_config('test.original',a::text,true);
 PERFORM set_config('test.original_session',login_a,true);
 version:=(public.rival_contacts(a,'request',b,NULL)#>>'{contacts,0,version}')::uuid;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM set_config('test.session',login_b,true);
 IF public.rival_inbox(b,'summary',NULL,NULL,NULL) IS DISTINCT FROM
     '{"ok":true,"requests":1,"plans":0,"unread":0,"threads":[]}'::jsonb
 THEN RAISE EXCEPTION 'Incoming contact not isolated'; END IF;
 version:=(public.rival_contacts(b,'accept',a,version)#>>'{contacts,0,version}')::uuid;
 plan:=public.rival_duel_plans(b,'propose',a,version,gen_random_uuid(),NULL,50,ARRAY[slot_ms],NULL)->'plan';
 crew:=public.rival_crews(b,'create',NULL,NULL,'Synthetic Crew',NULL,NULL)#>'{crews,0}';
 crew:=public.rival_crews(b,'invite',(crew->>'id')::uuid,(crew->>'revision')::uuid,NULL,a,version)#>'{crews,0}';
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session',login_a,true);
 IF plan->>'id' IS NULL OR crew->>'revision' IS NULL OR version IS NULL
 OR public.rival_calendar(a) IS DISTINCT FROM jsonb_build_object('ok',true,'entries',
    jsonb_build_array(jsonb_build_object('peer_id',b,'version',version,'plan',plan)))
 OR public.rival_crews(a,'list',NULL,NULL,NULL,NULL,NULL)#>>'{crews,0,title}' IS DISTINCT FROM 'Private Crew'
 THEN RAISE EXCEPTION 'Combined invitation privacy or appointment mismatch'; END IF;
 crew:=public.rival_crews(a,'accept',(crew->>'id')::uuid,(crew->>'revision')::uuid,NULL,NULL,NULL)#>'{crews,0}';
 IF crew->>'role' IS DISTINCT FROM 'member' OR crew->>'title' IS DISTINCT FROM 'Private Crew'
 OR crew->'can_report' IS DISTINCT FROM 'false'::jsonb OR public.rival_reporting_available() IS DISTINCT FROM false
 OR public.rival_messages(a,'send',b,version,gen_random_uuid(),'Denied',NULL) IS DISTINCT FROM denied
 OR public.rival_crew_messages(a,'send',(crew->>'id')::uuid,(crew->>'revision')::uuid,
    gen_random_uuid(),'Denied',NULL) IS DISTINCT FROM denied
 THEN RAISE EXCEPTION 'Private text was enabled by installation'; END IF;
 PERFORM set_config('test.version',version::text,true);
 PERFORM set_config('test.crew',crew->>'id',true);
 PERFORM set_config('test.rev',crew->>'revision',true);
 PERFORM set_config('test.nonce',gen_random_uuid()::text,true);
END
$social$;
RESET ROLE;

-- Simulated operator decisions stay inside the disposable savepoint.
UPDATE runnit_private.rival_report_policy SET enabled=true,retention_days=1,approved_until=clock_timestamp()+interval '1 day';
UPDATE runnit_private.rival_crew_report_policy SET enabled=true,retention_days=2,approved_until=clock_timestamp()+interval '1 day';
UPDATE runnit_private.rival_crew_message_report_policy SET enabled=true,retention_days=3,approved_until=clock_timestamp()+interval '1 day';
SELECT runnit_private.purge_expired_rival_reports();
SELECT runnit_private.purge_expired_rival_crew_reports();
SELECT runnit_private.purge_expired_rival_crew_message_reports();
SET LOCAL ROLE authenticated;
DO $conversation$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.peer')::uuid;
 course_id uuid:=gen_random_uuid(); link_id uuid:=gen_random_uuid();
 version uuid:=current_setting('test.version')::uuid; nonce uuid:=current_setting('test.nonce')::uuid;
 crew uuid:=current_setting('test.crew')::uuid; rev uuid:=current_setting('test.rev')::uuid;
BEGIN
 PERFORM set_config('test.session',current_setting('test.peer_session'),true);
 IF public.shared_courses('list') IS DISTINCT FROM '{"ok":false,"items":[]}'::jsonb
 OR public.rival_calendar(a) IS DISTINCT FROM '{"ok":false}'::jsonb
 OR public.rival_crews(a,'list',NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM '{"ok":false}'::jsonb
 OR public.rival_crew_messages(a,'list',crew,rev,NULL,NULL,NULL)->>'ok' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Foreign login crossed rival account boundary'; END IF;
 PERFORM set_config('test.actor',b::text,true);
 PERFORM public.save_private_course(b,course_id,'Peer park','[[0,0],[0.001,0]]');
 IF public.shared_courses('publish',link_id,course_id)#>>'{items,0,id}' IS DISTINCT FROM link_id::text
 THEN RAISE EXCEPTION 'Combined publication failed'; END IF;
 PERFORM set_config('test.shared_link',link_id::text,true);
 IF public.rival_messages(b,'send',a,version,nonce,'Direct only',NULL)#>>'{messages,0,id}' IS DISTINCT FROM '1'
 OR public.rival_crew_messages(b,'send',crew,rev,nonce,'Group only',NULL)#>>'{messages,0,id}' IS DISTINCT FROM '1'
 THEN RAISE EXCEPTION 'Independent direct and crew message identity failed'; END IF;
 PERFORM set_config('test.actor',a::text,true);
 PERFORM set_config('test.session',current_setting('test.original_session'),true);
 IF public.shared_courses('get',link_id)#>>'{items,0,name}' IS DISTINCT FROM 'Peer park'
 OR public.shared_courses('list')#>>'{items,0,id}' IS DISTINCT FROM link_id::text
 OR EXISTS(SELECT FROM public.private_courses)
 THEN RAISE EXCEPTION 'Shared path missing or private version exposed'; END IF;
 IF public.rival_crews(a,'list',NULL,NULL,NULL,NULL,NULL)#>>'{crews,0,can_report}' IS DISTINCT FROM 'true'
 OR public.rival_messages(a,'list',b,version,NULL,NULL,NULL)#>>'{messages,0,text}' IS DISTINCT FROM 'Direct only'
 OR public.rival_crew_messages(a,'list',crew,rev,NULL,NULL,NULL)#>>'{messages,0,text}' IS DISTINCT FROM 'Group only'
 OR public.rival_inbox(a,'list',NULL,NULL,NULL) IS DISTINCT FROM jsonb_build_object(
    'ok',true,'requests',0,'plans',1,'unread',1,'threads',jsonb_build_array(
      jsonb_build_object('peer_id',b,'version',version,'unread',1,'plan',true)))
 THEN RAISE EXCEPTION 'Mixed chat scope, moderation or inbox state'; END IF;
 IF public.rival_inbox(a,'seen',b,version,1) IS DISTINCT FROM '{"ok":true}'::jsonb
 THEN RAISE EXCEPTION 'Missing direct read cursor'; END IF;
 IF public.rival_inbox(a,'summary',NULL,NULL,NULL) IS DISTINCT FROM
     '{"ok":true,"requests":0,"plans":1,"unread":0,"threads":[]}'::jsonb
 OR public.rival_crew_messages(a,'send',crew,rev,nonce,'Departing guest',NULL)#>>'{messages,0,id}' IS DISTINCT FROM '2'
 THEN RAISE EXCEPTION 'Direct cursor affected group history or plan'; END IF;
END
$conversation$;
RESET ROLE;
"""

# Each branch starts with the same two users, current contact, unread cursor,
# proposal and membership. Identical client IDs must never select a different
# channel's content. The contact stop must exercise every dependent purge.
REPORTS = (
    ("rival_reports", "public.report_rival_message(b,version,nonce,'abuse')", "Direct only", 24),
    ("rival_crew_reports", "public.report_rival_crew(a,crew,rev,'abuse')", "Synthetic Crew", 48),
    ("rival_crew_message_reports", "public.report_rival_crew_message(a,crew,rev,b,nonce,'abuse')", "Group only", 72),
)


def report_branch(table, call, evidence, retention_hours):
    return f"""
SAVEPOINT check_{table};
SET LOCAL ROLE authenticated;
DO $stop$
DECLARE a uuid:=auth.uid(); b uuid:=current_setting('test.peer')::uuid;
 version uuid:=current_setting('test.version')::uuid; nonce uuid:=current_setting('test.nonce')::uuid;
 crew uuid:=current_setting('test.crew')::uuid; rev uuid:=current_setting('test.rev')::uuid;
BEGIN
 IF {call} IS DISTINCT FROM true THEN RAISE EXCEPTION 'Combined stop failed for {table}'; END IF;
 IF public.shared_courses('get',current_setting('test.shared_link')::uuid)
      IS DISTINCT FROM '{{"ok":false,"items":[]}}'::jsonb
 OR public.shared_courses('list') IS DISTINCT FROM '{{"ok":true,"items":[]}}'::jsonb
 THEN RAISE EXCEPTION 'Combined stop left course visible after {table}'; END IF;
 IF public.rival_calendar(a) IS DISTINCT FROM '{{"ok":true,"entries":[]}}'::jsonb
 OR public.rival_crews(a,'list',NULL,NULL,NULL,NULL,NULL) IS DISTINCT FROM '{{"ok":true,"crews":[]}}'::jsonb
 OR public.rival_contacts(a,'list',NULL,NULL)#>>'{{contacts,0,state}}' IS DISTINCT FROM 'blocked'
 THEN RAISE EXCEPTION 'Combined stop left calendar, crew or contact visible'; END IF;
END
$stop$;
RESET ROLE;
DO $purged$
BEGIN
 IF (SELECT evidence FROM rematch_snapshot) IS DISTINCT FROM (SELECT evidence FROM rematch_before)
 OR EXISTS(SELECT FROM runnit_private.rival_messages) OR EXISTS(SELECT FROM runnit_private.rival_inbox_seen)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_plans) OR EXISTS(SELECT FROM runnit_private.rival_crew_guests)
 OR (SELECT count(*) FROM runnit_private.shared_courses)<>1
 OR (SELECT count(*) FROM runnit_private.rival_crew_messages)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.rival_crew_messages WHERE body='Group only'
       AND sender_id=current_setting('test.peer')::uuid)
 OR (SELECT count(*) FROM runnit_private.rival_reports)
   +(SELECT count(*) FROM runnit_private.rival_crew_reports)
   +(SELECT count(*) FROM runnit_private.rival_crew_message_reports)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.{table} WHERE evidence='{evidence}'
       AND reason='abuse' AND expires_at-reported_at=interval '{retention_hours} hours'
       AND reporter_id=current_setting('test.original')::uuid)
 THEN RAISE EXCEPTION 'Unrelated data changed or incorrect evidence after {table}'; END IF;
END
$purged$;
ROLLBACK TO SAVEPOINT check_{table};
RELEASE SAVEPOINT check_{table};
"""


END = r"""
SAVEPOINT combined_erasure;
SET LOCAL ROLE authenticated;
DO $report_course$
BEGIN
 IF public.shared_courses('report',current_setting('test.shared_link')::uuid)
     IS DISTINCT FROM '{"ok":true,"items":[]}'::jsonb
 THEN RAISE EXCEPTION 'Shared version absent after rollback'; END IF;
END
$report_course$;
RESET ROLE;
DO $report_stored$
BEGIN
 IF (SELECT count(*) FROM runnit_private.shared_course_reports)<>1
 OR NOT EXISTS(
   SELECT FROM runnit_private.shared_course_reports r
   JOIN runnit_private.shared_courses s USING(owner_id,course_id)
   JOIN runnit_private.shared_course_keys k ON k.owner_id=s.owner_id AND k.digest=sha256(uuid_send(s.id))
   WHERE r.reporter_id=current_setting('test.original')::uuid
     AND r.owner_id=current_setting('test.peer')::uuid AND s.id=current_setting('test.shared_link')::uuid)
 THEN RAISE EXCEPTION 'Expected stored course report and linked peer key before erasure'; END IF;
END
$report_stored$;
-- Delete only the synthetic peer, never the partial-beta account.
DELETE FROM auth.users WHERE id=current_setting('test.peer')::uuid AND email='rematch-beta@example.invalid';
DO $survivor$
BEGIN
 IF (SELECT count(*) FROM auth.users)<>1 OR EXISTS(SELECT FROM runnit_private.rival_contacts)
 OR EXISTS(SELECT FROM runnit_private.rival_duel_plans) OR EXISTS(SELECT FROM runnit_private.rival_inbox_seen)
 OR EXISTS(SELECT FROM runnit_private.rival_messages) OR EXISTS(SELECT FROM runnit_private.rival_crews)
 OR EXISTS(SELECT FROM runnit_private.rival_crew_sequences) OR EXISTS(SELECT FROM runnit_private.rival_crew_messages)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR EXISTS(SELECT FROM public.private_courses) OR EXISTS(SELECT FROM runnit_private.course_keys)
 OR EXISTS(SELECT FROM runnit_private.shared_courses) OR EXISTS(SELECT FROM runnit_private.shared_course_reports)
 OR (SELECT count(*) FROM runnit_private.shared_course_keys)<>1
 OR NOT EXISTS(SELECT FROM runnit_private.shared_course_keys WHERE owner_id IS NULL
      AND digest=sha256(uuid_send(current_setting('test.shared_link')::uuid)))
 OR (SELECT evidence-'archive' FROM partial_beta_rows) IS DISTINCT FROM (SELECT evidence-'archive' FROM partial_rows_before)
 -- Keep the original archive and match both newly archived personal
 -- results to their own completed duel, including the retired distance.
 OR (SELECT count(*) FROM public.archived_personal_duel_times)<>3
 OR NOT (SELECT evidence->'archive' FROM partial_beta_rows) @> (SELECT evidence->'archive' FROM partial_rows_before)
 OR (SELECT array_agg(t.target_distance_m ORDER BY t.target_distance_m)
     FROM public.archived_personal_duel_times t
     CROSS JOIN rematch_before b CROSS JOIN LATERAL jsonb_array_elements(b.evidence->'results') AS prev(r)
     CROSS JOIN LATERAL jsonb_array_elements(b.evidence->'duels') AS prior(d)
     WHERE t.user_id=current_setting('test.original')::uuid AND t.user_id=(r->>'user_id')::uuid
     AND NOT ((SELECT evidence->'archive' FROM partial_rows_before) @> jsonb_build_array(to_jsonb(t)))
     AND d->>'status'='completed' AND d->>'id'=r->>'duel_id'
     AND t.target_distance_m=(d->>'target_distance_m')::integer
     AND (target_distance_m=50 OR (target_distance_m=75 AND time_ms=12340
          AND (r->>'duel_id')::uuid=current_setting('test.history')::uuid))
     AND t.time_ms=(r->>'time_ms')::integer AND t.occurred_at=(r->>'created_at')::timestamptz
     AND t.steps_count IS NOT DISTINCT FROM (r->>'steps_count')::integer
     AND t.distance_m IS NOT DISTINCT FROM (r->>'distance_m')::double precision)
     IS DISTINCT FROM ARRAY[50,75]
 OR (SELECT evidence->'slots' FROM rematch_snapshot) IS DISTINCT FROM (SELECT evidence->'slots' FROM rematch_before)
 THEN RAISE EXCEPTION 'Peer erasure lost the surviving record or left shared private data'; END IF;
END
$survivor$;
ROLLBACK TO SAVEPOINT combined_erasure;
RELEASE SAVEPOINT combined_erasure;
ROLLBACK TO SAVEPOINT combined_upgrade;
DO $combined_restored$
BEGIN
 IF (SELECT evidence FROM rematch_snapshot) IS DISTINCT FROM (SELECT evidence FROM rematch_before)
 OR (SELECT catalog FROM release_catalog_snapshot) IS DISTINCT FROM (SELECT catalog FROM rematch_before)
 OR EXISTS(SELECT FROM pg_class WHERE relnamespace='runnit_private'::regnamespace AND relname ~ '^(rival_|shared_course)')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname ~ '^(report_)?rival_')
 OR to_regprocedure('public.shared_courses(text,uuid,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'Combined candidate rollback failed'; END IF;
END
$combined_restored$;
ROLLBACK TO SAVEPOINT combined_fixture;
RELEASE SAVEPOINT combined_fixture;
DO $combined_clean$
BEGIN
 IF (SELECT catalog FROM release_catalog_snapshot) IS DISTINCT FROM (SELECT catalog FROM combined_catalog)
 OR (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.oid) FROM pg_default_acl d)
    IS DISTINCT FROM (SELECT defaults_before FROM combined_catalog)
 OR (SELECT evidence FROM partial_beta_rows) IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR to_regclass('runnit_private.route_training_slots') IS NOT NULL
 OR to_regprocedure('public.route_training_slot(uuid,text,uuid,integer)') IS NOT NULL
 OR to_regclass('pg_temp.rematch_base') IS NOT NULL
 THEN RAISE EXCEPTION 'Combined probe changed partial beta'; END IF;
END
$combined_clean$;
DROP TABLE combined_catalog;
\echo [combined-rivals] preserved existing fixture, separate moderation, shared stops, erasure and rollback verified
"""


def generate(source, read_candidate):
    """Embed exact reviewed candidates. No commit path or psql source expansion."""
    def reviewed(name):
        return "-- Combined probe: " + name + "\n" + read_candidate(source, name)[1] + "\n"

    return (START + "\nCREATE TEMP VIEW combined_api_status AS\n"
            + reviewed("street_contract_preflight.sql") + BEFORE + reviewed("route_training_slots.sql") + reviewed("partial_rematch_fixture.sql")
            + "\nSAVEPOINT combined_upgrade;\n" + reviewed("private_courses.sql") + "".join(reviewed(name) for name in ORDER)
            + INSTALLED + reviewed("partial_rematch_assertions.sql") + SOCIAL
            + "".join(report_branch(*case) for case in REPORTS) + END)
