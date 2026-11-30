type ExportBridge = { isNativePlatform?: () => boolean; nativePromise?: (plugin: string, method: string, options: Record<string, string>) => Promise<unknown> };

export async function exportGhostDiagnostic(win: Window, json: string, target: number): Promise<void> {
  if (![50, 75, 100].includes(target)) throw new Error('Invalid diagnostic distance');
  const filename = 'runnit-ghost-run-' + target + 'm.json';
  const cap = (win as Window & { Capacitor?: ExportBridge }).Capacitor;
  if (cap?.isNativePlatform?.()) {
    if (typeof cap.nativePromise !== 'function') throw new Error('Native export unavailable');
    await cap.nativePromise('RunnitSensorProbe', 'shareDiagnostic', { json, filename });
    return;
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  try {
    const anchor = win.document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
  } finally {
    win.setTimeout(() => URL.revokeObjectURL(url), 2500);
  }
}
