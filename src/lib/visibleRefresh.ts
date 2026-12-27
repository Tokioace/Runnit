/** Coalesce the focus/visibility burst emitted when returning to an app.
 * Keep actual hidden -> visible transitions, reconnect and explicit refreshes
 * independent. No timer, polling, cache or second in-flight request queue. */
export function subscribeVisibleRefresh(
  refresh: () => void,
  windowTarget: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  documentTarget: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
    & Partial<Pick<Document, 'querySelector'>>,
  { now = () => performance.now(), pageRestore = false, onScenePause, onSuspend }:
    { now?: () => number; pageRestore?: boolean; onScenePause?: () => void; onSuspend?: () => void } = {},
) {
  const burstMs = 250;
  let active = true;
  let away = false;
  let scenePaused = false;
  let checking: HTMLDialogElement | null = null;
  let last: number | undefined;

  const canPoll = () => active && !away && !scenePaused && !checking && documentTarget.visibilityState === 'visible';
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
      onSuspend?.();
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
    if (!active) return;
    clearCheck();
    away = true;
    last = undefined;
    onSuspend?.();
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
  // Capacitor forwards UIScene changes independently of the page cache.
  // A pageshow, a completed login check or a reconnect cannot lift this hold.
  const onScene = (event: Event) => {
    if (!active || event.target !== event.currentTarget) return;
    // The bridge may skip the background event while a page is loading.
    // Even a lone resume must discard previously accepted private data.
    if (!scenePaused) {
      scenePaused = true;
      last = undefined;
      onScenePause?.();
      onSuspend?.();
    }
    if (active && event.type === 'resume') {
      scenePaused = false;
      if (pageRestore) watchCheck();
      onFocus();
    }
  };
  if (onScenePause || onSuspend) {
    documentTarget.addEventListener('pause', onScene);
    documentTarget.addEventListener('resume', onScene);
  }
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
    if (onScenePause || onSuspend) {
      documentTarget.removeEventListener('pause', onScene);
      documentTarget.removeEventListener('resume', onScene);
    }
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
