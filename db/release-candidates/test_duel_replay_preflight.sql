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
SELECT pg_temp.expect_replay();
ROLLBACK;
\echo [sprint-replay-catalog] restored match and twelve isolated drift probes verified
