/** The selected duel survives a Safari/PWA reload until this device dismisses the
 *  confirmed final results. Only account and duel UUIDs are stored, never names or GPS. */
const PREFIX = 'runnit:active-duel:v1:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Postgres returns UUIDs in lowercase. Match its spelling in memory only,
// never rewrite a recovery key or change the authenticated account ID.
export function canonicalDuelId(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null;
}

/** Called only by the existing startup sweep, never during React rendering.
 * Valid hints have no local expiry: the server recovery path owns retirement. */
export function pruneInvalidActiveDuelId(storage: Storage, key: string): void {
  if (!key.startsWith(PREFIX) || !UUID.test(key.slice(PREFIX.length))) return;
  const value = storage.getItem(key);
  if (value !== null && !UUID.test(value) && storage.getItem(key) === value) storage.removeItem(key);
}

/** Only null confirms an empty slot. An unreadable hint cannot authorize
 * another start or be overwritten by a newly returned match. */
export function inspectActiveDuelId(userId: string): string | null | undefined {
  if (typeof userId !== 'string' || !UUID.test(userId) || typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(PREFIX + userId);
    return raw === null ? null : canonicalDuelId(raw) ?? undefined;
  } catch { return undefined; }
}
export function readActiveDuelId(userId: string): string | null {
  return inspectActiveDuelId(userId) ?? null;
}
export function rememberActiveDuelId(userId: string, duelId: string): void {
  if (typeof userId !== 'string' || !UUID.test(userId) || !canonicalDuelId(duelId) || typeof window === 'undefined') return;
  // Safari can allow writes even when the prior hint could not be read.
  if (inspectActiveDuelId(userId) === undefined) return;
  try { window.localStorage.setItem(PREFIX + userId, duelId); }
  catch { /* Safari private mode may deny storage. Realtime still works. */ }
}
export function forgetActiveDuelId(userId: string, duelId: string): void {
  const expected = canonicalDuelId(duelId);
  if (typeof userId !== 'string' || !UUID.test(userId) || !expected || typeof window === 'undefined') return;
  try {
    const storedId = window.localStorage.getItem(PREFIX + userId);
    if (canonicalDuelId(storedId) === expected) {
      window.localStorage.removeItem(PREFIX + userId);
    }
  } catch { /* no-op */ }
}
