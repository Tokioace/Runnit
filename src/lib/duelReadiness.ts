type Readiness = {
  id: string;
  hostUserId: string;
  challengerUserId: string;
  targetDistanceM: number;
  hostReady: boolean;
  challengerReady: boolean;
};

/** Ready is a one-way acknowledgement for the same matched participant pair.
 * Do not transfer readiness to a different duel or participant identity. */
export function mergeDuelReadiness<T extends Readiness>(previous: T | null, incoming: T): T {
  if (!previous || previous.id !== incoming.id || previous.targetDistanceM !== incoming.targetDistanceM ||
      previous.hostUserId !== incoming.hostUserId ||
      previous.challengerUserId !== incoming.challengerUserId) return incoming;
  return {
    ...incoming,
    hostReady: previous.hostReady || incoming.hostReady,
    challengerReady: previous.challengerReady || incoming.challengerReady,
  };
}

/** A late completion must not release another duel's Ready indicator. */
export function clearReadyRequest(pendingDuelId: string | null, completedDuelId: string): string | null {
  return pendingDuelId === completedDuelId ? null : pendingDuelId;
}

/** Only the current lobby may display its pending request or error.
 * A confirmed acknowledgement supersedes an ambiguous write response. */
export function readyRequestView(
  duelId: string | null, ownReady: boolean, pendingDuelId: string | null,
  error: { duelId: string; message: string } | null,
): { busy: boolean; error: string | null } {
  return {
    busy: duelId !== null && !ownReady && pendingDuelId === duelId,
    error: duelId !== null && !ownReady && error?.duelId === duelId ? error.message : null,
  };
}

type ReadyNotice = { duelId: string; message: string; check?: Readiness };
type ReadySnapshot = { busy: string | null; error: ReadyNotice | null };
type Update<T> = T | ((previous: T) => T);

// The map unmounts during navigation, but the SDK can still be sending
// Ready. Keep only the current notice and request, scoped to this login.
// A new login gets a new signal even when the user ID has not changed.
const logins = new WeakMap<AbortSignal, ReturnType<typeof createReadySession>>();

export function readySessionFor(login?: AbortSignal) {
  if (!login) return createReadySession();
  const previous = logins.get(login);
  if (previous) return previous;
  const session = createReadySession(login);
  logins.set(login, session);
  return session;
}

function createReadySession(login?: AbortSignal) {
  let state: ReadySnapshot = { busy: null, error: null };
  const listeners = new Set<() => void>();
  const publish = (next: ReadySnapshot) => {
    if (state.busy === next.busy && state.error === next.error) return;
    state = next;
    listeners.forEach(listener => listener());
  };
  login?.addEventListener('abort', () => {
    publish({busy:null,error:null});
    listeners.clear();
  }, {once:true});
  return {
    snapshot: () => state,
    subscribe(listener: () => void) {
      if (!login?.aborted) listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setReadyBusy(update: Update<ReadySnapshot['busy']>) {
      if (!login?.aborted) publish({...state, busy:typeof update === 'function' ? update(state.busy) : update});
    },
    setReadyError(update: Update<ReadySnapshot['error']>) {
      if (!login?.aborted) publish({...state, error:typeof update === 'function' ? update(state.error) : update});
    },
    finishAway(lobby: Readiness, sent: boolean) {
      if (login?.aborted || state.busy !== lobby.id) return;
      // The old screen cannot apply a reply. The current one must read the
      // server itself before allowing another tap, even on a successful POST.
      publish({busy:null, error:sent ? {
        duelId:lobby.id, check:lobby, message:'Bereitschaft noch nicht bestätigt. Rennstatus wird geprüft.',
      } : null});
    },
  };
}
