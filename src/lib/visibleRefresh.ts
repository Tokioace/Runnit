/** Coalesce the focus/visibility burst emitted when returning to an app.
 * Keep actual hidden -> visible transitions, reconnect and explicit refreshes
 * independent. No timer, polling, cache or second in-flight request queue. */
export function subscribeVisibleRefresh(
  refresh: () => void,
  windowTarget: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  documentTarget: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>,
  now = () => performance.now(),
): () => void {
  const burstMs = 250;
  let active = true;
  let last: number | undefined;

  const onFocus = () => {
    if (!active || documentTarget.visibilityState !== 'visible') return;
    const at = now();
    if (last !== undefined && at >= last && at - last < burstMs) return;
    last = at;
    refresh();
  };
  const onVisibility = () => {
    if (!active) return;
    if (documentTarget.visibilityState !== 'visible') {
      last = undefined;
      return;
    }
    onFocus();
  };
  // A real reconnect may recover a failed/in-flight read. Do not throttle it.
  const onOnline = () => {
    if (active && documentTarget.visibilityState === 'visible') refresh();
  };
  windowTarget.addEventListener('focus', onFocus);
  windowTarget.addEventListener('online', onOnline);
  documentTarget.addEventListener('visibilitychange', onVisibility);
  return () => {
    if (!active) return;
    active = false;
    windowTarget.removeEventListener('focus', onFocus);
    windowTarget.removeEventListener('online', onOnline);
    documentTarget.removeEventListener('visibilitychange', onVisibility);
  };
}
