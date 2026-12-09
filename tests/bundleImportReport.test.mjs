import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeBundle, assertDeferredRaceScreens } from '../scripts/bundle-import-report.mjs';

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

test('build guard requires both race screens and MapLibre outside the static entry closure', () => {
  const fixtures = {
    entry: chunk('index.js', { isEntry: true, dynamicImports: ['map.js', 'ghost.js'] }),
    map: chunk('map.js', { imports: ['maplibre.js'], modules: {'/build/src/screens/MapScreen.tsx': {}} }),
    ghost: chunk('ghost.js', { modules: {'/build/src/screens/GhostRunScreen.tsx': {}} }),
    library: chunk('maplibre.js', { modules: {'/build/node_modules/maplibre-gl/index.js': {}} }),
  };
  assert.doesNotThrow(() => assertDeferredRaceScreens(summarizeBundle(fixtures)));
  for (const eager of ['map.js', 'ghost.js', 'maplibre.js']) {
    const changed = {...fixtures, entry: {...fixtures.entry, imports: [eager]}};
    assert.throws(() => assertDeferredRaceScreens(summarizeBundle(changed)), /deferred/);
  }
  const { ghost, ...missingGhost } = fixtures;
  assert.throws(() => assertDeferredRaceScreens(summarizeBundle(missingGhost)), /GhostRunScreen/);
  const { library, ...missingLibrary } = fixtures;
  assert.throws(() => assertDeferredRaceScreens(summarizeBundle(missingLibrary)), /MapLibre/);
});

test('static MapLibre CSS is not executable MapLibre, but real eager JS still fails', () => {
  const fixtures = {
    entry: chunk('index.js', { isEntry: true, dynamicImports: ['map.js', 'ghost.js'], modules: {
      '/build/node_modules/maplibre-gl/dist/maplibre-gl.css': {},
      'C:\\work\\node_modules\\maplibre-gl\\dist\\maplibre-gl.css?direct': {},
    } }),
    map: chunk('map.js', { modules: {
      '/build/src/screens/MapScreen.tsx': {},
      '/build/node_modules/maplibre-gl/dist/maplibre-gl.js': {},
      '/build/node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url': {},
    } }),
    ghost: chunk('ghost.js', { modules: {'/build/src/screens/GhostRunScreen.tsx': {}} }),
  };
  const report = summarizeBundle(fixtures);
  const entry = report.chunks.find(row => row.entry);
  assert.equal(entry.mapLibre, false);
  assert.equal(entry.mapLibreCss, true);
  assert.equal(report.chunks.find(row => row.file === 'map.js').mapLibre, true);
  assert.doesNotThrow(() => assertDeferredRaceScreens(report));

  for (const id of ['/build/node_modules/maplibre-gl/dist/maplibre-gl.js', '/build/node_modules/maplibre-gl/dist/maplibre-gl.mjs?commonjs-proxy']) {
    const changed = {...fixtures, entry: {...fixtures.entry, modules: {...fixtures.entry.modules, [id]: {}}}};
    assert.throws(() => assertDeferredRaceScreens(summarizeBundle(changed)), /MapLibre/);
  }
  const cssOnly = {...fixtures, map: {...fixtures.map, modules: {'/build/src/screens/MapScreen.tsx': {}}}};
  assert.throws(() => assertDeferredRaceScreens(summarizeBundle(cssOnly)), /MapLibre/);
});
