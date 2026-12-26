import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarizeBundle, assertDeferredScreens, assertRunnerBundle, runnerWorkerPlugins } from '../scripts/bundle-import-report.mjs';

const chunk = (fileName, options = {}) => ({
  type: 'chunk', fileName, code: 'abc', isEntry: false,
  imports: [], dynamicImports: [], modules: {}, ...options,
});

const motion = '/private/build/src/street/motion/';
const moduleChunk = (id, renderedLength = 1) =>
  chunk('lazy.js', { modules: { [id]: { renderedLength } } });
const runners = {
  creator: moduleChunk(motion + 'studio/athleteView.ts'),
  replay: moduleChunk('C:\\work\\src\\street\\motion\\studio\\teamReplay.ts?import'),
};

test('regular and isolated app builds require executable RCB2 Creator and replay modules', () => {
  for (const config of ['vite.config.ts', 'vite.street.ts']) {
    const source = readFileSync(new URL('../' + config, import.meta.url), 'utf8');
    assert.match(source, /generateBundle\([^)]*\)\s*\{[^}]*assertRunnerBundle\(bundle\)/);
    assert.match(source, /worker:\s*\{\s*plugins:\s*runnerWorkerPlugins\s*\}/);
  }
  assert.doesNotThrow(() => assertRunnerBundle(runners));
  for (const [part, name] of [['creator', 'athleteView'], ['replay', 'teamReplay']]) {
    const id = motion + 'studio/' + name + '.ts';
    for (const replacement of [
      chunk('empty.js'), moduleChunk(id, 0), moduleChunk(id + '?raw'), moduleChunk(id + '?url'),
    ]) {
      assert.throws(() => assertRunnerBundle({ ...runners, [part]: replacement }),
        { message: 'Missing RCB2 runner module: studio/' + name + '.ts' });
    }
  }
});

test('neither a lazy chunk nor a separately built worker can restore a legacy body', () => {
  const [worker] = runnerWorkerPlugins();
  assert.doesNotThrow(() => worker.generateBundle({}, { sound: moduleChunk(motion + 'stadiumWorker.ts') }));
  for (const name of [
    'studio/renderer.ts', 'studio/mesh.ts', 'studio/profileReplay.ts',
    'studio/profileStadium.ts', 'studio/replayHead.ts', 'Sprinter.tsx',
  ]) {
    const id = (motion + name).replaceAll('/', '\\') + '?private';
    const legacy = moduleChunk(id);
    const error = { message: 'Legacy runner in app bundle: ' + name };
    assert.throws(() => assertRunnerBundle({ ...runners, legacy }), error);
    assert.throws(() => worker.generateBundle({}, { legacy }), error);
    assert.doesNotThrow(() => assertRunnerBundle({ ...runners, removed: moduleChunk(id, 0) }));
  }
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

// Independent fixture list: keep diagnostic and secondary routes present when
// exercising the same guard that also protects the two race screens.
const optionalChunks = Object.fromEntries([
  'GpsLabScreen', 'GpsFieldTestScreen', 'StrideCalibrationScreen',
  'FusionLabScreen', 'SprintArenaLabScreen', 'NativeSensorScreen',
  'StatsScreen', 'LeaderboardScreen', 'ProfileScreen',
].map(screen => [screen, chunk(screen + '.js', {
  modules: {['/build/src/screens/' + screen + '.tsx']: {}},
})]));

test('build guard requires both race screens and MapLibre outside the static entry closure', () => {
  const fixtures = {
    ...optionalChunks,
    entry: chunk('index.js', { isEntry: true, dynamicImports: ['map.js', 'ghost.js'] }),
    map: chunk('map.js', { imports: ['maplibre.js'], modules: {'/build/src/screens/MapScreen.tsx': {}} }),
    ghost: chunk('ghost.js', { modules: {'/build/src/screens/GhostRunScreen.tsx': {}} }),
    library: chunk('maplibre.js', { modules: {'/build/node_modules/maplibre-gl/index.js': {}} }),
  };
  assert.doesNotThrow(() => assertDeferredScreens(summarizeBundle(fixtures)));
  for (const eager of ['map.js', 'ghost.js', 'maplibre.js']) {
    const changed = {...fixtures, entry: {...fixtures.entry, imports: [eager]}};
    assert.throws(() => assertDeferredScreens(summarizeBundle(changed)), /deferred/);
  }
  const { ghost, ...missingGhost } = fixtures;
  assert.throws(() => assertDeferredScreens(summarizeBundle(missingGhost)), /GhostRunScreen/);
  const { library, ...missingLibrary } = fixtures;
  assert.throws(() => assertDeferredScreens(summarizeBundle(missingLibrary)), /MapLibre/);
});

test('static MapLibre CSS is not executable MapLibre, but real eager JS still fails', () => {
  const fixtures = {
    ...optionalChunks,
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
  assert.doesNotThrow(() => assertDeferredScreens(report));

  for (const id of ['/build/node_modules/maplibre-gl/dist/maplibre-gl.js', '/build/node_modules/maplibre-gl/dist/maplibre-gl.mjs?commonjs-proxy']) {
    const changed = {...fixtures, entry: {...fixtures.entry, modules: {...fixtures.entry.modules, [id]: {}}}};
    assert.throws(() => assertDeferredScreens(summarizeBundle(changed)), /MapLibre/);
  }
  const cssOnly = {...fixtures, map: {...fixtures.map, modules: {'/build/src/screens/MapScreen.tsx': {}}}};
  assert.throws(() => assertDeferredScreens(summarizeBundle(cssOnly)), /MapLibre/);
});

test('all optional diagnostic and secondary screens must remain deferred, present and unique', () => {
  const fixtures = {
    ...optionalChunks,
    entry: chunk('index.js', {isEntry: true, dynamicImports: [
      'map.js', 'ghost.js', ...Object.values(optionalChunks).map(c => c.fileName),
    ]}),
    map: chunk('map.js', {modules: {
      '/build/src/screens/MapScreen.tsx': {},
      '/build/node_modules/maplibre-gl/dist/maplibre-gl.js': {},
    }}),
    ghost: chunk('ghost.js', {modules: {'/build/src/screens/GhostRunScreen.tsx': {}}}),
  };
  assert.doesNotThrow(() => assertDeferredScreens(summarizeBundle(fixtures)));
  for (const [screen, diagnostic] of Object.entries(optionalChunks)) {
    const eager = {...fixtures, entry: {...fixtures.entry, imports: [diagnostic.fileName]}};
    assert.throws(() => assertDeferredScreens(summarizeBundle(eager)), new RegExp(screen));
    const missing = {...fixtures};
    delete missing[screen];
    assert.throws(() => assertDeferredScreens(summarizeBundle(missing)), new RegExp(screen));
    const duplicate = {...fixtures, duplicate: {...diagnostic, fileName: 'duplicate.js'}};
    assert.throws(() => assertDeferredScreens(summarizeBundle(duplicate)), new RegExp(screen));
  }
});
