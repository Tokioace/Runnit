import test from 'node:test';
import assert from 'node:assert/strict';
import { profilePerformance } from '../src/lib/profilePerformance.ts';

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
