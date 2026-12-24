-- CI only. Inspect the exact standalone query as a temporary view after
-- the 951 restore rehearsal. Never run against a hosted application.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout='5s';
DO $fixture$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regprocedure('public.runnit_test_erasure_gate()') IS NULL
 THEN RAISE EXCEPTION 'Local restored 951 fixture required'; END IF;
END
$fixture$;
\ir replay_preflight_ci.sql
CREATE FUNCTION pg_temp.expect_replay(item text DEFAULT NULL, expected text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $check$
DECLARE report record;
BEGIN
 SELECT * INTO STRICT report FROM pg_temp.replay_report;
 SET LOCAL ROLE anon;
 IF public.runnit_replay_capability() IS DISTINCT FROM
    (CASE WHEN item IS NULL THEN 'runnit/replay-v2'::text END)
 OR public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v4'
 THEN RAISE EXCEPTION 'Unexpected anonymous replay or Street verdict for %', item; END IF;
 RESET ROLE;
 IF report.replay_match IS DISTINCT FROM (item IS NULL)
 OR (item IS NOT NULL AND (report.replay_status->>item) IS DISTINCT FROM expected)
 THEN RAISE EXCEPTION 'Expected replay check (%, %), found %',item,expected,report.replay_status; END IF;
END
$check$;

SELECT pg_temp.expect_replay();
SAVEPOINT drift;
ALTER FUNCTION public.duel_replay(uuid,uuid,text,jsonb) RENAME TO missing_replay;
SELECT pg_temp.expect_replay('duel_replay','missing-signature');
ROLLBACK TO drift;
GRANT EXECUTE ON FUNCTION public.duel_replay(uuid,uuid,text,jsonb) TO anon;
SELECT pg_temp.expect_replay('duel_replay','unexpected-grants');
ROLLBACK TO drift;
GRANT EXECUTE ON FUNCTION runnit_private.cleanup_duel_replays(integer) TO authenticated;
SELECT pg_temp.expect_replay('cleanup_duel_replays','unexpected-grants');
ROLLBACK TO drift;
CREATE OR REPLACE FUNCTION runnit_private.valid_duel_replay(body jsonb,target integer,expected_ms integer)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='pg_catalog'
AS $drift$ BEGIN RETURN false; END $drift$;
SELECT pg_temp.expect_replay('valid_duel_replay','unsafe-definition');
ROLLBACK TO drift;
-- Change only the limit and retain the exact reviewed cleanup body.
DO $limit$
DECLARE ddl text;
BEGIN
 SELECT pg_get_functiondef('runnit_private.cleanup_duel_replays(integer)'::regprocedure) INTO ddl;
 EXECUTE replace(ddl,'DEFAULT 100','DEFAULT 99');
END
$limit$;
SELECT pg_temp.expect_replay('cleanup_duel_replays','incompatible');
ROLLBACK TO drift;
ALTER FUNCTION public.duel_replay(uuid,uuid,text,jsonb) PARALLEL SAFE;
SELECT pg_temp.expect_replay('duel_replay','unsafe-definition');
ROLLBACK TO drift;
GRANT SELECT(run_lo) ON runnit_private.duel_replays TO authenticated;
SELECT pg_temp.expect_replay('duel_replays','unexpected-grants');
ROLLBACK TO drift;
GRANT SELECT ON runnit_private.duel_replay_sweep TO service_role;
SELECT pg_temp.expect_replay('duel_replay_sweep','unexpected-grants');
ROLLBACK TO drift;
ALTER TABLE runnit_private.duel_replays DISABLE ROW LEVEL SECURITY;
SELECT pg_temp.expect_replay('duel_replays','unsafe-storage');
ROLLBACK TO drift;
ALTER PUBLICATION supabase_realtime ADD TABLE runnit_private.duel_replays;
SELECT pg_temp.expect_replay('duel_replays','unsafe-storage');
ROLLBACK TO drift;
ALTER TRIGGER stop_duel_replays ON runnit_private.rival_contacts RENAME TO missing_trigger;
SELECT pg_temp.expect_replay('contact_stop','missing-trigger');
ROLLBACK TO drift;
ALTER TABLE runnit_private.rival_contacts DISABLE TRIGGER stop_duel_replays;
SELECT pg_temp.expect_replay('contact_stop','unsafe-trigger');
ROLLBACK TO drift;
-- Each fault is local to this savepoint. Never inspect a replay row.
ALTER TABLE runnit_private.duel_replays RENAME CONSTRAINT duel_replays_hi_fkey TO restored_profile_fk;
SELECT pg_temp.expect_replay();
ROLLBACK TO drift;
ALTER TABLE runnit_private.duel_replays DROP CONSTRAINT duel_replays_duel_id_fkey;
SELECT pg_temp.expect_replay('duel_replays','unsafe-links');
ROLLBACK TO drift;
ALTER TABLE runnit_private.duel_replays DROP CONSTRAINT duel_replays_lo_fkey,
 ADD FOREIGN KEY (lo) REFERENCES public.users(id);
SELECT pg_temp.expect_replay('duel_replays','unsafe-links');
ROLLBACK TO drift;
ALTER TABLE runnit_private.duel_replays DROP CONSTRAINT duel_replays_hi_fkey,
 ADD FOREIGN KEY (hi) REFERENCES public.duels(id) ON DELETE CASCADE;
SELECT pg_temp.expect_replay('duel_replays','unsafe-links');
ROLLBACK TO drift;
ALTER TABLE runnit_private.duel_replays ALTER COLUMN lo DROP NOT NULL;
SELECT pg_temp.expect_replay('duel_replays','unsafe-links');
ROLLBACK TO drift;
ALTER TABLE runnit_private.duel_replays DROP CONSTRAINT duel_replays_hi_fkey,
 ADD FOREIGN KEY (hi) REFERENCES public.users(id) ON DELETE CASCADE NOT VALID;
SELECT pg_temp.expect_replay('duel_replays','unsafe-links');
ROLLBACK TO drift;
ALTER TABLE runnit_private.duel_replays ALTER CONSTRAINT duel_replays_duel_id_fkey DEFERRABLE;
SELECT pg_temp.expect_replay('duel_replays','unsafe-links');
ROLLBACK TO drift;
ALTER TABLE runnit_private.duel_replays DISABLE TRIGGER ALL;
SELECT pg_temp.expect_replay('duel_replays','unsafe-links');
ROLLBACK TO drift;
ALTER TABLE public.users DISABLE TRIGGER ALL;
SELECT pg_temp.expect_replay('duel_replays','unsafe-links');
ROLLBACK TO drift;
SELECT pg_temp.expect_replay();
\echo '[sprint-consent] anonymous replay verdict closed on all 20 catalog changes, Street stayed available'

-- Only the isolated fixture. Model the catalog inside this rollback and
-- exercise the unmodified operator query. Do not install or run pg_cron.
CREATE SCHEMA cron;
CREATE TABLE cron.job(jobname text,database text,username text,active boolean,schedule text,command text);
\ir sweep_health_ci.sql
CREATE FUNCTION pg_temp.expect_sweep(job_ok boolean, fresh boolean, pending bigint)
RETURNS void LANGUAGE plpgsql AS $check$
DECLARE report record;
BEGIN
 SELECT * INTO STRICT report FROM pg_temp.sweep_report;
 IF report.scheduled IS DISTINCT FROM job_ok OR report.recent IS DISTINCT FROM fresh
 OR report.overdue IS DISTINCT FROM pending
 OR report.caught_up IS DISTINCT FROM (job_ok AND fresh AND pending=0)
 THEN RAISE EXCEPTION 'Unexpected replay cleanup health'; END IF;
END
$check$;
SELECT pg_temp.expect_sweep(false,false,0);
INSERT INTO cron.job VALUES ('runnit-replay-expiry',current_database(),'postgres',true,
 '* * * * *','SELECT runnit_private.cleanup_duel_replays(100);');
SELECT pg_temp.expect_sweep(true,false,0);
SELECT runnit_private.cleanup_duel_replays(100);
SELECT pg_temp.expect_sweep(true,true,0);
SAVEPOINT healthy;
UPDATE cron.job SET active=false;
SELECT pg_temp.expect_sweep(false,true,0);
ROLLBACK TO healthy;
INSERT INTO cron.job SELECT 'another-worker',database,username,false,schedule,command FROM cron.job;
SELECT pg_temp.expect_sweep(false,true,0);
ROLLBACK TO healthy;
UPDATE runnit_private.duel_replay_sweep SET last_ok=clock_timestamp()-interval '3 minutes';
SELECT pg_temp.expect_sweep(true,false,0);
ROLLBACK TO healthy;
INSERT INTO runnit_private.duel_replays(duel_id,lo,hi,expires_at)
 SELECT id,least(host_user_id,challenger_user_id),greatest(host_user_id,challenger_user_id),
        clock_timestamp()-interval '1 second'
 FROM public.duels WHERE id='30000000-0000-4000-8000-000000000075';
SELECT pg_temp.expect_sweep(true,true,1);
SELECT runnit_private.cleanup_duel_replays(100);
SELECT pg_temp.expect_sweep(true,true,0);
ROLLBACK;
\echo [sprint-replay-monitor] simulated schedule, duplicate, pause, stale sweep and backlog verified
\echo [sprint-replay-catalog] restored match and twenty isolated drift probes verified
