import test from 'node:test';
import assert from 'node:assert/strict';
import { SPRINT_CODE_KEY, rememberSprintCode, readSprintCode, clearSprintCode } from '../src/lib/sprintCodeReturn.ts';

const now = 1700000000000;
const solo = '/ghost-run?mode=solo&distance=60';
function fixture() {
  const data = new Map();
  let writes = 0;
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem(key, value) { writes++; data.set(key, value); },
    removeItem(key) { writes++; data.delete(key); },
  };
  return { storage, data, writes: () => writes };
}

test('only the public sprint choice survives, for strictly less than ten minutes', () => {
  assert.equal(SPRINT_CODE_KEY, 'runnit:sprint-code-v1');
  for (const [intent, route] of [['signin', '/login'], ['signup', '/register']]) {
    for (const mode of ['solo', 'ghost']) for (const distance of [50, 60, 100]) {
      const { storage, data, writes } = fixture();
      const target = `/ghost-run?mode=${mode}&distance=${distance}`;
      rememberSprintCode(storage, intent, target, now);
      assert.deepEqual([...data], [[SPRINT_CODE_KEY, JSON.stringify([now, intent, mode, distance])]]);
      const expected = { path: route + '?next=' + encodeURIComponent(target), issuedAt: now };
      const before = writes();
      for (const offset of [0, 599999, 599999]) assert.deepEqual(readSprintCode(storage, now + offset), expected);
      for (const offset of [600000, -1]) assert.equal(readSprintCode(storage, now + offset), null);
      assert.equal(writes(), before);
    }
  }
});

test('reading a malformed marker never repairs or deletes it during render', () => {
  const { storage, data, writes } = fixture();
  assert.equal(readSprintCode(storage, now), null);
  const invalid = [
    null, {}, [], [now, 'signup', 'ghost'], [now, 'signin', 'solo', 60, 'extra'],
    [now, 'other', 'solo', 60], [now, 'signin', 'live', 60], [now, 'signin', 'solo', '60'],
    [now, 'signin', 'solo', 75], [String(now), 'signin', 'solo', 60], [now - 0.5, 'signin', 'solo', 60]
  ];
  const spaced = JSON.stringify([now, 'signup', 'solo', 60]) + ' ';
  for (const raw of ['bad json', spaced, ...invalid.map(value => JSON.stringify(value))]) {
    data.set(SPRINT_CODE_KEY, raw);
    assert.equal(readSprintCode(storage, now), null);
  }
  for (const stamp of [-1, 0, Number.MAX_SAFE_INTEGER + 1]) {
    data.set(SPRINT_CODE_KEY, JSON.stringify([stamp, 'signup', 'ghost', 50]));
    assert.equal(readSprintCode(storage, Math.max(1, stamp)), null);
  }
  assert.equal(writes(), 0);
});

test('abandoning a choice or rejecting its replacement clears only the old sprint marker', () => {
  const { storage, data } = fixture();
  data.set('unrelated', 'keep');
  for (const target of [undefined, '/home', '/ghost-run?mode=solo&distance=75', solo + '&start=1',
    solo + '&distance=100', solo + '#private', 'https://example.invalid' + solo]) {
    rememberSprintCode(storage, 'signup', solo, now);
    rememberSprintCode(storage, 'signin', target, now);
    assert.deepEqual([...data], [['unrelated', 'keep']]);
  }
  rememberSprintCode(storage, 'signin', solo, now);
  clearSprintCode(storage);
  assert.deepEqual([...data], [['unrelated', 'keep']]);
});

test('unavailable storage does not block the account form', () => {
  const deny = () => { throw Error('blocked'); };
  const storage = { getItem: deny, setItem: deny, removeItem: deny };
  assert.doesNotThrow(() => rememberSprintCode(storage, 'signin', solo, now));
  assert.equal(readSprintCode(storage, now), null);
  assert.doesNotThrow(() => clearSprintCode(storage));
  const { storage: full, data } = fixture();
  rememberSprintCode(full, 'signin', solo, now);
  rememberSprintCode({ ...full, setItem: deny }, 'signup', solo, now + 1);
  assert.equal(data.has(SPRINT_CODE_KEY), false, 'Failed update must not revive an earlier sign-in');
});
