import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogueAttempts } from '../src/street/motion/studio/catalogueAttempts.ts';

function render(fails, visible = [2, 1, 0]) {
  const attempts = createCatalogueAttempts();
  const calls = [];
  let missing = visible;
  while (calls.length < 20) {
    const next = attempts.next(missing);
    if (next === undefined) break;
    calls.push(next);
    const success = !fails(next, calls.length);
    attempts.complete(next, success);
    if (success) missing = missing.filter(index => index !== next);
  }
  return { calls, missing };
}

test('two lost readbacks let neighbours render, then recover the selected tile', () => {
  assert.deepEqual(render((_, n) => n <= 2), { calls:[2, 2, 1, 0, 2], missing:[] });
});

test('one broken preview leaves only its own numbered fallback', () => {
  assert.deepEqual(render(index => index === 2), { calls:[2, 2, 1, 0, 2], missing:[2] });
});

test('a stalled renderer stops after three consecutive failures, even with more tiles', () => {
  assert.deepEqual(render(() => true), { calls:[2, 2, 1], missing:[2, 1, 0] });
  assert.deepEqual(render(() => true, [0]), { calls:[0, 0, 0], missing:[0] });
});

test('fresh visibility and selection order control each new request', () => {
  const attempts = createCatalogueAttempts();
  assert.equal(attempts.next([]), undefined);
  attempts.complete(2, false);
  attempts.complete(2, false);
  assert.equal(attempts.next([5, 6]), 5);
  attempts.complete(5, true);
  assert.equal(attempts.next([2]), 2);
  assert.equal(createCatalogueAttempts().next([2, 1]), 2);
});
