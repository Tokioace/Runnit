export type CountdownAudioStop = ((preserveGo?: boolean) => void) & { isCurrent?: () => boolean };

/** Own a single scheduled countdown. Permission and audio resume may finish
 * after the countdown has been removed, so retire the continuation on close. */
export function createCountdownAudioSession(
  schedule: () => CountdownAudioStop | null,
  unlock: () => Promise<boolean>,
) {
  let closed = false;
  let pending = false;
  let stop: CountdownAudioStop | null = null;
  const start = () => {
    if (closed) return;
    if (stop?.isCurrent?.() === false) stop = null;
    if (!stop) stop = schedule();
  };
  return {
    start,
    async activate() {
      if (closed || pending) return;
      pending = true;
      try {
        // Keep the initial unlock invocation synchronous with the tap.
        const ready = await unlock();
        if (ready) start();
      } catch { /* Audio failure must not affect a race. */ }
      finally { pending = false; }
    },
    close(preserveGo = false) {
      if (closed) return;
      closed = true;
      const previous = stop;
      stop = null;
      previous?.(preserveGo);
    },
  };
}
