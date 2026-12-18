-- Read-only prerequisite contract for already installed session policies.
-- Reuse after disposable replay and on the approved hosted beta catalog.
-- PostgreSQL 17 deparses the scalar SELECT with the function-name alias.
-- Fail closed on any other predicate, role, command or permissiveness.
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
