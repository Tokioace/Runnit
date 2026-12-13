export type CountdownAudioStop = ((preserveGo?: boolean) => void) & { isCurrent?: () => boolean; inSync?: () => boolean };

/** Own a single scheduled countdown. Permission and audio resume may finish
 * after the countdown has been removed, so retire the continuation on close. */
export function createCountdownAudioSession(
  schedule: (retry: boolean) => CountdownAudioStop | null,
  unlock: () => Promise<boolean>,
) {
  let closed = false;
  let pending = false;
  let realigned = false;
  let attempted = false;
  let stop: CountdownAudioStop | null = null;
  const start = () => {
    if (closed) return;
    if (stop?.isCurrent?.() === false) stop = null;
    if (!stop) {
      stop = schedule(attempted);
      attempted = true;
    }
  };
  return {
    start,
    isArmed: () => !closed && stop !== null && stop.isCurrent?.() !== false,
    checkClock(beforeCalls: boolean) {
      if (closed || !stop || stop.isCurrent?.() === false || stop.inSync?.() !== false) return;
      // Retire all tones first. Only one automatic realignment, never replay
      // READY / SET during the final call sequence or release a late GO.
      stop();
      stop = null;
      if (beforeCalls && !realigned) {
        realigned = true;
        start();
      }
      if (!stop) closed = true;
    },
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
