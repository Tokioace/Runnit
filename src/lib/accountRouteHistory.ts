import type { Progress } from '../street/geometry.ts';
import type { RouteTrainingState } from './accountRouteTraining.ts';
import type { DraftCourse } from './sessionCourses.ts';
import { MAX_ACCURACY_M, MAX_LIVE_FIX_AGE_MS } from './sprintGps.ts';

export type RouteHistory = { times: number[]; best?: { ms: number; points: Progress[] } };
type Version = Pick<DraftCourse, 'id' | 'meters'>;
type Session = {
  entries: Map<string, { meters: number; history: RouteHistory; finishOrder: number }>;
  finishes: number;
  explorerPinned?: boolean;
  active?: { id: string; discard: () => void };
};

// Same auth lifetime and immutable local/server version IDs as sessionCourses.
// Never keep a reference to the course, an account ID or a sensor observation.
const sessions = new WeakMap<AbortSignal, Session>();
const maxVersions = 25;
const maxPoints = 4096;
const maxElapsed = 12 * 60 * 60 * 1000 + MAX_LIVE_FIX_AGE_MS;

function sessionFor(signal: AbortSignal) {
  const existing = sessions.get(signal);
  if (existing) return existing;
  const session: Session = { entries: new Map(), finishes: 0 };
  sessions.set(signal, session);
  signal.addEventListener('abort', () => {
    session.active?.discard();
    session.entries.clear();
    sessions.delete(signal);
  }, { once: true });
  return session;
}

// A finish may have replaced the opponent of this attempt. Read only the
// current time for the next start, without copying a trace or changing LRU.
export function routeGhostTime(signal: AbortSignal, {id, meters}: Version): number | undefined {
  const entry = signal.aborted ? undefined : sessions.get(signal)?.entries.get(id);
  return entry && entry.meters === meters ? entry.history.best?.ms : undefined;
}

export function readRouteHistory(signal: AbortSignal, {id, meters}: Version): RouteHistory {
  const entries = !signal.aborted && sessions.get(signal)?.entries;
  const entry = entries && entries.get(id);
  if (!entry || entry.meters !== meters) return { times: [] };
  entries.delete(id);
  entries.set(id, entry);
  return structuredClone(entry.history);
}

// This list is private to the current login. Do not copy the replay, fetch
// course names or change which version is evicted by the next recording.
export function rememberedCourses(signal: AbortSignal) {
  const entries = !signal.aborted && sessions.get(signal)?.entries;
  if (!entries) return [];
  // Map order tracks usage for eviction. A replay or a detail view is not
  // another finish. Use session order even if the device clock changes.
  return Array.from(entries).sort((a,b)=>b[1].finishOrder-a[1].finishOrder).flatMap(([id, {meters, history}]) =>
    history.best && history.times.length
      ? [{id, meters, lastMs: history.times[0], bestMs: history.best.ms}] : []);
}

export function clearRouteHistory(signal: AbortSignal, id: string) {
  const session = sessions.get(signal);
  if (session?.active?.id === id) session.active.discard();
  session?.entries.delete(id);
  if (session && !session.entries.size) session.explorerPinned = false;
}

// Only the opt-in recorder below can create an entry, and only after a
// verified finish. Do not expose the course version, time or replay to Home.
export function routeAward(signal?: AbortSignal) {
  const session = signal && !signal.aborted ? sessions.get(signal) : undefined;
  const earned = !!session?.entries.size;
  return { earned, pinned: earned && !!session?.explorerPinned };
}

export function pinRouteAward(signal: AbortSignal | undefined, pinned: boolean) {
  const session = signal && !signal.aborted ? sessions.get(signal) : undefined;
  if (!session?.entries.size) return false;
  session.explorerPinned = pinned;
  return true;
}

/**
 * Opt in once per admitted training attempt. Feed only training.fix() results
 * before retiring the attempt. A true result means this exact finish was saved.
 * The training core owns GPS validation. Its public state stays trace-free.
 */
export function createRouteRecorder(
  signal: AbortSignal, {id, meters}: Version, attempt: AbortSignal,
): (state: RouteTrainingState) => boolean {
  if (signal.aborted || attempt.aborted || typeof id !== 'string' ||
      !/^(?:local-|shared-)?[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id) ||
      !Number.isFinite(meters) || meters < 50 || meters > 50000) return () => false;

  const session = sessionFor(signal);
  session.active?.discard();
  let points: Progress[] = [];
  let last: Progress | undefined;
  let returnLimitM = 0;
  let count = 0;
  let stride = 1;
  let closed = false;
  function discard() {
    closed = true;
    points = [];
    last = undefined;
    session.active = undefined;
    attempt.removeEventListener('abort', discard);
    return false;
  }
  session.active = { id, discard };
  attempt.addEventListener('abort', discard, {once:true});

  return (state: RouteTrainingState): boolean => {
    if (closed) return false;
    if (signal.aborted || attempt.aborted || state?.eligibility !== 'not-eligible') return discard();
    const {phase, elapsedMs: ms, distanceM: m, accuracyM} = state;
    if (phase === 'waiting' && !last) return false;
    const done = phase === 'finished';
    if (!done && phase !== 'running') return discard();
    // A rejected or superseded observation can re-emit the previous progress.
    if (!done && last && last.ms === ms && last.m === m) return false;
    if (ms === null || !Number.isSafeInteger(ms) || ms < 0 || ms > maxElapsed ||
        !Number.isFinite(m) || m < 0 || m > meters ||
        accuracyM === null || !Number.isFinite(accuracyM) || accuracyM <= 0 || accuracyM > MAX_ACCURACY_M ||
        m > ms * .012 + accuracyM || (done && (m !== meters || m > ms * .012))) return discard();
    if (!last) {
      if (ms !== 0 || m !== 0 || done) return discard();
    } else {
      const dt = ms - last.ms;
      // routeTracker can snap the last metre to B. Check every observation
      // against its real predecessor, including points omitted from playback.
      const maxM = Math.max(last.m + dt * .012 + accuracyM, returnLimitM + dt * .012);
      if (dt <= 0 || dt > MAX_LIVE_FIX_AGE_MS || m < last.m ||
          m > maxM + (done ? 1 : 0)) return discard();
    }
    // Validate each alternative step independently. The replay still
    // contains only the original progress at each observation.
    const limit = state.returnLimitM;
    if (limit !== undefined && (!last || !Number.isFinite(limit) ||
        limit <= m || limit > meters || limit > ms * .012 ||
        limit > last.m + (ms-last.ms) * .012 + accuracyM ||
        limit > Math.max(last.m, returnLimitM) + (ms-last.ms) * .012)) return discard();
    returnLimitM = limit ?? 0;
    last = {m, ms};
    if (points.length === maxPoints) {
      points = points.filter((_, index) => index % 2 === 0);
      stride *= 2;
    }
    if (count++ % stride === 0 || done) points.push(last);
    if (!done) return false;

    const {entries} = session;
    const previous = entries.get(id);
    const history = previous?.meters === meters ? previous.history : {times: []};
    history.times = [ms, ...history.times.slice(0, 4)];
    if (!history.best || ms < history.best.ms) history.best = {ms, points};
    entries.delete(id);
    entries.set(id, {meters, history, finishOrder: ++session.finishes});
    if (entries.size > maxVersions) entries.delete(entries.keys().next().value!);
    discard();
    return true;
  };
}
