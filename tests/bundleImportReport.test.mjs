import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBundle } from '../scripts/bundle-import-report.mjs';

const chunk = (fileName, options = {}) => ({
  type: 'chunk', fileName, code: 'abc', isEntry: false,
  imports: [], dynamicImports: [], modules: {}, ...options,
});

test('bundle report counts the transitive static entry closure once, including cycles', () => {
  const report = summarizeBundle({
    entry: chunk('entry.js', { isEntry: true, imports: ['shared.js', 'external'], dynamicImports: ['map.js'] }),
    otherEntry: chunk('second.js', { isEntry: true, imports: ['shared.js'] }),
    shared: chunk('shared.js', { imports: ['entry.js'], code: 'é' }),
    map: chunk('map.js', { imports: ['shared.js', 'map-shared.js'] }),
    mapShared: chunk('map-shared.js'),
    worker: { type: 'asset', fileName: 'worker.js', source: 'abc' },
    css: { type: 'asset', fileName: 'style.css', source: 'abc' },
  });
  assert.equal(report.initialJsBytes, 8);
  assert.equal(report.nonInitialJsBytes, 6);
  assert.deepEqual(report.chunks.filter(row => row.initial).map(row => row.file), ['entry.js', 'second.js', 'shared.js']);
  const entry = report.chunks.find(row => row.entry && row.file === 'entry.js');
  assert.deepEqual(entry.imports, ['shared.js']);
  assert.deepEqual(entry.dynamicImports, ['map.js']);
  assert.equal(report.chunks.length, 5);
});

test('bundle report identifies both race screens and MapLibre without leaking module paths', () => {
  const report = summarizeBundle({
    entry: chunk('index.js', { isEntry: true, modules: {
      '/private/build/src/screens/MapScreen.tsx': {},
      'C:\\work\\src\\screens\\GhostRunScreen.tsx': {},
      '/private/build/src/screens/GhostRunScreen.tsx?query': {},
      '/private/build/node_modules/maplibre-gl/dist/maplibre-gl.js': {},
      '/private/build/src/lib/secret-config.ts': {},
    } }),
  });
  assert.deepEqual(report.chunks[0].screens, ['GhostRunScreen.tsx', 'MapScreen.tsx']);
  assert.equal(report.chunks[0].mapLibre, true);
  assert.doesNotMatch(JSON.stringify(report), /private|secret-config|work/);
});

test('a chunk reached by both static and dynamic edges remains initial', () => {
  const report = summarizeBundle({
    entry: chunk('index.js', { isEntry: true, imports: ['shared.js'], dynamicImports: ['shared.js'] }),
    shared: chunk('shared.js'),
  });
  assert.equal(report.initialJsBytes, 6);
  assert.equal(report.nonInitialJsBytes, 0);
});
