type ExportBridge = { isNativePlatform?: () => boolean; getPlatform?: () => string; nativePromise?: (plugin: string, method: string, options: Record<string, string>) => Promise<unknown> };

export async function exportRaceDiagnostic(win: Window, json: string, target: number, mode: 'ghost' | 'duel' = 'ghost', nativeRunId?: string): Promise<void> {
  if (![50, 75, 100].includes(target)) throw new Error('Invalid diagnostic distance');
  if (mode !== 'ghost' && mode !== 'duel') throw new Error('Invalid diagnostic mode');
  const filename = 'runnit-' + mode + '-run-' + target + 'm.json';
  const cap = (win as Window & { Capacitor?: ExportBridge }).Capacitor;
  // Match native probe/auth bridge detection when the optional platform
  // helper is absent. An explicit web platform must remain a web download.
  const native = typeof cap?.isNativePlatform === 'function'
    ? cap.isNativePlatform()
    : typeof cap?.getPlatform === 'function'
      ? cap.getPlatform() !== 'web'
      : typeof cap?.nativePromise === 'function';
  if (native) {
    if (typeof cap?.nativePromise !== 'function') throw new Error('Native export unavailable');
    // Only an explicitly owned native terminal run may attach local raw IMU.
    // Never put this identity in the downloaded JSON or a Web export.
    const options = { json, filename, ...(mode === 'ghost' && nativeRunId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(nativeRunId) ? {nativeRunId} : {}) };
    await cap.nativePromise('RunnitSensorProbe', 'shareDiagnostic', options);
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

// Preserve the existing Ghost caller and filename contract without a second implementation.
export { exportRaceDiagnostic as exportGhostDiagnostic };
