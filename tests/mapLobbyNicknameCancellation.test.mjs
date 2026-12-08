import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
test('obsolete optional lobby nickname reads are aborted and stale results ignored', () => {
  const effect = source.split('// Display only profile nicknames')[1].split('// Derive current user display')[0];
  assert.match(effect, /const controller = new AbortController\(\)/);
  assert.match(effect, /await withRequestDeadline\(signal => supabase\.from\('users'\)\.select\('id, username'\)\s*\.in\('id', participantIds\)\.abortSignal\(signal\), 15000, controller\.signal\)/);
  assert.match(effect, /if \(!active \|\| error/);
  assert.match(effect, /return \(\) => \{ active = false; controller.abort\(\); \}/);
});
