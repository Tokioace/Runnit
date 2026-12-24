import { subscribeVisibleRefresh } from './visibleRefresh.ts';

/** A page can still report 'visible' after pagehide. Keep private rows and
 * pending confirmations retired until the page and connection both return.
 * Recovery only reads the list, never repeats a contact change. */
export function subscribeContactRefresh(
  reload: () => void,
  retire: (offline: boolean) => void,
  win: Pick<Window,'addEventListener'|'removeEventListener'|'navigator'>,
  doc: Pick<Document,'visibilityState'|'addEventListener'|'removeEventListener'>,
) {
  let away = false;
  let disposed = false;
  const available = () => !disposed && !away && doc.visibilityState==='visible' && win.navigator.onLine!==false;
  const refresh = () => {
    if (available()) reload();
    else if (!disposed) retire(win.navigator.onLine===false);
  };
  const visibility = () => { if (doc.visibilityState!=='visible') retire(false); };
  const hide = () => { away = true; retire(false); };
  const restore = (event:PageTransitionEvent) => {
    if (!away && !event.persisted) return;
    away = false;
    refresh();
  };
  const offline = () => retire(true);
  const unsubscribe = subscribeVisibleRefresh(refresh,win,doc);
  doc.addEventListener('visibilitychange',visibility);
  win.addEventListener('pagehide',hide);
  win.addEventListener('pageshow',restore);
  win.addEventListener('offline',offline);
  return {available,refresh,dispose() {
    disposed = true;
    unsubscribe();
    doc.removeEventListener('visibilitychange',visibility);
    win.removeEventListener('pagehide',hide);
    win.removeEventListener('pageshow',restore);
    win.removeEventListener('offline',offline);
  }};
}

/** One signal per uninterrupted visit to a private view. Ordinary focus
 * must not drop a check-in or directory page. Retire its requests immediately,
 * before a fast reconnect can expose late responses to the next visit. */
export function subscribePrivateVisit(
  session: AbortSignal,
  load: (view: AbortSignal) => void,
  retire: (offline: boolean) => void,
  win: Pick<Window,'addEventListener'|'removeEventListener'|'navigator'>,
  doc: Pick<Document,'visibilityState'|'addEventListener'|'removeEventListener'>,
) {
  let visit: AbortController | undefined;
  const cancel = () => {
    visit?.abort();
    visit = undefined;
  };
  const hide = (offline: boolean) => {
    cancel();
    retire(offline);
  };
  const observer = subscribeContactRefresh(() => {
    if (visit || session.aborted) return;
    visit = new AbortController();
    load(visit.signal);
  },hide,win,doc);
  const close = () => {
    observer.dispose();
    cancel();
    session.removeEventListener('abort',logout);
  };
  const logout = () => {
    close();
    retire(false);
  };
  if (session.aborted) logout();
  else {
    session.addEventListener('abort',logout);
    observer.refresh();
  }
  return close;
}
