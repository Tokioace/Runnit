-- The caller hashes this deterministic stream inside the disposable
-- container. Compare the same thirteen relations before and after the upgrade.
SELECT to_jsonb(u) FROM auth.users u ORDER BY id;
SELECT to_jsonb(s) FROM auth.sessions s ORDER BY id;
SELECT user_id,provider FROM auth.identities ORDER BY user_id;
\if :{?exclude_refresh}
-- Only for comparing the twelve unaffected relations around Auth rotation.
\else
SELECT id,session_id,user_id,revoked FROM auth.refresh_tokens ORDER BY id;
\endif
SELECT to_jsonb(p) FROM public.users p ORDER BY id;
SELECT to_jsonb(d) FROM public.duels d ORDER BY id;
SELECT to_jsonb(r) FROM public.duel_results r ORDER BY id;
SELECT to_jsonb(g) FROM public.ghost_run_sessions g ORDER BY id;
SELECT to_jsonb(p) FROM public.runner_stats_preferences p ORDER BY user_id;
SELECT to_jsonb(g) FROM public.ghost_runs g ORDER BY id;
SELECT to_jsonb(a) FROM public.archived_personal_duel_times a ORDER BY id;
SELECT to_jsonb(r) FROM public.runner_ranking_regions r ORDER BY user_id;
SELECT to_jsonb(d) FROM public.account_deletion_requests d ORDER BY user_id;
