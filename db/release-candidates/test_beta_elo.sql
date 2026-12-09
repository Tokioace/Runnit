-- Run immediately after concurrent finish fixture, in disposable PostgreSQL only.
BEGIN;
\ir beta_ranking_guard.sql
\ir beta_elo.sql
DO $eligibility$
BEGIN
 IF has_function_privilege('anon','runnit_private.beta_eligible_duels()','EXECUTE') OR has_function_privilege('authenticated','runnit_private.beta_eligible_duels()','EXECUTE') THEN RAISE EXCEPTION 'private eligibility exposed'; END IF;
 IF (SELECT count(*) FROM runnit_private.beta_eligible_duels())<>1 THEN RAISE EXCEPTION 'unexpected eligible duel count'; END IF;
END
$eligibility$;
-- Replay must be read-only, deterministic and inaccessible as a private RPC.
DO $replay_contract$
BEGIN
 IF has_function_privilege('anon','runnit_private.replay_beta_elo()','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.replay_beta_elo()','EXECUTE')
 OR has_function_privilege('anon','runnit_private.beta_record_scores(integer)','EXECUTE')
 OR has_function_privilege('authenticated','runnit_private.beta_record_scores(integer)','EXECUTE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR has_schema_privilege('authenticated','runnit_private','USAGE') THEN
  RAISE EXCEPTION 'private ranking internals exposed';
 END IF;
END
$replay_contract$;
CREATE TEMP TABLE replay_before AS SELECT * FROM runnit_private.replay_beta_elo();
SET ROLE anon;
DO $test$
BEGIN
 IF (SELECT count(*) FROM public.list_beta_runnit_elo(10)) <> 2 THEN RAISE EXCEPTION 'missing paired ratings'; END IF;
 IF (SELECT rating FROM public.list_beta_runnit_elo(10) WHERE rank_position=1) IS DISTINCT FROM 1016 THEN RAISE EXCEPTION 'wrong winner Elo'; END IF;
 IF (SELECT rating FROM public.list_beta_runnit_elo(10) WHERE rank_position=2) IS DISTINCT FROM 984 THEN RAISE EXCEPTION 'wrong loser Elo'; END IF;
 IF (SELECT count(*) FROM public.list_beta_runnit_elo(1)) <> 1 THEN RAISE EXCEPTION 'guest limit ignored'; END IF;
 IF EXISTS (SELECT 1 FROM public.list_beta_runnit_elo(10) WHERE upset_wins<>0 OR races_count<>1) THEN RAISE EXCEPTION 'invalid counts'; END IF;
END
$test$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('test.actor','00000000-0000-4000-8000-000000000012',true);
DO $test$
BEGIN
 IF (SELECT count(*) FROM public.list_beta_runnit_elo(1)) <> 2 THEN RAISE EXCEPTION 'own rank beyond cutoff missing'; END IF;
END
$test$;
RESET ROLE;
UPDATE public.users SET leaderboard_opt_in=false WHERE id='00000000-0000-4000-8000-000000000012';
SET ROLE authenticated;
DO $test$
BEGIN
 IF (SELECT count(*) FROM public.list_beta_runnit_elo(10)) <> 1 THEN RAISE EXCEPTION 'private player exposed'; END IF;
END
$test$;
RESET ROLE;
DO $replay_after$
BEGIN
 IF EXISTS (
 (SELECT * FROM replay_before EXCEPT ALL SELECT * FROM runnit_private.replay_beta_elo())
 UNION ALL
 (SELECT * FROM runnit_private.replay_beta_elo() EXCEPT ALL SELECT * FROM replay_before)
 ) THEN RAISE EXCEPTION 'ranking reads or consent changed replay'; END IF;
 IF (SELECT count(*) FROM runnit_private.beta_eligible_duels())<>1 THEN
  RAISE EXCEPTION 'ranking reads changed eligibility';
 END IF;
END
$replay_after$;
ROLLBACK;
