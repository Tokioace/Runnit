import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/screens/ProfileScreen.tsx', import.meta.url), 'utf8');
test('profile effect cancels all three obsolete database reads', () => {
  const effect = source.slice(source.indexOf('    let active = true;'), source.indexOf('  }, [user?.id]);'));
  assert.match(effect, /const controller = new AbortController\(\)/);
  for (const table of ['duel_results', 'ghost_run_sessions', 'users']) {
    const query = effect.split("supabase.from('" + table + "')")[1]?.split(',\n')[0];
    assert.ok(query?.includes('.abortSignal(controller.signal)'), table);
  }
  assert.match(effect, /return \(\) => \{ active = false; controller\.abort\(\); \}/);
  assert.match(effect, /if \(!active\) return;/);
});
