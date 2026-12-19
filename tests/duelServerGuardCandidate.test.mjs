import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const candidate = read('db/release-candidates/duel_result_guard.sql');
const previous = read('supabase/migrations/20261116_005_complete_duel_for_both_players.sql');
test('staged RPC keeps auth, lock, idempotency, completion and grants', () => {
  for (const marker of ['auth.uid()', 'FOR UPDATE', 'IF FOUND THEN RETURN v_result; END IF',
    "v_duel.status IS DISTINCT FROM 'matched'", "SET status='completed'",
    'FROM PUBLIC, anon;', 'TO authenticated;', 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE']) {
    assert.ok(previous.includes(marker)); assert.ok(candidate.includes(marker));
  }
  assert.ok(candidate.indexOf('IF FOUND THEN RETURN v_result; END IF') < candidate.indexOf('v_elapsed_ms :='));
});
test('staged server guard uses database-owned target and start time', () => {
  const retry = candidate.indexOf('IF FOUND THEN RETURN v_result; END IF');
  const target = candidate.indexOf('v_duel.target_distance_m NOT IN (50,60,100)');
  assert.ok(retry > 0 && retry < target && target < candidate.indexOf('INSERT INTO public.duel_results'));
  assert.ok(!candidate.includes('v_duel.target_distance_m NOT IN (50,60,75,100)'));
  assert.match(candidate,/statement_timestamp\(\) - v_duel.start_at/);
  assert.match(candidate,/p_time_ms < CEIL\(v_duel.target_distance_m \* 1000.0 \/ 15\)/);
  assert.match(candidate,/p_time_ms > v_elapsed_ms \+ 2000/);
});
test('staged diagnostics whitelist does not insert arbitrary JSON or claim verification', () => {
  assert.match(candidate,/jsonb_each\(p_metrics_json\)/);
  assert.match(candidate,/p_distance_m, v_diagnostics\s+\) RETURNING/);
  assert.doesNotMatch(candidate,/p_distance_m, p_metrics_json\s+\) RETURNING/);
  assert.match(candidate,/"verification":"unverified"/);
  assert.match(candidate,/p_max_speed_mps NOT BETWEEN 0 AND 15/);
});

test('staged duel creation grants exclude client-controlled clock and ready state', () => {
  assert.match(candidate,/REVOKE INSERT ON TABLE public.duels FROM PUBLIC, anon, authenticated/);
  assert.match(candidate,/GRANT INSERT \(host_user_id, location, max_distance_km, target_distance_m, status\)\s+ON TABLE public.duels TO authenticated/);
  assert.match(candidate,/REVOKE UPDATE ON TABLE public.duels FROM PUBLIC, anon, authenticated/);
  assert.match(candidate,/GRANT UPDATE \(status\) ON TABLE public.duels TO authenticated/);
});

const sessionCandidate = read('db/release-candidates/session_access_guard.sql');
test('session-gated finish delegates to the single private canonical implementation', () => {
  const wrapper = sessionCandidate.split('$finish$')[1];
  assert.match(candidate,/CREATE OR REPLACE FUNCTION runnit_private\.submit_duel_result_core\(/);
  assert.match(candidate,/REVOKE ALL ON FUNCTION runnit_private\.submit_duel_result_core\([^\n]+\)\s+FROM PUBLIC, anon, authenticated/);
  assert.match(wrapper,/IF NOT runnit_session_private\.has_live_session\(\) THEN/);
  assert.ok(wrapper.indexOf('has_live_session()') < wrapper.indexOf('RETURN runnit_private.submit_duel_result_core('));
  assert.doesNotMatch(wrapper,/\b(?:INSERT INTO|UPDATE public\.|DELETE FROM|jsonb_each\()/i);
  assert.equal(wrapper.split('RETURN runnit_private.submit_duel_result_core(').length,2);
  assert.equal((candidate.match(/INSERT INTO public\.duel_results/g)||[]).length,1);
  assert.match(candidate,/RETURN runnit_private\.submit_duel_result_core\(/);
  assert.match(candidate,/e\.key = 'stepCounterVersion' AND e\.value = '"live-peak-sprint-v1"'/);
});


test('fresh finish checks the session after the duel lock and gates only new results', () => {
  const wrapper = sessionCandidate.split('$finish$')[1];
  const order = [
    'has_live_session()', 'FROM public.duels WHERE id = p_duel_id FOR UPDATE;',
    'Not a duel participant', 'u.id = v_actor FOR KEY SHARE NOWAIT;',
    "s.id = (auth.jwt()->>'session_id')::uuid AND s.user_id = v_actor", 'FOR SHARE NOWAIT;',
    'IF NOT FOUND OR v_session_end <= clock_timestamp() THEN',
    'IF NOT EXISTS(SELECT FROM public.duel_results WHERE duel_id=p_duel_id AND user_id=v_actor) THEN',
    'v_duel.target_distance_m = 60 AND NOT runnit_session_private.supports_sprint_60()',
    "v_duel.start_at <= clock_timestamp() - interval '4 hours'",
    'RETURN runnit_private.submit_duel_result_core(',
  ];
  let last = -1;
  for (const step of order) {
    const offset = wrapper.indexOf(step);
    assert.ok(offset > last, step);
    last = offset;
  }
  const transition = read('db/release-candidates/sprint_transition_preflight.sql');
  const digest = createHash('sha256').update(wrapper).digest('hex');
  assert.ok(transition.includes("('fresh','public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',true,true,false,'" + digest + "')"));
});

test('new finishes respect the existing cleanup deadline without losing idempotent retries', () => {
  const cleanup = read('db/one_active_event_60min_cron.sql');
  assert.match(cleanup,/start_at <= now\(\) - interval '4 hours'/);
  const boundary = "v_duel.start_at <= statement_timestamp() - interval '4 hours'";
  const retry = candidate.indexOf('IF FOUND THEN RETURN v_result; END IF');
  const deadline = candidate.indexOf(boundary);
  const insert = candidate.indexOf('INSERT INTO public.duel_results');
  assert.ok(retry >= 0 && retry < deadline && deadline < insert);
  assert.match(candidate,/Duel finish recovery window expired' USING ERRCODE='23514'/);
});
