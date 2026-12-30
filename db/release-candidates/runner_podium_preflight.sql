-- Before runner_podium.sql. Catalog only, no account data or application calls.
-- Empty arrays mean the names and basic prerequisites match. They do not
-- validate function bodies, prove an upgrade or authorize an installation.
WITH required(signature) AS (VALUES
 ('runnit_private.beta_time_plausible(integer,integer,timestamptz,timestamptz)'),
 ('runnit_private.beta_eligible_pairs()'),
 ('runnit_private.beta_eligible_performances()'),
 ('runnit_private.beta_record_scores(integer)'),
 ('runnit_private.validate_ranking_scope(text,text,text)'),
 ('runnit_session_private.has_live_session()')
), checks(label, ok) AS (VALUES
 ('regions', pg_catalog.to_regclass('public.runner_ranking_regions') IS NOT NULL),
 ('profile_link', EXISTS(
    SELECT FROM pg_catalog.pg_constraint
    WHERE conrelid=pg_catalog.to_regclass('public.users')
      AND confrelid=pg_catalog.to_regclass('auth.users')
      AND conname='runnit_profile_auth_identity_fk'
      AND contype='f' AND confdeltype='c' AND convalidated)),
 ('private_schema', NOT pg_catalog.has_schema_privilege(
    pg_catalog.to_regrole('anon'),pg_catalog.to_regnamespace('runnit_private'),'USAGE')
   AND NOT pg_catalog.has_schema_privilege(
    pg_catalog.to_regrole('authenticated'),pg_catalog.to_regnamespace('runnit_private'),'USAGE')),
 ('unused_table', pg_catalog.to_regclass('runnit_private.podium_looks') IS NULL),
 ('unused_trigger', NOT EXISTS(
    SELECT FROM pg_catalog.pg_trigger WHERE tgrelid=pg_catalog.to_regclass('public.users')
      AND tgname='runnit_withdraw_podium_look')),
 ('unused_functions', NOT EXISTS(
    SELECT FROM pg_catalog.pg_proc WHERE
     (pronamespace=pg_catalog.to_regnamespace('public')
      AND proname IN ('list_runnit_sprint_page','list_runnit_record_page','runnit_podium_look'))
     OR (pronamespace=pg_catalog.to_regnamespace('runnit_private')
      AND proname IN ('valid_podium_look','withdraw_podium_look'))))
)
SELECT ARRAY(SELECT signature FROM required
  WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_proc
    WHERE oid=pg_catalog.to_regprocedure(signature) AND prokind='f')
  ORDER BY signature) AS missing_functions,
 ARRAY(SELECT label FROM checks WHERE ok IS NOT TRUE ORDER BY label) AS failed_checks;
