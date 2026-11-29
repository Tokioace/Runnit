/** Estimate server epoch time using a monotonic request interval.
 * The midpoint assumes symmetric transit; half RTT bounds the error
 * if the server sample was taken between send and receive.
 */
export function estimateDuelClock(sentMonoMs: number, receivedMonoMs: number, serverEpochMs: number) {
  const rttMs = receivedMonoMs - sentMonoMs;
  if (![sentMonoMs, receivedMonoMs, serverEpochMs, rttMs].every(Number.isFinite) ||
      sentMonoMs < 0 || rttMs < 0 || rttMs > 2000 || serverEpochMs <= 0) return null;
  return { anchorMonoMs: sentMonoMs + rttMs / 2, anchorServerMs: serverEpochMs, uncertaintyMs: rttMs / 2 };
}

export function duelServerNow(sample: NonNullable<ReturnType<typeof estimateDuelClock>>, monoMs: number): number | null {
  if (!Number.isFinite(monoMs) || monoMs < sample.anchorMonoMs) return null;
  const now = sample.anchorServerMs + (monoMs - sample.anchorMonoMs);
  return Number.isFinite(now) ? now : null;
}

/** Sample sequentially, preferring the tightest observed uncertainty.
 * The caller owns transport cancellation and timeout enforcement.
 */
export async function sampleDuelClock(
  request: () => Promise<unknown>,
  monotonicNow: () => number,
  signal?: AbortSignal,
): Promise<ReturnType<typeof estimateDuelClock>> {
  let best: ReturnType<typeof estimateDuelClock> = null;
  for (let i = 0; i < 3; i++) {
    if (signal?.aborted) return null;
    const sent = monotonicNow();
    try {
      const value = await request();
      const received = monotonicNow();
      if (signal?.aborted) return null;
      if (typeof value !== 'number') continue;
      const sample = estimateDuelClock(sent, received, value);
      if (sample && (!best || sample.uncertaintyMs < best.uncertaintyMs)) best = sample;
    } catch {
      if (signal?.aborted) return null;
    }
  }
  return best;
}
