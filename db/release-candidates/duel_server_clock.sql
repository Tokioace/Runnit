-- Staged candidate only. No table access or writes.
BEGIN;
CREATE OR REPLACE FUNCTION public.duel_server_clock()
RETURNS double precision
LANGUAGE sql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog
AS $clock$
  SELECT extract(epoch FROM clock_timestamp())::double precision * 1000
$clock$;
REVOKE ALL ON FUNCTION public.duel_server_clock() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.duel_server_clock() TO authenticated;
COMMIT;
