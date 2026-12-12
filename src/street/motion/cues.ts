import { MAX_ACCURACY_M } from '../../lib/sprintGps.ts';

export type RouteComparison = {
  /** Signed HUD progress gap, positive when ahead of the selected recording. */
  ghostGapM?: number | null;
  /** True only when the selected recording is the fastest listed for this version. */
  recordGhost?: boolean;
};

export type CueState = { next: number; lastTime: number; paused: boolean };
export function initialCueState(): CueState {
  return { next: Infinity, lastTime: -Infinity, paused: true };
}

/**
 * Consume only fresh caller-validated distances. Never smooth, infer position,
 * catch up after interruption, or extrapolate a live race result.
 */
export function distanceCue(state: CueState, nowMs: number, route: boolean,
  remainingM: number | null, deltaSeconds?: number | null, comparison?: RouteComparison) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(remainingM) || remainingM === null || remainingM <= 0) {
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
    // Keep comparisons out of the combined accuracy range of both fixes.
    // These are optional HUD hints, never a new timing or ranking decision.
    const gap = comparison?.ghostGapM;
    if (typeof gap === 'number' && Number.isFinite(gap) && Math.abs(gap) > 2 * MAX_ACCURACY_M) {
      text += gap < 0 ? ' Dein Ghost liegt vorne.' : comparison?.recordGhost
        ? ' Du liegst vor dem Rekord-Ghost.' : ' Du liegst vorne.';
    } else if (gap === undefined && typeof deltaSeconds === 'number' && Number.isFinite(deltaSeconds) && Math.abs(deltaSeconds) >= 2) {
      text += deltaSeconds > 0 ? ' Dein Ghost liegt vorne.' : ' Du liegst vorne.';
    }
    return { pulse: 75, text };
  }
}
