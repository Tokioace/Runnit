/** Coalesce the focus/visibility burst emitted when returning to an app.
 * Keep actual hidden -> visible transitions, reconnect and explicit refreshes
 * independent. No timer, polling, cache or second in-flight request queue. */
export function subscribeVisibleRefresh(
  refresh: () => void,
  windowTarget: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  documentTarget: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
    & Partial<Pick<Document, 'querySelector'>>,
  { now = () => performance.now(), pageRestore = false }:
    { now?: () => number; pageRestore?: boolean } = {},
) {
  const burstMs = 250;
  let active = true;
  let away = false;
  let checking: HTMLDialogElement | null = null;
  let last: number | undefined;

  const canPoll = () => active && !away && !checking && documentTarget.visibilityState === 'visible';
  const onFocus = () => {
    if (!canPoll()) return;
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
    if (canPoll()) refresh();
  };
  // A cached WebView may still report visible, then return without focus
  // or visibilitychange. Screens with their own restore logic opt out.
  const clearCheck = () => {
    checking?.removeEventListener('close', onChecked);
    checking = null;
  };
  function onChecked() {
    if (!checking || checking.open) return;
    clearCheck();
    onFocus();
  }
  const onHide = () => {
    clearCheck();
    away = true;
    last = undefined;
  };
  const watchCheck = () => {
    clearCheck();
    checking = documentTarget.querySelector?.<HTMLDialogElement>('dialog.runnit-session-check[open]') ?? null;
    checking?.addEventListener('close', onChecked);
  };
  const onShow = (event: PageTransitionEvent) => {
    if (!active || (!away && !event.persisted)) return;
    away = false;
    // The capture-phase Auth guard closes this dialog after committing the
    // current login. A replacement screen retires our listener at unmount.
    watchCheck();
    onFocus();
  };
  if (pageRestore) {
    // A view mounted during the check may have missed pageshow entirely.
    watchCheck();
    windowTarget.addEventListener('pagehide', onHide);
    windowTarget.addEventListener('pageshow', onShow);
  }
  windowTarget.addEventListener('focus', onFocus);
  windowTarget.addEventListener('online', onOnline);
  documentTarget.addEventListener('visibilitychange', onVisibility);
  const stop = () => {
    if (!active) return;
    active = false;
    if (pageRestore) {
      clearCheck();
      windowTarget.removeEventListener('pagehide', onHide);
      windowTarget.removeEventListener('pageshow', onShow);
    }
    windowTarget.removeEventListener('focus', onFocus);
    windowTarget.removeEventListener('online', onOnline);
    documentTarget.removeEventListener('visibilitychange', onVisibility);
  };
  return Object.assign(stop, { canPoll });
}
