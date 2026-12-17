/** Per-subscription lifetime. Live Auth notifications supersede the initial
 * session snapshot even if the snapshot eventually resolves or rejects. */
export function createAuthSnapshotGuard() {
  let active = true;
  let revision = 0;
  return {
    capture: () => revision,
    // No result or INITIAL_SESSION from before a page-cache transition
    // may re-establish the login once the document has resumed.
    invalidate: () => { revision += 1; },
    isCurrent: (captured: number) => active && captured === revision,
    acceptEvent: (event: string, hasSession: boolean) => {
      if (!active) return false;
      // Supabase also emits INITIAL_SESSION(null) on a failed refresh.
      // Only the bounded getSession read can confirm an empty startup.
      // A late initial snapshot must never reverse sign-out or a new login.
      if (event === 'INITIAL_SESSION' && (!hasSession || revision !== 0)) return false;
      revision += 1;
      return true;
    },
    close: () => { active = false; },
  };
}

// A deadline can expire while Supabase is still retrying a token refresh.
// Rejoin that read instead of queuing another one behind the SDK lock.
export function shareSessionRead<T>(read: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return () => pending ??= read().finally(() => { pending = undefined; });
}
