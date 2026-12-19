-- Disposable CI database only.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'runnit_test' OR current_user<>'postgres'
 OR pg_catalog.to_regprocedure('auth.uid()') IS NULL
 OR pg_catalog.to_regrole('service_role') IS NULL
 OR pg_catalog.to_regrole('anon') IS NULL OR pg_catalog.to_regrole('authenticated') IS NULL
 THEN RAISE EXCEPTION 'Isolated duel fixture required'; END IF;
END
$guard$;
-- CI prepends CREATE TEMP VIEW to the exact standalone read-only query.
\ir clock_preflight_ci.sql
CREATE FUNCTION pg_temp.expect_clock(expected text, result_type text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $check$
DECLARE report record;
BEGIN
 SELECT * INTO STRICT report FROM pg_temp.clock_preflight;
 IF report.clock_status IS DISTINCT FROM expected
 OR report.actual_result_type IS DISTINCT FROM result_type THEN
   RAISE EXCEPTION 'Expected clock (%, %), found %',expected,result_type,to_jsonb(report);
 END IF;
END
$check$;
SELECT pg_temp.expect_clock('missing');
-- The staged candidate owns its transaction.
\ir duel_server_clock.sql
SELECT pg_temp.expect_clock('matched','double precision');
DO $test$
BEGIN
 IF has_function_privilege('anon','public.duel_server_clock()','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.duel_server_clock()','EXECUTE') THEN
   RAISE EXCEPTION 'clock privileges invalid';
 END IF;
END
$test$;
SET ROLE authenticated;
DO $test$
DECLARE before_ms double precision; sample_ms double precision; after_ms double precision;
BEGIN
 before_ms := extract(epoch FROM clock_timestamp()) * 1000;
 sample_ms := public.duel_server_clock();
 after_ms := extract(epoch FROM clock_timestamp()) * 1000;
 IF sample_ms IS NULL OR sample_ms < before_ms OR sample_ms > after_ms THEN
   RAISE EXCEPTION 'clock sample outside server bounds';
 END IF;
END
$test$;
RESET ROLE;
BEGIN;
SAVEPOINT drift;
GRANT EXECUTE ON FUNCTION public.duel_server_clock() TO authenticated WITH GRANT OPTION;
SELECT pg_temp.expect_clock('unexpected-grants','double precision');
ROLLBACK TO drift;
GRANT EXECUTE ON FUNCTION public.duel_server_clock() TO service_role;
SELECT pg_temp.expect_clock('unexpected-grants','double precision');
ROLLBACK TO drift;
GRANT EXECUTE ON FUNCTION public.duel_server_clock() TO pg_monitor;
SELECT pg_temp.expect_clock('unexpected-grants','double precision');
ROLLBACK TO drift;
GRANT EXECUTE ON FUNCTION public.duel_server_clock() TO anon;
SELECT pg_temp.expect_clock('unexpected-grants','double precision');
ROLLBACK TO drift;
REVOKE EXECUTE ON FUNCTION public.duel_server_clock() FROM authenticated;
SELECT pg_temp.expect_clock('unexpected-grants','double precision');
ROLLBACK TO drift;
CREATE FUNCTION public.duel_server_clock(integer) RETURNS integer LANGUAGE sql AS 'SELECT $1';
SELECT pg_temp.expect_clock('overloaded','double precision');
ROLLBACK;
SELECT pg_temp.expect_clock('matched','double precision');
DROP FUNCTION public.duel_server_clock();
SELECT pg_temp.expect_clock('missing');

-- A scalar clock returning integer milliseconds must never pass the contract.
BEGIN;
CREATE FUNCTION public.duel_server_clock() RETURNS bigint LANGUAGE sql AS 'SELECT 0::bigint';
SELECT pg_temp.expect_clock('incompatible','bigint');
ROLLBACK;
SELECT pg_temp.expect_clock('missing');
