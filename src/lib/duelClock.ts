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
