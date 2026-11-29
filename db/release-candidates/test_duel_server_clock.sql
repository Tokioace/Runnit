-- Disposable CI database only.
\ir duel_server_clock.sql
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
DROP FUNCTION public.duel_server_clock();
