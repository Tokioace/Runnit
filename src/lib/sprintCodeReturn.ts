import { isSprintDistance, sprintLoginChoice } from './sprintDistance.ts';

// A short-lived hint for the bundled app. It cannot restore a session or submit a form.
export const SPRINT_CODE_KEY = 'runnit:sprint-code-v1';
type Intent = 'signin' | 'signup';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;

export function sprintCodeStorage(): Store {
  try { return window.localStorage; } catch { return null; }
}

export function clearSprintCode(storage: Store): void {
  try { storage?.removeItem(SPRINT_CODE_KEY); } catch { /* Best effort on restricted devices. */ }
}

export function rememberSprintCode(storage: Store, intent: Intent, returnPath?: string, now = Date.now()): void {
  const choice = sprintLoginChoice(returnPath);
  if (!choice || (intent !== 'signin' && intent !== 'signup') || !Number.isSafeInteger(now) || now <= 0) {
    clearSprintCode(storage);
    return;
  }
  try {
    storage?.setItem(SPRINT_CODE_KEY, JSON.stringify([now, intent, choice.mode, choice.distance]));
  } catch {
    // An older goal must not replace a failed update.
    clearSprintCode(storage);
  }
}

export function freshSprintCode(issuedAt: number, now = Date.now()): boolean {
  return Number.isSafeInteger(issuedAt) && issuedAt > 0 && now >= issuedAt && now - issuedAt < 600_000;
}

// This is a pure read during startup. The router retires the hint after it
// commits the destination, including when React runs initializers twice.
export function readSprintCode(storage: Store, now = Date.now()): { path: string; issuedAt: number } | null {
  try {
    const raw = storage?.getItem(SPRINT_CODE_KEY);
    if (!raw || raw.length > 64) return null;
    const fields: unknown = JSON.parse(raw);
    if (!Array.isArray(fields) || fields.length !== 4 || JSON.stringify(fields) !== raw) return null;
    const [issuedAt, intent, mode, distance] = fields;
    if (!freshSprintCode(issuedAt, now) || (intent !== 'signin' && intent !== 'signup') ||
        (mode !== 'solo' && mode !== 'ghost') || !isSprintDistance(distance)) return null;
    const account = intent === 'signup' ? '/register' : '/login';
    const target = '/ghost-run?mode=' + mode + '&distance=' + distance;
    return { path: account + '?next=' + encodeURIComponent(target), issuedAt };
  } catch { return null; }
}
