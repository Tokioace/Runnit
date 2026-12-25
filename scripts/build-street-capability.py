"""Print the final Street RPC candidate for review. Never connect or commit."""
from pathlib import Path
import re

SOURCE = Path(__file__).resolve().parents[1] / 'db/release-candidates'


def candidate(inventory, clock=None, replay=None, results=None):
    # Keep private reports out of the API. Recheck at call time,
    # including after a partial rollback between export and upload.
    query = inventory.strip()
    statements = re.sub(r'(?m)^\s*--[^\n]*', '', query).strip()
    if (not statements.startswith('WITH expected(') or not query.endswith('FROM contract;')
            or ';' in statements[:-1] or '$' in query or '\\' in query):
        raise ValueError('Unexpected Street inventory boundary')
    if clock is None:
        clock = (SOURCE / 'duel_server_clock_preflight.sql').read_text(encoding='utf-8')
    # Strip full-line comments including the description of the SQL delimiter.
    timing = re.sub(r'(?m)^\s*--[^\n]*', '', clock).strip()
    if (not timing.startswith('WITH expected AS (') or not timing.endswith('AND p.pronargs=0;')
            or ';' in timing[:-1] or '$' in timing or '\\' in timing):
        raise ValueError('Unexpected clock inventory boundary')
    if results is None:
        results = (SOURCE / 'duel_result_preflight.sql').read_text(encoding='utf-8')
    finish = re.sub(r'(?m)^\s*--[^\n]*', '', results).strip()
    if (not finish.startswith('SELECT EXISTS (') or not finish.endswith(') AS results_ready;')
            or ';' in finish[:-1] or '$' in finish or '\\' in finish):
        raise ValueError('Unexpected duel result inventory boundary')
    if replay is None:
        replay = (SOURCE / 'duel_replay_preflight.sql').read_text(encoding='utf-8')
    paired = re.sub(r'(?m)^\s*--[^\n]*', '', replay).strip()
    if (not paired.startswith('WITH roles AS (') or not paired.endswith('FROM checks;')
            or ';' in paired[:-1] or '$' in paired or '\\' in paired):
        raise ValueError('Unexpected replay inventory boundary')
    return """-- Install last, within the reviewed Street upgrade transaction.
-- Do not replace another function or publish an ambiguous PostgREST name.
DO $install$
DECLARE fn oid;
BEGIN
 IF current_user <> 'postgres' OR EXISTS (
   SELECT FROM pg_catalog.pg_proc
   WHERE pronamespace='public'::regnamespace AND proname IN ('runnit_street_capability','runnit_replay_capability')
 ) THEN RAISE EXCEPTION 'Unexpected Street capability context'; END IF;
CREATE FUNCTION public.runnit_street_capability() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog
AS $street$
SELECT CASE WHEN all_signatures_match AND clock_ready AND results_ready THEN 'runnit/street-v7'::text END
FROM (
""" + query[:-1] + """
) AS inventory
CROSS JOIN (
 SELECT count(*)=1 AND bool_and(clock_status='matched') AS clock_ready
 FROM (
""" + timing[:-1] + """
 ) AS timing
) AS calibration
CROSS JOIN (
""" + finish[:-1] + """
) AS finish
$street$;
REVOKE ALL ON FUNCTION public.runnit_street_capability() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.runnit_street_capability() TO anon;
 fn := 'public.runnit_street_capability()'::regprocedure;
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v7'
 OR NOT pg_catalog.has_function_privilege('anon',fn,'EXECUTE')
 OR pg_catalog.has_function_privilege('authenticated',fn,'EXECUTE')
 OR pg_catalog.has_function_privilege('service_role',fn,'EXECUTE')
 OR EXISTS (
  SELECT FROM pg_catalog.pg_proc p CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) a
  WHERE p.oid=fn AND a.grantee<>p.proowner
    AND (a.grantee<>'anon'::regrole OR a.is_grantable)
 ) THEN RAISE EXCEPTION 'Street capability unavailable or unexpected access'; END IF;
-- Optional. A build without shared replay must still work when replay
-- storage is absent. Never grant a build client access to the private schema.
CREATE FUNCTION public.runnit_replay_capability() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog
AS $replay$
SELECT CASE WHEN replay_match THEN 'runnit/replay-v2'::text END
FROM (
""" + paired[:-1] + """
) AS inventory
$replay$;
REVOKE ALL ON FUNCTION public.runnit_replay_capability() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.runnit_replay_capability() TO anon;
 fn := 'public.runnit_replay_capability()'::regprocedure;
 IF NOT pg_catalog.has_function_privilege('anon',fn,'EXECUTE')
 OR pg_catalog.has_function_privilege('authenticated',fn,'EXECUTE')
 OR pg_catalog.has_function_privilege('service_role',fn,'EXECUTE')
 OR EXISTS (
  SELECT FROM pg_catalog.pg_proc p CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) a
  WHERE p.oid=fn AND a.grantee<>p.proowner
    AND (a.grantee<>'anon'::regrole OR a.is_grantable)
 ) THEN RAISE EXCEPTION 'Unexpected replay capability access'; END IF;
END
$install$;"""


if __name__ == '__main__':
    print(candidate((SOURCE / 'street_contract_preflight.sql').read_text(encoding='utf-8')))
