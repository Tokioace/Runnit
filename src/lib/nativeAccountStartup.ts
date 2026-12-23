// Only the native cold-start gate uses this. Once Auth is running it owns
// its own session lifecycle. Connectivity and keyboard focus say nothing
// about protected data becoming readable on an iPhone.
export function startNativeAccount(
  open: () => Promise<boolean>,
  report: (state: 'checking' | 'paused' | 'ready') => void,
  win: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>,
) {
  let closed = false;
  let away = false;
  let visible = false;
  let checking = false;
  let returned = false;

  async function check() {
    if (closed || !visible || checking) return;
    checking = true;
    report('checking');
    do {
      returned = false;
      let ready = false;
      try { ready = await open(); } catch { /* Leave the stored login alone. */ }
      if (closed) return;
      if (ready && visible) {
        dispose();
        report('ready');
        return;
      }
      // A read begun before the lock can fail *after* the user comes
      // back. Only that return can queue a follow-up, never the failure.
    } while (visible && returned);
    checking = false;
    if (visible) report('paused');
  }

  function visibility() {
    const next = !away && doc.visibilityState === 'visible';
    if (closed || visible === next) return;
    visible = next;
    if (!visible) return;
    if (checking) returned = true;
    else void check();
  }
  function hide() { away = true; visibility(); }
  function show() { away = false; visibility(); }
  function dispose() {
    if (closed) return;
    closed = true;
    win.removeEventListener('pagehide', hide);
    win.removeEventListener('pageshow', show);
    doc.removeEventListener('visibilitychange', visibility);
  }
  win.addEventListener('pagehide', hide);
  win.addEventListener('pageshow', show);
  doc.addEventListener('visibilitychange', visibility);
  visibility();
  return {retry: check, dispose};
}
