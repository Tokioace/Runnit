/**
 * Display-only clock: no measurement or race-start scheduling.
 * A false tick result is terminal. Foreground resumes from actual time,
 * never by replaying missed ticks. Retire queued callbacks before cleanup.
 */
export function startVisibleDisplayClock(tick: () => boolean, intervalMs: number): () => void {
  let active = true;
  let revision = 0;
  let interval: number | null = null;
  const pause = () => {
    revision++;
    if (interval !== null) window.clearInterval(interval);
    interval = null;
  };
  const close = () => {
    if (!active) return;
    active = false;
    pause();
    document.removeEventListener('visibilitychange', reconcile);
  };
  const run = () => {
    if (!active || document.hidden) return;
    if (!tick()) close();
  };
  const reconcile = () => {
    if (!active) return;
    if (document.hidden) {
      pause();
      return;
    }
    if (interval !== null) return;
    run();
    if (!active || document.hidden) return;
    const generation = ++revision;
    interval = window.setInterval(() => {
      if (active && generation === revision) run();
    }, intervalMs);
  };
  document.addEventListener('visibilitychange', reconcile);
  reconcile();
  return close;
}
