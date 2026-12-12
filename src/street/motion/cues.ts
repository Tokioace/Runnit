export type CueState = { next: number; lastTime: number; paused: boolean };
export function initialCueState(): CueState {
  return { next: Infinity, lastTime: -Infinity, paused: true };
}

/**
 * Consume only fresh caller-validated distances. Never smooth, infer position,
 * catch up after interruption, or extrapolate a live race result.
 */
export function distanceCue(state: CueState, nowMs: number, route: boolean,
  remainingM: number | null, deltaSeconds?: number | null) {
  if (!Number.isFinite(remainingM) || remainingM === null || remainingM <= 0) {
    state.paused = true;
    return;
  }
  const step = route ? (remainingM > 500 ? 500 : 100) : (remainingM > 25 ? 25 : 10);
  if (state.paused || remainingM <= state.next) {
    const gate = state.next;
    state.next = Math.min(gate, Math.floor((remainingM - 0.001) / step) * step);
    if (state.paused) { state.paused = false; return; }
    // A crossing was observed late. Skip it instead of announcing stale data.
    if (gate - remainingM > (route ? 20 : 6) || nowMs - state.lastTime < (route ? 12_000 : 3_000)) return;
    state.lastTime = nowMs;
    if (!route) return { pulse: 35, text: '' };
    let text = 'Noch etwa ' + Math.round(remainingM / 10) * 10 + ' Meter.';
    if (typeof deltaSeconds === 'number' && Number.isFinite(deltaSeconds) && Math.abs(deltaSeconds) >= 2)
      text += deltaSeconds > 0 ? ' Dein Ghost liegt vorne.' : ' Du liegst vorne.';
    return { pulse: 75, text };
  }
}
