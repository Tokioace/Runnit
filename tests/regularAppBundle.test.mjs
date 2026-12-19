import test from 'node:test';
import assert from 'node:assert/strict';
import { assertRegularAppBundle } from '../scripts/bundle-import-report.mjs';

function chunk(...ids) {
  return { type: 'chunk', code: '', modules: Object.fromEntries(ids.map(id => [id, { renderedLength: 100 }])) };
}

const app = '/build/src/App.tsx';
const client = 'C:\\work\\src\\lib\\supabaseClient.ts?import';
const regular = {
  main: chunk(app),
  shared: chunk(client),
  race: chunk('/build/src/street/ui/LiveSprint.tsx', '/build/src/street/api.ts'),
};

test('regular app and real client must both survive tree shaking alongside shared Street UI', () => {
  assert.doesNotThrow(() => assertRegularAppBundle(regular));
  for (const missing of ['main', 'shared']) {
    const incomplete = { ...regular, [missing]: chunk() };
    assert.throws(() => assertRegularAppBundle(incomplete), /App and Supabase/);
  }
  const empty = { ...regular, shared: chunk(client) };
  empty.shared.modules[client].renderedLength = 0;
  assert.throws(() => assertRegularAppBundle(empty), /App and Supabase/);
});

test('reject isolated client, entry and demo data in lazy chunks', () => {
  for (const id of ['C:\\work\\src\\street\\localClient.ts?import', '/src/street/Street.tsx', '/src/street/city/data.ts', '/src/street/Routes.tsx', '/src/street/useRouteSave.ts', '/src/street/deviceCourses.ts']) {
    assert.throws(() => assertRegularAppBundle({ ...regular, lazy: chunk(id) }), /preview module/);
  }
});

test('reject Street transport in regular scripts and worker assets without disclosing source', () => {
  for (const code of ['fetch("/api/street")', 'createClient(origin,"isolated-web-preview")']) {
    for (const output of [
      { ...chunk(), code },
      { type: 'asset', source: code, fileName: 'worker.mjs' },
      { type: 'asset', source: new TextEncoder().encode(code), fileName: 'worker.js' },
    ]) {
      assert.throws(() => assertRegularAppBundle({ ...regular, lazy: output }),
        { message: 'Isolated Street preview transport in regular build' });
    }
  }
});
