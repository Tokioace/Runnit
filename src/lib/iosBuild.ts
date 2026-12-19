import { isBundledIosLocation } from './authRedirect.ts';

export type IosBuild = Readonly<{ version: string; build: string; commit: string }>;

// Public build provenance only. Never read or send the account or the
// current URL, which could contain private navigation state.
export async function readIosBuild(href: string, signal: AbortSignal, request = fetch): Promise<IosBuild | null> {
  if (!isBundledIosLocation(href) || signal.aborted) return null;
  try {
    const response = await request('capacitor://localhost/runnit-ios-build.json', {
      signal, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if (!response.ok || response.redirected || signal.aborted) return null;
    const value: unknown = await response.json();
    if (!value || typeof value !== 'object' || signal.aborted || Object.keys(value).length !== 3) return null;
    const { version, build, commit } = value as Partial<IosBuild>;
    if (typeof version !== 'string' || !/^\d{1,4}\.\d{1,4}(?:\.\d{1,4})?$/.test(version) ||
        typeof build !== 'string' || !/^[1-9]\d{0,9}$/.test(build) ||
        typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit)) return null;
    return { version, build, commit };
  } catch {
    // Older and locally prepared packages have no build receipt.
    return null;
  }
}
