-- RELEASE CANDIDATE: disposable CI only; install after session_access_guard.sql.
-- Install only after the canonical session-protected get_duel_results(uuid).
-- No new definer, table access, role bypass, or replicated participant policy.
DO $guard$
BEGIN
 IF (current_database() NOT IN ('runnit_test','runnit_schema_test') AND (
     current_database()<>'runnit_951_restored' OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
     OR current_setting('test.upgrade_restored_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
     OR current_setting('runnit.sprint_upgrade_xid',true) IS DISTINCT FROM pg_current_xact_id()::text))
 OR current_user <> 'postgres'
 OR to_regprocedure('runnit_session_private.has_live_session()') IS NULL
 OR to_regprocedure('public.get_duel_results(uuid)') IS NULL THEN
  RAISE EXCEPTION 'Disposable session-guarded CI fixture required';
 END IF;
END
$guard$;

CREATE FUNCTION public.get_duel_history_pairs(p_duel_ids uuid[])
RETURNS TABLE(duel_id uuid, results jsonb)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = 'pg_catalog'
AS $batch$
BEGIN
 -- Use the existing session guard; a revoked or mismatched JWT cannot
 -- trigger an expensive fan-out, even when the supplied ID list is empty.
 IF NOT runnit_session_private.has_live_session() THEN
  RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
 END IF;
 IF p_duel_ids IS NULL OR cardinality(p_duel_ids)>150
 OR COALESCE(array_ndims(p_duel_ids),1)<>1 THEN
  RAISE EXCEPTION 'Expected at most 150 duel IDs' USING ERRCODE = '22023';
 END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_duel_ids) AS item(id) WHERE item.id IS NULL)
 OR (SELECT count(DISTINCT item.id) FROM unnest(p_duel_ids) AS item(id))<>cardinality(p_duel_ids) THEN
  RAISE EXCEPTION 'Expected distinct non-null duel IDs' USING ERRCODE = '22023';
 END IF;

 -- Each requested ID produces exactly one envelope, even for an absent
 -- or inaccessible duel. IDs are echoed input, not a proof of existence.
 -- Reuse the authorized single-duel RPC and expose only PairedResult fields.
 -- Do not truncate malformed pairs: existing client validation needs to
 -- distinguish incomplete/contradictory results from verified outcomes.
 RETURN QUERY
 SELECT requested.id,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'user_id', r.user_id, 'username', r.username, 'time_ms', r.time_ms
          ) ORDER BY r.created_at, r.user_id)
          FROM public.get_duel_results(requested.id) AS r
        ), '[]'::jsonb)
 FROM unnest(p_duel_ids) WITH ORDINALITY AS requested(id, position)
 ORDER BY requested.position;
END
$batch$;
REVOKE ALL ON FUNCTION public.get_duel_history_pairs(uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_duel_history_pairs(uuid[]) TO authenticated;
