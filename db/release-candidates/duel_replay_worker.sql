-- Optional pg_cron candidate. Review separately after duel_replay_preflight.sql
-- passes. Never scheduled by a build, a client or the upgrade transaction.
-- One bounded transaction per minute. A remaining backlog closes intake
-- until the next complete sweep. The existing race job is independent.
DO $worker$
DECLARE
 job_name constant text := 'runnit-replay-expiry';
 command_text constant text := 'SELECT runnit_private.cleanup_duel_replays(100);';
 job_id bigint;
BEGIN
 IF current_user <> 'postgres' OR session_user <> 'postgres'
 OR NOT EXISTS (SELECT FROM pg_catalog.pg_extension WHERE extname='pg_cron')
 THEN RAISE EXCEPTION 'Existing scheduler and database owner required'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(job_name));
 IF NOT EXISTS (
   SELECT FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
   WHERE p.oid=pg_catalog.to_regprocedure('runnit_private.cleanup_duel_replays(integer)')
   AND p.proowner='postgres'::regrole AND n.nspowner=p.proowner
   AND NOT p.prosecdef AND p.proconfig=ARRAY['search_path=pg_catalog']
   AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex')
       ='381ced12f6f25f2a31be512c03adcc8185637abeedd627a36b3f896474e4ef49'
   AND NOT EXISTS (SELECT FROM pg_catalog.pg_proc other
                   WHERE other.pronamespace=p.pronamespace AND other.proname=p.proname AND other.oid<>p.oid)
   AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
                   WHERE a.grantee<>p.proowner)
 ) THEN RAISE EXCEPTION 'Unverified replay cleanup routine'; END IF;

 -- A named cron.schedule can replace a job. Refuse an existing entry,
 -- including a paused job or a cleanup under a different name.
 IF EXISTS (SELECT FROM cron.job WHERE jobname=job_name OR
            (database=current_database() AND command ILIKE '%cleanup_duel_replays%'))
 THEN RAISE EXCEPTION 'Review existing replay schedule before making changes'; END IF;
 SELECT cron.schedule(job_name, '* * * * *', command_text) INTO STRICT job_id;
 IF NOT EXISTS (SELECT FROM cron.job WHERE jobid=job_id AND jobname=job_name
                AND database=current_database() AND username=current_user AND active
                AND schedule='* * * * *' AND command=command_text)
 THEN RAISE EXCEPTION 'Unexpected replay schedule'; END IF;
END
$worker$;
