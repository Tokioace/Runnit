-- Only included by the generated rollback-only partial rehearsal.
-- Model observed beta drift; no hosted data or claim of an exact clone.
DO $fixture_guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regprocedure('public.get_duel_history_pairs(uuid[])') IS NOT NULL
 OR to_regclass('public.duel_results_owner_recent_idx') IS NOT NULL
 OR to_regclass('public.duels_active_challenger_idx') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.ghost_run_sessions'::regclass
  AND conname='runnit_ghost_state_elapsed_check')
 THEN RAISE EXCEPTION 'Unexpected partial fixture baseline'; END IF;
END
$fixture_guard$;
GRANT INSERT,UPDATE ON public.users TO authenticated;
GRANT DELETE ON public.duels,public.runner_stats_preferences TO authenticated;
GRANT INSERT,UPDATE,DELETE ON public.ghost_runs TO authenticated;
GRANT INSERT ON public.ghost_run_sessions TO authenticated;
INSERT INTO auth.users(id,email,raw_user_meta_data)
 VALUES('90000000-0000-4000-8000-000000000081','partial-beta@example.invalid','{"display_name":"Partial fixture"}');
INSERT INTO auth.sessions(id,user_id,not_after)
 VALUES('90000000-0000-4000-8000-000000000082','90000000-0000-4000-8000-000000000081',NULL);
INSERT INTO public.account_deletion_requests(user_id) VALUES('90000000-0000-4000-8000-000000000081');
INSERT INTO public.archived_personal_duel_times(user_id,occurred_at,target_distance_m,time_ms,steps_count,distance_m)
 VALUES('90000000-0000-4000-8000-000000000081',now(),50,7500,25,50);
INSERT INTO public.runner_ranking_regions(user_id,country_code)
 VALUES('90000000-0000-4000-8000-000000000081','DE');
INSERT INTO public.runner_stats_preferences(user_id,weekly_distance_goal_m)
 VALUES('90000000-0000-4000-8000-000000000081',3000);
-- Historically legal inconsistent row: adding NOT VALID must preserve it.
INSERT INTO public.ghost_run_sessions(user_id,target_distance_m,run_state,elapsed_ms,observed_distance_m,
 steps_count,gps_accepted,gps_rejected,motion_samples,motion_gaps,motion_permission)
 VALUES('90000000-0000-4000-8000-000000000081',50,'finished',NULL,50,25,10,0,100,0,'granted');
CREATE TEMP VIEW partial_beta_rows AS SELECT jsonb_build_object(
 'auth_users',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM auth.users t),
 'sessions',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM auth.sessions t),
 'users',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.users t),
 'archive',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.archived_personal_duel_times t),
 'requests',(SELECT jsonb_agg(to_jsonb(t) ORDER BY user_id) FROM public.account_deletion_requests t),
 'regions',(SELECT jsonb_agg(to_jsonb(t) ORDER BY user_id) FROM public.runner_ranking_regions t),
 'preferences',(SELECT jsonb_agg(to_jsonb(t) ORDER BY user_id) FROM public.runner_stats_preferences t),
 'ghost',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.ghost_run_sessions t)
) AS evidence;
