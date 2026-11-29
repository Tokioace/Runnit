import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
test('all three expiry feeds avoid filtering when no event expires', () => {
  const block = source.split('const pruneExpired = () => {')[1].split('pruneExpired();')[0];
  for (const setter of ['setOpenRuns', 'setHostedOpenDuels', 'setRegionalRuns']) {
    const body = block.split(setter + '(previous => {')[1].split('});')[0];
    assert.match(body, /if \(!previous\.some\(run => run\.expiresAt && !isOpenEventAvailable\(run\.expiresAt, now\)\)\) return previous;/);
    assert.match(body, /return previous\.filter\(run => !run\.expiresAt \|\| isOpenEventAvailable\(run\.expiresAt, now\)\);/);
    assert.ok(body.indexOf('previous.some') < body.indexOf('previous.filter'));
  }
});
