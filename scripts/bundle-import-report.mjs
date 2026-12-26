// Build-only diagnostics. Use the actual emitted static import graph rather
// than treating every emitted chunk (or only the entry file) as startup JS.
export function summarizeBundle(bundle) {
  const chunks = new Map(Object.values(bundle)
    .filter(output => output.type === 'chunk')
    .map(chunk => [chunk.fileName, chunk]));
  const initial = new Set();
  const pending = [...chunks.values()].filter(chunk => chunk.isEntry).map(chunk => chunk.fileName);
  while (pending.length) {
    const name = pending.pop();
    if (initial.has(name) || !chunks.has(name)) continue;
    initial.add(name);
    pending.push(...chunks.get(name).imports);
  }

  let initialJsBytes = 0;
  let nonInitialJsBytes = 0;
  const rows = [...chunks.values()].sort((a, b) => a.fileName.localeCompare(b.fileName)).map(chunk => {
    const bytes = Buffer.byteLength(chunk.code, 'utf8');
    const isInitial = initial.has(chunk.fileName);
    if (isInitial) initialJsBytes += bytes;
    else nonInitialJsBytes += bytes;
    // Do not log absolute module paths, environment values or source code.
    const modules = Object.keys(chunk.modules).map(id => id.replaceAll('\\', '/'));
    const screens = modules.flatMap(id => {
      const match = id.match(/\/src\/screens\/([^/]+\.tsx)(?:\?.*)?$/);
      return match ? [match[1]] : [];
    });
    return {
      file: chunk.fileName,
      entry: chunk.isEntry,
      initial: isInitial,
      bytes,
      imports: chunk.imports.filter(name => chunks.has(name)),
      dynamicImports: chunk.dynamicImports.filter(name => chunks.has(name)),
      screens: [...new Set(screens)].sort(),
      // Vite includes extracted CSS modules in chunk.modules even though
      // their stylesheet is not the MapLibre executable runtime. Keep that
      // distinction explicit; a JS module in the same chunk still fails the guard.
      mapLibre: modules.some(id => id.includes('/node_modules/maplibre-gl/') && !/\.css(?:\?|$)/i.test(id)),
      mapLibreCss: modules.some(id => id.includes('/node_modules/maplibre-gl/') && /\.css(?:\?|$)/i.test(id)),
    };
  });
  return { initialJsBytes, nonInitialJsBytes, chunks: rows };
}

// Enforce the measured separation on every production-style build, using the
// existing report (no second traversal). Shared non-screen modules may be eager.
export function assertDeferredScreens(report) {
  for (const screen of [
    'MapScreen.tsx', 'GhostRunScreen.tsx',
    'GpsLabScreen.tsx', 'GpsFieldTestScreen.tsx', 'StrideCalibrationScreen.tsx',
    'FusionLabScreen.tsx', 'SprintArenaLabScreen.tsx', 'NativeSensorScreen.tsx',
    'StatsScreen.tsx', 'LeaderboardScreen.tsx', 'ProfileScreen.tsx',
  ]) {
    const owners = report.chunks.filter(chunk => chunk.screens.includes(screen));
    if (owners.length !== 1 || owners[0].initial) {
      throw new Error('Screen must belong to exactly one deferred chunk: ' + screen);
    }
  }
  const mapLibreChunks = report.chunks.filter(chunk => chunk.mapLibre);
  if (!mapLibreChunks.length || mapLibreChunks.some(chunk => chunk.initial)) {
    throw new Error('MapLibre JavaScript must be present only in deferred chunks');
  }
}

// The regular build is also the input to the Capacitor shell. Check every
// emitted chunk (including lazy screens) and Vite's standalone worker assets.
// Shared Street UI can leave inert module initialization after tree shaking,
// so check the emitted transport strings as well as dedicated client modules.
export function assertRegularAppBundle(bundle) {
  let app = false;
  let client = false;
  for (const output of Object.values(bundle)) {
    let code;
    if (output.type === 'chunk') {
      code = output.code;
      for (const [id, module] of Object.entries(output.modules)) {
        const path = id.replaceAll('\\', '/').split('?')[0];
        if (/\/src\/street\/(?:localClient\.ts|Street\.tsx|Routes\.tsx|useRouteSave\.ts|deviceCourses\.ts|city\/data\.ts)$/.test(path)) {
          throw new Error('Isolated Street preview module in regular build');
        }
        if (!module.renderedLength) continue;
        if (path.endsWith('/src/App.tsx')) app = true;
        if (path.endsWith('/src/lib/supabaseClient.ts')) client = true;
      }
    } else if (output.type === 'asset' && /\.[cm]?js$/i.test(output.fileName)) {
      code = typeof output.source === 'string' ? output.source : Buffer.from(output.source).toString('utf8');
    } else continue;
    if (code.includes('/api/street') || code.includes('isolated-web-preview')) {
      throw new Error('Isolated Street preview transport in regular build');
    }
  }
  if (!app || !client) throw new Error('Regular App and Supabase client required');
}

// The historical renderer is still used by offline review tools. Check
// actual emitted code in every chunk, including dynamically loaded views.
const oldRunners = new Set([
  'Sprinter.tsx', 'studio/renderer.ts', 'studio/mesh.ts', 'studio/profileReplay.ts',
  'studio/profileStadium.ts', 'studio/replayHead.ts', 'studio/athleteModel.ts', 'studio/profileStride.ts',
]);
function runnerModules(bundle) {
  const emitted = new Set();
  for (const chunk of Object.values(bundle)) {
    if (chunk.type !== 'chunk') continue;
    for (const [id, module] of Object.entries(chunk.modules)) {
      const [path, query] = id.replaceAll('\\', '/').split(/[?#]/, 2);
      const name = path.match(/(?:^|\/)src\/street\/motion\/(.+)$/)?.[1];
      if (!name || module.renderedLength === 0) continue;
      if (oldRunners.has(name)) throw new Error('Legacy runner in app bundle: ' + name);
      // Asset URLs and source strings cannot satisfy the runtime requirement.
      if (module.renderedLength > 0 && (!query || query === 'import')) emitted.add(name);
    }
  }
  return emitted;
}

export function assertRunnerBundle(bundle) {
  const emitted = runnerModules(bundle);
  for (const name of ['studio/athleteView.ts', 'studio/teamReplay.ts']) {
    if (!emitted.has(name)) throw new Error('Missing RCB2 runner module: ' + name);
  }
}

// Vite packages workers separately. Inspect their module graph before it
// becomes an opaque JS asset. Workers do not need the Creator or replay.
export function runnerWorkerPlugins() {
  return [{
    name: 'runnit-worker-runners',
    generateBundle(_options, bundle) { runnerModules(bundle); },
  }];
}

// These are historical offline modelling inputs. They stay available to
// regression tests and GLB tools, but cannot be selected by an app build.
export function archivedRunnerAsset(relative) {
  const name = relative.replaceAll('\\', '/');
  return /^athletes\/(?:zak|zoe)-head\.bin$/.test(name) ||
    /^kit\/(?:f-)?(?:face|hair|accessory|build|top|legs|shoes|set)-\d+\.webp$/.test(name);
}
