// Active 60 m offers are intentionally invisible to headerless Realtime.
// The list shares the existing authenticated nearby query, including its
// loading state, marker reconciliation and optional nickname lookup.
const period = 15_000;
const onEntry = 6_500;

export function watchNearbyList(
  session: AbortSignal,
  entering: boolean,
  lastRead: () => number,
  ready: () => boolean,
  refresh: () => void,
  win: Pick<Window,'addEventListener'|'removeEventListener'|'setTimeout'|'clearTimeout'|'navigator'>,
  doc: Pick<Document,'addEventListener'|'removeEventListener'|'visibilityState'>,
  now = () => performance.now(),
) {
  let timer: number | undefined;
  let retired = false, away = false;
  const visible = () => !retired && !session.aborted && !away &&
    doc.visibilityState === 'visible' && win.navigator.onLine !== false;
  function pause() {
    win.clearTimeout(timer);
    timer = undefined;
  }
  function schedule(spacing: number, delay: number) {
    if (!visible()) return;
    timer = win.setTimeout(() => {
      timer = undefined;
      if (!visible()) return;
      // A fresh GPS fix, visibility change or reconnect can have started
      // a newer query. Never supersede one in order to serve this timer.
      const remaining = lastRead() + spacing - now();
      if (remaining > 0) return schedule(spacing, remaining);
      if (ready()) refresh();
      schedule(period, period);
    }, delay);
  }
  function resume() {
    // The existing foreground and reconnect paths request immediate reads.
    pause();
    schedule(period, period);
  }
  function hide() { away = true; pause(); }
  function show() { away = false; resume(); }
  function stop() {
    retired = true;
    pause();
    session.removeEventListener('abort', stop);
    doc.removeEventListener('visibilitychange', resume);
    win.removeEventListener('offline', pause);
    win.removeEventListener('online', resume);
    win.removeEventListener('pagehide', hide);
    win.removeEventListener('pageshow', show);
  }
  if (!session.aborted) {
    session.addEventListener('abort', stop, {once:true});
    doc.addEventListener('visibilitychange', resume);
    win.addEventListener('offline', pause);
    win.addEventListener('online', resume);
    win.addEventListener('pagehide', hide);
    win.addEventListener('pageshow', show);
    if (entering) schedule(onEntry, Math.max(0, lastRead() + onEntry - now()));
    else schedule(period, period);
  }
  return stop;
}
