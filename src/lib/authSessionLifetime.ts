type SessionLike = { user: { id: string }; access_token: string; expires_at?: number } | null | undefined;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// React needs a primitive key. Use only an ephemeral ordinal, never a
// bearer or session UUID. A refresh retains the same signal and ordinal.
let nextScope = 0;
type Scope = { ordinal:number; matches:(session:SessionLike)=>boolean };
const scopes = new WeakMap<AbortSignal,Scope>();

/** Correlate an SDK read with the login that opened the race, including
 * the first request after a different sign-in on the same account. */
export function matchesRaceSession(signal:AbortSignal, session:SessionLike):boolean {
  return !signal.aborted && scopes.get(signal)?.matches(session)===true;
}
export function raceSessionKey(user?: {id:string;sessionSignal?:AbortSignal} | null) {
  if (!user) return 'guest';
  const scope = user.sessionSignal && scopes.get(user.sessionSignal);
  return JSON.stringify([user.id,scope?.ordinal ?? null]);
}

// Local lifetime correlation ONLY. The server verifies JWT signatures and
// live sessions; this decoder is not an authentication/authorization check.
function sessionIdentity(session: SessionLike): string | null {
  if (typeof session?.user?.id !== 'string' || !session.user.id.trim() || typeof session.access_token !== 'string') return null;
  try {
    const parts = session.access_token.split('.');
    if (parts.length !== 3 || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;
    const claims = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (claims?.sub !== session.user.id || typeof claims.session_id !== 'string' || !uuid.test(claims.session_id))
      return null;
    return session.user.id + ':' + claims.session_id.toLowerCase();
  } catch {
    return null;
  }
}

/** Reuse the central Auth subscription. No SDK call, token storage, timer
 * or additional network request; ordinary refresh of the same session
 * retains its signal. A lost, different or malformed session retires it. */
export function createAuthSessionLifetime() {
  let identity: string | null = null;
  let controller: AbortController | undefined;
  let closed = false;
  const matches = (candidate:SessionLike) => identity!==null && sessionIdentity(candidate)===identity;
  return {
    // Check an SDK notification without retiring an active race. A stale
    // notification can arrive before a fresh, valid session read.
    canRestore(session: SessionLike): boolean {
      const expires = session?.expires_at;
      return !closed && typeof expires === 'number' && Number.isFinite(expires) &&
        expires > Date.now() / 1000 && sessionIdentity(session) !== null;
    },
    update(session: SessionLike): AbortSignal | undefined {
      if (closed) return undefined;
      const next = sessionIdentity(session);
      if (next !== identity) {
        controller?.abort();
        controller = next ? new AbortController() : undefined;
        if (controller) scopes.set(controller.signal,{ordinal:++nextScope,matches});
        identity = next;
      }
      return controller?.signal;
    },
    close() {
      closed = true;
      controller?.abort();
      controller = undefined;
      identity = null;
    },
  };
}
