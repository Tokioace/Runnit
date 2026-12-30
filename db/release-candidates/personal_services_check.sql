-- Last step in the same migration. Only expose a readiness string.
CREATE FUNCTION public.runnit_personal_capability() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $ready$
 SELECT CASE WHEN count(*)=5 AND bool_and(
   p.oid IS NOT NULL AND p.prosecdef AND p.prorettype='jsonb'::regtype
   AND has_function_privilege('authenticated',p.oid,'EXECUTE')
   AND has_function_privilege('anon',p.oid,'EXECUTE')=expected.public_read
   AND NOT has_function_privilege('service_role',p.oid,'EXECUTE')
 ) THEN 'runnit/personal-v1'::text END
 FROM (VALUES
 ('public.runnit_podium_look(uuid,text,jsonb)',false),
 ('public.list_runnit_sprint_page(integer,text,text,text,integer,integer)',true),
 ('public.list_runnit_record_page(text,text,text,text,integer,integer)',true),
 ('public.rival_chat_receipts(uuid,uuid,uuid,uuid,bigint[],bigint[],bigint[])',false),
 ('public.rival_crew_inbox(uuid,text,uuid[])',false)
 ) AS expected(signature,public_read)
 LEFT JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature);
$ready$;
REVOKE ALL ON FUNCTION public.runnit_personal_capability() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.runnit_personal_capability() TO anon,authenticated;
DO $after$
BEGIN
 IF public.runnit_personal_capability() IS DISTINCT FROM 'runnit/personal-v1'
 OR public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 OR public.runnit_replay_capability() IS DISTINCT FROM 'runnit/replay-v2'
 OR public.runnit_sprint_capability() IS DISTINCT FROM 'runnit/sprint-60-v1'
 OR public.list_runnit_sprint_page(60,'global',NULL,NULL,0)->>'max_page_size' IS DISTINCT FROM '1000'
 OR public.list_runnit_record_page('wins','country','DE',NULL,0)->>'max_page_size' IS DISTINCT FROM '1000'
 THEN RAISE EXCEPTION 'Incomplete services after upgrade'; END IF;
END
$after$;
NOTIFY pgrst,'reload schema';
