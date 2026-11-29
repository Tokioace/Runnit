import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateDuelClock, duelServerNow } from '../src/lib/duelClock.ts';

test('independent monotonic origins converge on the same server clock', () => {
  const epoch = 1800000000000;
  const a = estimateDuelClock(100, 140, epoch);
  const b = estimateDuelClock(9000, 9200, epoch);
  assert.equal(duelServerNow(a, 1120), epoch + 1000);
  assert.equal(duelServerNow(b, 10100), epoch + 1000);
  assert.equal(a.uncertaintyMs, 20);
  assert.equal(b.uncertaintyMs, 100);
});
test('reject invalid, reversed and excessively delayed samples', () => {
  for (const args of [[NaN, 10, 1000], [10, 9, 1000], [0, 2001, 1000], [0, 10, Infinity], [-1, 10, 1000], [0, 10, 0]]) {
    assert.equal(estimateDuelClock(...args), null);
  }
  const sample = estimateDuelClock(10, 20, 1000);
  assert.equal(duelServerNow(sample, 14), null);
  assert.equal(duelServerNow(sample, NaN), null);
});
test('asymmetric transit remains within half round-trip uncertainty', () => {
  const sample = estimateDuelClock(0, 100, 10000);
  const estimated = duelServerNow(sample, 100);
  for (const trueTime of [10000, 10020, 10100]) {
    assert.ok(Math.abs(estimated - trueTime) <= sample.uncertaintyMs);
  }
});
