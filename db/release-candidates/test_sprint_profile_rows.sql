-- Only included by the guarded synthetic 951 restore tests, in a transaction.
-- Exercise both account views and both mismatched sessions. No row output.
DO $profiles$
DECLARE
 a constant uuid := '00000000-0000-4000-8000-000000000071';
 b constant uuid := '00000000-0000-4000-8000-000000000072';
 actor uuid;
 login record;
 valid boolean;
BEGIN
 IF current_user<>'authenticated' OR current_database() NOT IN ('runnit_951_source','runnit_951_restored')
    OR inet_client_addr() IS NOT NULL
 THEN RAISE EXCEPTION 'Isolated profile check required'; END IF;
 FOREACH actor IN ARRAY ARRAY[a,b] LOOP
  FOR login IN SELECT * FROM (VALUES
   (a,'10000000-0000-4000-8000-000000000071'),(b,'10000000-0000-4000-8000-000000000072')
  ) s(owner_id,sid) LOOP
   PERFORM set_config('test.actor',actor::text,true),set_config('test.session',login.sid,true);
   valid := actor=login.owner_id;
   IF auth.uid() IS DISTINCT FROM actor OR
      runnit_session_private.has_live_session() IS DISTINCT FROM valid
   THEN RAISE EXCEPTION 'Unexpected profile session'; END IF;

   -- Only the first runner saved a region and an archived personal time.
   IF (SELECT count(*) FROM public.runner_ranking_regions)<>(CASE WHEN valid AND actor=a THEN 1 ELSE 0 END)
      OR (SELECT count(*) FROM public.archived_personal_duel_times)<>(CASE WHEN valid AND actor=a THEN 1 ELSE 0 END)
      OR (valid AND actor=a AND (
       NOT EXISTS (SELECT FROM public.runner_ranking_regions WHERE user_id=a AND country_code='ZZ'
         AND city_id='osm:N:951' AND city_name='Recovery')
       OR NOT EXISTS (SELECT FROM public.archived_personal_duel_times WHERE user_id=a
         AND target_distance_m=100 AND time_ms=14712 AND steps_count=51 AND distance_m=100.25)))
   THEN RAISE EXCEPTION 'Unexpected private region or archive after recovery'; END IF;
   -- Only the second runner submitted a request. No erasure worker is run.
   IF (SELECT count(user_id) FROM public.account_deletion_requests)<>(CASE WHEN valid AND actor=b THEN 1 ELSE 0 END)
      OR (valid AND actor=b AND NOT EXISTS (SELECT user_id FROM public.account_deletion_requests
          WHERE user_id=b AND requested_at='2026-12-01 09:00:00+00'::timestamptz))
   THEN RAISE EXCEPTION 'Unexpected deletion request visibility'; END IF;

   -- The historical city leaderboard is visible to both valid sessions.
   -- Its projection must omit the owner's ID and coordinates.
   IF (SELECT count(*) FROM public.get_top_ghost_runs('Recovery',10))<>(CASE WHEN valid THEN 1 ELSE 0 END)
      OR (valid AND NOT EXISTS (SELECT FROM public.get_top_ghost_runs('Recovery',10)
         WHERE time_ms=13241 AND user_id IS NULL AND user_lat IS NULL AND user_lng IS NULL))
   THEN RAISE EXCEPTION 'Unexpected Ghost leaderboard after recovery'; END IF;
  END LOOP;
 END LOOP;
END
$profiles$;
