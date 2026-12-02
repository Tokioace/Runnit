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

test('optional Ghost acceleration fallback remains owner-scoped and abortable', () => {
  const effect = source.slice(source.indexOf('    let active = true;'), source.indexOf('  }, [user?.id]);'));
  const queries = effect.split("supabase.from('ghost_run_sessions')").slice(1);
  assert.equal(queries.length,2);
  for (const query of queries) assert.match(query,/\.eq\('user_id', user.id\)\.eq\('run_state', 'finished'\)\.order\('created_at', \{ ascending: false \}\)\.limit\(200\)\.abortSignal\(controller.signal\)/);
  assert.match(effect,/if \(!active\) return;[\s\S]*const ghosts = isMissingGhostAccelerationRead\(initialGhosts.status, initialGhosts.error\)[\s\S]*: initialGhosts;\s*if \(!active\) return;/);
});

test('both Ghost profile queries include the target distance for finish-aligned stride', () => {
 const queries=source.split("supabase.from('ghost_run_sessions')").slice(1);
 assert.equal(queries.length,2);
 for (const query of queries) assert.ok(query.split(".eq('user_id'")[0].includes('target_distance_m'));
});

test('both Ghost profile reads request existing motion completeness evidence', () => {
 const queries=source.split("supabase.from('ghost_run_sessions')").slice(1);
 assert.equal(queries.length,2);
 for (const query of queries) for (const field of ['motion_samples','motion_gaps','interrupted'])
  assert.ok(query.split(".eq('user_id'")[0].includes(field),field);
});

test('profile requests existing duel motion evidence in the same owner-scoped query', () => {
 const query=source.split("supabase.from('duel_results')")[1].split(',\n')[0];
 assert.match(query,/metrics_json/);
 assert.match(query,/\.eq\('user_id', user.id\)/);
 assert.match(query,/\.abortSignal\(controller.signal\)/);
});
