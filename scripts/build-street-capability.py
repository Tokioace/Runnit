"""Print the final Street RPC candidate for review. Never connect or commit."""
from pathlib import Path
import re

SOURCE = Path(__file__).resolve().parents[1] / 'db/release-candidates'


def candidate(inventory):
    # Keep the full private report out of the API. The single reviewed
    # catalog SELECT runs at call time, including after a partial rollback.
    query = inventory.strip()
    statements = re.sub(r'(?m)^\s*--[^\n]*', '', query).strip()
    if (not statements.startswith('WITH expected(') or not query.endswith('FROM contract;')
            or ';' in statements[:-1] or '$' in query or '\\' in query):
        raise ValueError('Unexpected Street inventory boundary')
    return """-- Install last, within the reviewed Street upgrade transaction.
-- Do not replace another function or publish an ambiguous PostgREST name.
DO $install$
DECLARE fn oid;
BEGIN
 IF current_user <> 'postgres' OR EXISTS (
   SELECT FROM pg_catalog.pg_proc
   WHERE pronamespace='public'::regnamespace AND proname='runnit_street_capability'
 ) THEN RAISE EXCEPTION 'Unexpected Street capability context'; END IF;
CREATE FUNCTION public.runnit_street_capability() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog
AS $street$
SELECT CASE WHEN all_signatures_match THEN 'runnit/street-v1'::text END
FROM (
""" + query[:-1] + """
) AS inventory
$street$;
REVOKE ALL ON FUNCTION public.runnit_street_capability() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.runnit_street_capability() TO anon;
 fn := 'public.runnit_street_capability()'::regprocedure;
 IF public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v1'
 OR NOT pg_catalog.has_function_privilege('anon',fn,'EXECUTE')
 OR pg_catalog.has_function_privilege('authenticated',fn,'EXECUTE')
 OR pg_catalog.has_function_privilege('service_role',fn,'EXECUTE')
 OR EXISTS (
  SELECT FROM pg_catalog.pg_proc p CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) a
  WHERE p.oid=fn AND a.grantee<>p.proowner
    AND (a.grantee<>'anon'::regrole OR a.is_grantable)
 ) THEN RAISE EXCEPTION 'Street capability unavailable or unexpected access'; END IF;
END
$install$;"""


if __name__ == '__main__':
    print(candidate((SOURCE / 'street_contract_preflight.sql').read_text(encoding='utf-8')))
