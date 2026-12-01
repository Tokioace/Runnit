import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { motionEventSample } from '../src/lib/duelMotionEvidence.ts';

test('ghost motion uses race start epoch and preserves capture time', () => {
  const start = 1800000000000;
  const monoStart = 12000;
  const event = {timeStamp: monoStart + 125, acceleration: {x: 3, y: 4, z: 0}};
  const sample = motionEventSample(event, start - monoStart, monoStart + 300);
  assert.equal(sample.timestampMs, start + 125);
  const before = motionEventSample({...event, timeStamp: monoStart - 1}, start - monoStart, monoStart + 300);
  assert.ok(before.timestampMs < start);
  const source = readFileSync(new URL('../src/screens/GhostRunScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('motionEventSample(event, start - monoStart, performance.now())'));
  assert.ok(source.includes('if (!sample || sample.timestampMs < start) return;'));
});
