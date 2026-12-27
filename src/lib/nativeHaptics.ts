import { isBundledIosLocation } from './authRedirect.ts';

type Kind = 'preview' | 'reaction' | 'finish';
type Bridge = {
  getPlatform(): string;
  isNativePlatform(): boolean;
  isPluginAvailable(name: string): boolean;
  nativePromise(plugin: string, method: string, options: {kind: Kind; page: string}): Promise<unknown>;
};

const plugin = 'RunnitHaptics';
const routes = new Map<string, Kind>([
  ['/settings', 'preview'], ['/home', 'preview'], ['/coach', 'preview'],
  ['/start', 'reaction'],
  ['/demo', 'finish'], ['/ghost-run', 'finish'], ['/map', 'finish'], ['/routes', 'finish'],
]);

function target() {
  try {
    if (typeof window === 'undefined' || (window.top && window.top !== window)) return;
    const {href, pathname:page} = window.location;
    const kind = routes.get(page);
    // URL parsing can normalize dot segments. Require the exact bundled
    // spelling too. Race parameters stay in the WebView.
    if (!kind || !isBundledIosLocation(href) || href.includes('#') ||
        href.split('?', 1)[0] !== 'capacitor://localhost' + page) return;
    const win = window as Window & {Capacitor?: Bridge};
    const bridge = win.Capacitor;
    if (!bridge || typeof bridge.nativePromise !== 'function' ||
        bridge.getPlatform() !== 'ios' || bridge.isNativePlatform() !== true ||
        bridge.isPluginAvailable(plugin) !== true) return;
    if (win.document.visibilityState !== 'visible' || win.document.hidden ||
        win.location.href !== href || win.location.pathname !== page || win.Capacitor !== bridge) return;
    return {bridge, page, kind};
  } catch { return; }
}

export function nativeHapticsAvailable(): boolean {
  return target() !== undefined;
}

/** The caller owns consent and timing. Never queue, retry or relay a pattern. */
export function nativeHaptic(kind: Kind): void {
  const current = target();
  if (!current || current.kind !== kind) return;
  const {bridge, page} = current;
  try {
    void bridge.nativePromise(plugin, 'feedback', {kind, page}).catch(() => {});
  } catch { /* Optional feedback must never interrupt a run. */ }
}

// Never let a browser polyfill bypass native sample protection, even
// while UIKit or the Capacitor plugin is unavailable.
export function webVibrationAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && !isBundledIosLocation(window.location?.href ?? '') &&
      typeof navigator.vibrate === 'function';
  } catch { return false; }
}

export function webPulse(pattern: number | number[]): boolean {
  try {
    return webVibrationAvailable() && (pattern === 0 || !document.hidden) && navigator.vibrate(pattern);
  } catch { return false; }
}
