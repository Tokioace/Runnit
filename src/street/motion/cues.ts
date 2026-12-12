import { MAX_ACCURACY_M } from '../../lib/sprintGps.ts';

export type RouteComparison = {
  /** Signed HUD progress gap, positive when ahead of the selected recording. */
  ghostGapM?: number | null;
  /** True only when the selected recording is the fastest listed for this version. */
  recordGhost?: boolean;
};

export type RouteShape = {
  routePoints?: readonly (readonly [number, number])[];
  routeDistances?: readonly number[];
  progressM?: number;
};

type Bend = { at: number; direction: 'links' | 'rechts' };
// Purely descriptive previews of the drawn course. No inference about road
// conditions, instructions to cross, GPS tracking or extra route measurement.
// Limit to isolated 45–135 degree bends with room to describe them in advance.
const previewM = 4 * MAX_ACCURACY_M;
export function courseBends(points: RouteShape['routePoints'], distances: RouteShape['routeDistances']): Bend[] {
  if (!points || !distances || points.length !== distances.length || !points.length || distances[0] !== 0) return [];
  const bends: Bend[] = [];
  for (let i = 0; i < points.length; i++) {
    const [lon,lat] = points[i];
    if (!Number.isFinite(lon) || Math.abs(lon) > 180 || !Number.isFinite(lat) || Math.abs(lat) > 85 ||
      !Number.isFinite(distances[i]) || (i && distances[i] <= distances[i-1])) return [];
    if (!i || i === points.length - 1 || distances[i] - distances[i-1] < previewM ||
      distances[i+1] - distances[i] < previewM) continue;
    const a = points[i-1], c = points[i+1];
    if (Math.abs(lon - a[0]) > 180 || Math.abs(c[0] - lon) > 180) continue;
    const scale = Math.cos(lat * Math.PI / 180);
    const x = (lon - a[0]) * scale, y = lat - a[1];
    const u = (c[0] - lon) * scale, v = c[1] - lat;
    const angle = Math.atan2(x*v - y*u, x*u + y*v);
    if (Math.abs(angle) >= Math.PI/4 && Math.abs(angle) <= 3*Math.PI/4)
      bends.push({ at: distances[i], direction: angle > 0 ? 'links' : 'rechts' });
  }
  return bends;
}

export type CueState = { next: number; lastTime: number; paused: boolean; bend: number };
export function initialCueState(): CueState {
  return { next: Infinity, lastTime: -Infinity, paused: true, bend: 0 };
}

/**
 * Consume only fresh caller-validated distances. Never smooth, infer position,
 * catch up after interruption, or extrapolate a live race result.
 */
export function distanceCue(state: CueState, nowMs: number, route: boolean,
  remainingM: number | null, deltaSeconds?: number | null,
  context?: RouteComparison & { bends?: Bend[]; progressM?: number }) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(remainingM) || remainingM === null || remainingM <= 0) {
    state.paused = true;
    return;
  }
  const { bends, progressM } = context ?? {};
  let bend: Bend | undefined;
  if (route && bends && Number.isFinite(progressM) && progressM > 0) {
    while (state.bend < bends.length && bends[state.bend].at - progressM <= 2 * MAX_ACCURACY_M) {
      state.bend++;
    }
    const next = bends[state.bend];
    if (next && next.at - progressM <= previewM) {
      state.bend++;
      bend = next;
    }
  }
  const gate = state.next;
  if (state.paused || remainingM <= gate) {
    const step = route ? (remainingM > 500 ? 500 : 100) : (remainingM > 25 ? 25 : 10);
    state.next = Math.min(gate, Math.floor((remainingM - 0.001) / step) * step);
    if (state.paused) { state.paused = false; return; }
  }
  // Suppress late crossings, keep a single cooldown for directions and splits.
  if (!bend && (remainingM > gate || gate - remainingM > (route ? 20 : 6))) return;
  if (nowMs - state.lastTime < (route ? 12_000 : 3_000)) return;
  state.lastTime = nowMs;
  if (!route) return { pulse: 35, text: '' };
  if (bend) return { pulse: 75, text: 'Die geplante Strecke führt gleich nach ' + bend.direction + '.' };
  let text = 'Noch etwa ' + Math.round(remainingM / 10) * 10 + ' Meter.';
  // Keep comparisons out of the combined accuracy range of both fixes.
  // These are optional HUD hints, never a new timing or ranking decision.
  const gap = context?.ghostGapM;
  if (typeof gap === 'number' && Number.isFinite(gap) && Math.abs(gap) > 2 * MAX_ACCURACY_M) {
    text += gap < 0 ? ' Dein Ghost liegt vorne.' : context?.recordGhost
      ? ' Du liegst vor dem Rekord-Ghost.' : ' Du liegst vorne.';
  } else if (gap === undefined && typeof deltaSeconds === 'number' && Number.isFinite(deltaSeconds) && Math.abs(deltaSeconds) >= 2) {
    text += deltaSeconds > 0 ? ' Dein Ghost liegt vorne.' : ' Du liegst vorne.';
  }
  return { pulse: 75, text };
}
