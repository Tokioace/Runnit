import { raceClockDriftExceeded } from './raceClockIntegrity.ts';
import { withRequestDeadline } from './requestDeadline.ts';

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

/** Bound each RPC request, even when a transport ignores abort. */
export async function requestDuelClock(
  rpc: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown }>,
  signal?: AbortSignal,
  timeoutMs = 2000,
): Promise<unknown> {
  try {
    // Preserve deferred dispatch: a retired lobby must not send a queued RPC.
    const response = await withRequestDeadline(inner =>
      Promise.resolve().then(() => inner.aborted ? null : rpc(inner)), timeoutMs, signal);
    return signal?.aborted || !response || response.error ? null : response.data;
  } catch {
    return null;
  }
}

/** Use the existing authenticated client; unavailable staged RPCs return null. */
export function fetchDuelClock(
  client: { rpc: (name: 'duel_server_clock') => { abortSignal: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown }> } },
  signal?: AbortSignal,
  monotonicNow: () => number = () => performance.now(),
) {
  return sampleDuelClock(
    () => requestDuelClock(inner => client.rpc('duel_server_clock').abortSignal(inner), signal),
    monotonicNow, signal,
  );
}

/** A WebView can pause performance.now() while asleep. Neither a cached
 * calibration nor a partially completed set of samples survives that gap. */
export function watchDuelClock(
  client: Parameters<typeof fetchDuelClock>[0],
  session: AbortSignal | undefined,
  onSample: (sample: ReturnType<typeof estimateDuelClock>) => void,
  invalidate: () => void,
) {
  let away = false;
  let closed = false;
  let timer: number | undefined;
  let pending: AbortController | undefined;
  const suspend = () => {
    window.clearInterval(timer);
    timer = undefined;
    pending?.abort();
    pending = undefined;
    invalidate();
  };
  const refresh = async () => {
    if (closed || session?.aborted) return;
    if (away || document.visibilityState !== 'visible') return suspend();
    if (pending) return;
    if (timer === undefined) timer = window.setInterval(refresh, 30000);
    const controller = new AbortController();
    pending = controller;
    try {
      const sample = await fetchDuelClock(client, controller.signal);
      if (pending !== controller) return;
      if (document.visibilityState !== 'visible') return suspend();
      onSample(sample);
    } finally {
      if (pending === controller) pending = undefined;
    }
  };
  const hide = () => { away = true; suspend(); };
  const show = () => { away = false; void refresh(); };
  const close = () => {
    if (closed) return;
    closed = true;
    session?.removeEventListener('abort', close);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
    suspend();
  };
  session?.addEventListener('abort', close, { once: true });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  void refresh();
  return close;
}

/** Translate a server deadline to the device's monotonic timeline.
 * Keep the original epoch separately for persistence and server validation.
 */
export function duelMonotonicDeadline(
  sample: NonNullable<ReturnType<typeof estimateDuelClock>>,
  serverDeadlineMs: number,
  monoNowMs: number,
): number | null {
  const serverNow = duelServerNow(sample, monoNowMs);
  if (serverNow === null || !Number.isFinite(serverDeadlineMs)) return null;
  // Do not reuse a calibration from a previous long-lived lobby.
  if (monoNowMs - sample.anchorMonoMs > 60000) return null;
  const deadline = monoNowMs + (serverDeadlineMs - serverNow);
  return Number.isFinite(deadline) ? deadline : null;
}

/** Fail closed on material wall-clock changes relative to the race epoch. */
export function duelClockDiscontinuous(epochOffsetMs: number, wallMs: number, monoMs: number): boolean {
  return ![epochOffsetMs, wallMs, monoMs].every(Number.isFinite) ||
    raceClockDriftExceeded(wallMs - monoMs - epochOffsetMs, 250);
}
