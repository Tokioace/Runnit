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
      mapLibre: modules.some(id => id.includes('/node_modules/maplibre-gl/')),
    };
  });
  return { initialJsBytes, nonInitialJsBytes, chunks: rows };
}
