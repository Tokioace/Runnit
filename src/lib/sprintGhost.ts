import { MAX_GPS_FIELD_RUN_MS } from './gpsField.ts';
import { isSprintDistance, type SprintDistance } from './sprintDistance.ts';
import { MAX_LIVE_FIX_AGE_MS, type GpsSprintState } from './sprintGps.ts';

export type SprintPoint = { ms: number; m: number };
export type SprintGhost = { timeMs: number; points: SprintPoint[] };
type Fix = { t_ms: number | null; distance_m: number; decision: string };

// Training only. Store elapsed time and displacement, never a GPS or IMU trace.
// Rebuild the allowlisted shape on both sides of localStorage.
export function decodeGhost(distance: number, raw: unknown): SprintGhost | null {
  if (!isSprintDistance(distance) || !raw || typeof raw !== 'object') return null;
  const { timeMs, points } = raw as SprintGhost;
  if (!Number.isSafeInteger(timeMs) || timeMs <= 0 || timeMs > MAX_GPS_FIELD_RUN_MS ||
      !Array.isArray(points) || points.length < 3 || points.length > 3002) return null;
  const result: SprintPoint[] = [];
  for (const point of points) {
    if (!point || !Number.isSafeInteger(point.ms) || !Number.isFinite(point.m) ||
        point.m < 0 || point.m > distance) return null;
    const previous = result[result.length - 1];
    if (previous ? point.ms <= previous.ms || point.ms - previous.ms > MAX_LIVE_FIX_AGE_MS
      : point.ms !== 0 || point.m !== 0) return null;
    result.push({ ms: point.ms, m: point.m });
  }
  const end = result[result.length - 1];
  return end.ms === timeMs && end.m === distance ? { timeMs, points: result } : null;
}

/** Derive display samples only after the engine has confirmed the crossing.
 * The confirmation fix lies after the crossing and must not extend playback. */
export function recordedSprint(state: GpsSprintState, trace: readonly Fix[]): SprintGhost | null {
  if (state.finishTimestampMs === null || state.observationGapCount || !state.origin ||
      state.origin.timestampMs > state.startedAtMs) return null;
  const timeMs = Math.round(state.finishTimestampMs - state.startedAtMs);
  const points = [{ ms: 0, m: 0 }];
  let accepted = 1; // primed anchor
  for (const fix of trace) {
    if (fix.decision !== 'accepted') continue;
    accepted++;
    if (fix.t_ms === null || !Number.isFinite(fix.t_ms) || fix.t_ms < 0) return null;
    const ms = Math.round(fix.t_ms);
    if (ms > 0 && ms < timeMs) {
      // Preserve stationary samples and small backwards movements. An earlier
      // unconfirmed crossing is not an eligible head-to-head comparison.
      if (fix.distance_m >= state.targetMeters) return null;
      points.push({ ms, m: fix.distance_m });
    }
  }
  if (accepted !== state.acceptedSamples) return null;
  points.push({ ms: timeMs, m: state.targetMeters });
  return decodeGhost(state.targetMeters, { timeMs, points });
}

export type GhostScope = 'street' | 'account';
export const ghostKey = (userId: string, distance: number, scope: GhostScope = 'street') => `runnit:${scope}:sprint:v1:${userId}:${distance}`;

// Finish time alone does not identify a ghost. The intermediate crossings
// determine the live gap, including pauses or brief reversals.
export function sameSprintGhost(a: SprintGhost, b: SprintGhost | null): boolean {
  return a === b || (!!b && a.timeMs === b.timeMs && a.points.length === b.points.length &&
    a.points.every(({m, ms}, i) => m === b.points[i].m && ms === b.points[i].ms));
}

// Account ghosts come from recordedSprint. Reject a second finish in
// damaged local data without deleting it or changing the shared decoder.
function localGhost(distance:number, raw:unknown, scope:GhostScope) {
  const run = decodeGhost(distance, raw);
  if (scope === 'account' && run?.points.some(p => p.m === distance && p.ms !== run.timeMs)) return null;
  return run;
}

export type SprintOpponent = { owner: string; distance: SprintDistance; run: SprintGhost; session?: AbortSignal };

// Use only the local reference selected at countdown. Reading the current
// record here would pit a new personal best against itself.
export function replayOpponent(owner: string, distance: SprintDistance, session: AbortSignal | undefined,
  pinned: SprintOpponent | null): SprintGhost | undefined {
  if (!owner || !session || session.aborted || pinned?.session !== session ||
      pinned.owner !== owner || pinned.distance !== distance) return;
  return localGhost(distance, pinned.run, 'account') ?? undefined;
}

export function getSprintGhost(userId: string, distance: number, scope: GhostScope = 'street'): SprintGhost | null {
  if (!userId || !isSprintDistance(distance)) return null;
  try {
    const raw = localStorage.getItem(ghostKey(userId, distance, scope));
    return raw ? localGhost(distance, JSON.parse(raw), scope) : null;
  } catch { return null; }
}

export function keepSprintGhost(userId: string, distance: number, run: SprintGhost, scope: GhostScope = 'street'): boolean {
  const clean = localGhost(distance, run, scope);
  if (!userId || !clean) return false;
  try {
    const best = getSprintGhost(userId, distance, scope);
    if (!best || clean.timeMs < best.timeMs) {
      localStorage.setItem(ghostKey(userId, distance, scope), JSON.stringify(clean));
    }
    return true;
  } catch { return false; }
}

// Only the account reference shown when confirmation opened. A replacement
// can have the same finish time but different intermediate observations.
export function removeAccountGhost(owner:string,distance:SprintDistance,session:AbortSignal,pinned:SprintOpponent|null) {
  const expected=replayOpponent(owner,distance,session,pinned);
  if (!expected) return 'changed';
  const key=ghostKey(owner,distance,'account');
  try {
    const raw=localStorage.getItem(key);
    if (!raw || !sameSprintGhost(expected,localGhost(distance,JSON.parse(raw),'account'))) return 'changed';
    // Storage events can arrive late. Re-read immediately before removing
    // and never retry a removal if another page has written a new run.
    if (localStorage.getItem(key)!==raw || session.aborted) return 'changed';
    localStorage.removeItem(key);
    const after=localStorage.getItem(key);
    return after===null?'removed':after===raw?'failed':'changed';
  } catch { return 'failed'; }
}

/** Compare at the runner's latest *fix time*. Callback latency must not
 * count as a deficit. Positive means the runner is behind the first split. */
export function sprintDeltaSeconds(ghost: SprintGhost, live: GpsSprintState, elapsedMs: number): number | null {
  if (live.observationGapCount || live.lastDecision !== 'accepted' || !live.lastAccepted ||
      live.distanceM <= 0 || live.distanceM >= live.targetMeters) return null;
  const ms = live.lastAccepted.timestampMs - live.startedAtMs;
  if (ms < 0 || elapsedMs - ms > MAX_LIVE_FIX_AGE_MS) return null;
  for (let i = 1; i < ghost.points.length; i++) {
    const a = ghost.points[i - 1], b = ghost.points[i];
    if (b.m >= live.distanceM) {
      const split = a.ms + (b.ms - a.ms) * (live.distanceM - a.m) / (b.m - a.m);
      return (ms - split) / 1000;
    }
  }
  return null;
}

export type ReplayIssue = 'start' | 'interrupted' | 'background' | 'location' | 'permission' | 'gap' | 'incomplete';

// Completion clears the displayed rows before fetching the final pair.
// Keep only this mounted race's previously confirmed local trace across
// that gap. Never use it to reconstruct a result or authorize sharing.
export function confirmedDuelReplay(status:string, distance:number, ownMs:number | undefined,
  live:SprintGhost | null | undefined, previous?:SprintGhost):SprintGhost | undefined {
  if (!live || (status !== 'matched' && status !== 'completed') ||
      live.points[live.points.length - 1]?.m !== distance) return;
  if (ownMs === undefined) return status === 'completed' && previous === live ? live : undefined;
  return ownMs === live.timeMs ? live : undefined;
}

/** In-memory, per-duel display data. Never appended to PendingFinish or
 * the diagnostic report. An interrupted or unprimed run has no full replay. */
export function createDuelReplay() {
  const trace: Fix[] = [];
  let result: SprintGhost | null = null;
  let issue: ReplayIssue | null = null;
  // The first missing section makes the trace unusable. Keep only its
  // explanation, independently of whether the race later finishes.
  function stop(reason: ReplayIssue) {
    if (result || issue) return;
    issue = reason;
    trace.length = 0;
  }
  return {
    leaveForeground() { stop('background'); },
    locationError(code: number) {
      stop(code === 1 ? 'permission' : 'location');
    },
    observe(state: GpsSprintState, recoveryEpisodes = 0) {
      if (state.lastDecision !== 'accepted' || !state.lastAccepted || result || issue) return;
      if (recoveryEpisodes) return stop('interrupted');
      if (state.observationGapCount) return stop('gap');
      if (trace.length >= 3000) return stop('incomplete');
      trace.push({ t_ms: state.lastAccepted.timestampMs - state.startedAtMs,
        distance_m: state.distanceM, decision: state.lastDecision });
      if (state.finishTimestampMs !== null) {
        result = recordedSprint(state, trace);
        if (!result) stop(!state.origin || state.origin.timestampMs > state.startedAtMs ? 'start' : 'incomplete');
      }
    },
    get result() { return result; },
    get issue() { return issue; },
  };
}
