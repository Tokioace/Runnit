-- Staged only; requires regional_elo.sql and session_access_guard.sql.
CREATE POLICY runnit_live_session ON public.runner_ranking_regions AS RESTRICTIVE FOR ALL TO authenticated
 USING ((SELECT runnit_session_private.has_live_session()))
 WITH CHECK ((SELECT runnit_session_private.has_live_session()));
-- Remove inherited high-risk privileges, including legacy defaults.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.runner_ranking_regions FROM PUBLIC,anon,authenticated;
