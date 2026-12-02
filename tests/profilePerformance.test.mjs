import test from 'node:test';
import assert from 'node:assert/strict';
import { profilePerformance, isMissingGhostAccelerationRead } from '../src/lib/profilePerformance.ts';

const ghost = { max_speed_mps: 2.86, steps_count: 60, elapsed_ms: 30230, observed_distance_m: 50.8, motion_permission: 'granted' };
test('persisted Ghost run supplies stride and cadence without fabricating acceleration', () => {
  const p = profilePerformance([], [ghost]);
  assert.equal(p.speed, 2.86);
  assert.equal(p.acceleration, null);
  assert.equal(p.stride, 50.8 / 60);
  assert.equal(p.cadence, 60 * 60000 / 30230);
});
test('mixed runs preserve duel measurements and select largest valid values', () => {
  const p = profilePerformance([{ max_speed_mps: 8, max_accel_mps2: 4, step_length_m_avg: 1.2, steps_count: 30, time_ms: 10000 }], [ghost]);
  assert.deepEqual(p, {speed:8, acceleration:4, stride:1.2, cadence:180});
});
test('unavailable or invalid Ghost motion does not create step metrics', () => {
  for (const row of [{...ghost,motion_permission:'denied'}, {...ghost,steps_count:0}, {...ghost,steps_count:NaN}, {...ghost,elapsed_ms:0}]) {
    const p = profilePerformance([], [row]);
    assert.equal(p.stride,null);
    assert.equal(p.cadence,null);
  }
  assert.deepEqual(profilePerformance([],[]), {speed:null,acceleration:null,stride:null,cadence:null});
});

test('Ghost and duel acceleration share the existing profile quality limits', () => {
  const measured = {...ghost, max_accel_mps2: 5.25, motion_permission: 'denied'};
  assert.equal(profilePerformance([], [measured]).acceleration, 5.25);
  assert.equal(profilePerformance([{max_accel_mps2: 6}], [measured]).acceleration, 6);
  assert.equal(profilePerformance([{max_accel_mps2: 4}], [measured]).acceleration, 5.25);
  for (const value of [null, undefined, 0, .1, -1, 16, NaN, Infinity])
    assert.equal(profilePerformance([], [{...ghost, max_accel_mps2:value}]).acceleration, null);
});
test('only the exact missing Ghost acceleration column authorizes a legacy read', () => {
  const missing = {code:'42703', message:'column ghost_run_sessions.max_accel_mps2 does not exist'};
  assert.equal(isMissingGhostAccelerationRead(400,missing),true);
  for (const status of [0,401,403,404,500]) assert.equal(isMissingGhostAccelerationRead(status,missing),false);
  for (const error of [null,{...missing,code:'42501'},{...missing,message:'column ghost_run_sessions.max_speed_mps does not exist'},{...missing,message:'column duel_results.max_accel_mps2 does not exist'}])
    assert.equal(isMissingGhostAccelerationRead(400,error),false);
});
