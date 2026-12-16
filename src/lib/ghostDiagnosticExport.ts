import { isRecordedDistance } from './sprintDistance.ts';
type ExportBridge = { isNativePlatform?: () => boolean; getPlatform?: () => string; nativePromise?: (plugin: string, method: string, options: Record<string, string>) => Promise<unknown> };

// Do not encourage a duplicate share after UIKit already delivered a file.
export function diagnosticExportMessage(error: unknown): string {
  return typeof error === 'object' && error && 'code' in error && error.code === 'RUNNIT_DIAGNOSTIC_CLEANUP'
    ? 'Die temporäre Diagnosedatei konnte nicht entfernt werden. Schließe RUNNIT vollständig und öffne die App erneut. Prüfe vor dem nächsten Export, ob du die Datei schon geteilt hast.'
    : 'Diagnose konnte nicht exportiert werden. Bitte erneut versuchen.';
}

export async function exportRaceDiagnostic(win: Window, json: string, target: number, mode: 'ghost' | 'duel' = 'ghost', nativeRunId?: string): Promise<void> {
  if (!isRecordedDistance(target)) throw new Error('Invalid diagnostic distance');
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
    await cap.nativePromise('RunnitSensorProbe', 'shareDiagnostic', { json, filename,
      ...(mode === 'ghost' && nativeRunId ? { nativeRunId } : {}) });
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
