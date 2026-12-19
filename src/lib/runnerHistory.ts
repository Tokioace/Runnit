import { SPRINT_DISTANCES, isSprintDistance, isRecordedDistance, type SprintDistance } from './sprintDistance.ts';
import { formatRaceSeconds } from './raceTimeDisplay.ts';

type RaceOutcome = 'won' | 'lost' | 'tie' | 'pending';
export type StoredDuelResult = {
  duel_id: string; user_id: string; time_ms: number;
  steps_count: number | null; distance_m: number | null; created_at: string;
  metrics_json?: unknown;
  max_speed_mps?: number | null; max_accel_mps2?: number | null;
};
export type StoredDuel = {
  id: string; status: string; target_distance_m: number | null;
  host_user_id: string | null; challenger_user_id: string | null; created_at: string;
};
export type PairedResult = { user_id: string; time_ms: number; username?: string | null };
export type StoredGhostSession = {
  id: string; created_at: string; target_distance_m: number;
  run_state: string; elapsed_ms: number | null;
  observed_distance_m: number; steps_count: number; motion_permission?: string; motion_samples?: number;
  motion_gaps?: number; interrupted?: boolean; max_speed_mps?: number | null; max_accel_mps2?: number | null;
};
export type RaceHistoryItem = {
  id: string; occurredAt: string; distanceM: number; timeMs: number;
  stepsCount: number | null; measuredDistanceM: number | null;
  completed: boolean; outcome: RaceOutcome; opponentTimeMs: number | null;
  opponentUserId?: string | null; opponentName?: string | null;
  archivedPersonal?: boolean;
  maxSpeedMps?: number | null; maxAccelMps2?: number | null;
};
export type ActivityTotals = {
  completedDuels: number; wins: number; losses: number; ties: number;
  recordedSessions: number; weeklySessions: number;
  weeklySteps: number | null; weeklyStepSessions: number; weeklyDistanceM: number | null;
  best50Ms: number | null; best60Ms: number | null; best100Ms: number | null;
  ghostBestTimes: Record<SprintDistance, number | null>;
};

const nonnegative = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

/** Recorded steps are not evidence of full-race coverage. An explicitly
 * empty motion recording cannot establish even a measured zero. Preserve
 * legacy counts when sample metadata was not persisted. */
function recordedStepCount(steps: number | null | undefined, samples: unknown): number | null {
  return samples === 0 ? null : nonnegative(steps);
}

/** Legacy summaries lack both coverage fields. Never treat a known gap,
 * interruption or malformed recording as a full training step count. */
export function trainingSteps(row: StoredGhostSession): number | null {
  const { motion_samples, motion_gaps, interrupted, steps_count } = row;
  const legacy = motion_gaps === undefined && interrupted === undefined;
  if (row.motion_permission !== 'granted' || (!legacy && (motion_gaps !== 0 || interrupted !== false))) return null;
  if (!(legacy && motion_samples == null) && (!Number.isSafeInteger(motion_samples) || motion_samples <= 0)) return null;
  return Number.isSafeInteger(steps_count) && steps_count >= 0 ? steps_count : null;
}

/** Personal history must not double-count a run or publish another owner's row. */
export function hasUniqueOwnedHistoryRows(
  rows: readonly unknown[], idKey: 'id' | 'duel_id', userId: string,
): boolean {
  const seen = new Set<string>();
  for (const item of rows) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const row = item as Record<string, unknown>;
    const id = row[idKey];
    if (row.user_id !== userId || typeof id !== 'string' || !id.trim() || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/** Match the private Ghost Run history's persisted measurement bounds. */
export function hasValidGhostHistoryMeasurements(rows: readonly unknown[]): boolean {
  return rows.every(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const row = item as StoredGhostSession;
    return typeof row.created_at === 'string' && Number.isFinite(Date.parse(row.created_at)) &&
      isRecordedDistance(row.target_distance_m) &&
      (row.run_state === 'finished'
        ? typeof row.elapsed_ms === 'number' && Number.isInteger(row.elapsed_ms) &&
          row.elapsed_ms > 0 && row.elapsed_ms <= 3600000
        : row.run_state === 'stopped' && row.elapsed_ms === null) &&
      Number.isInteger(row.steps_count) && row.steps_count >= 0 && row.steps_count <= 100000 &&
      Number.isFinite(row.observed_distance_m) && row.observed_distance_m >= 0 &&
      row.observed_distance_m < 10000;
  });
}

/** Reject duplicate, unsolicited or foreign duel metadata before paired RPCs.
 * Missing rows can be legitimate after deletion; they never authorize a result. */
export function hasRequestedDuelMetadata(
  rows: readonly unknown[], requestedIds: readonly string[], userId: string,
): boolean {
  const requested = new Set(requestedIds);
  const seen = new Set<string>();
  for (const item of rows) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const row = item as Record<string, unknown>;
    const id = row.id;
    if (typeof id !== 'string' || !requested.has(id) || seen.has(id) ||
        (row.host_user_id !== userId && row.challenger_user_id !== userId)) return false;
    seen.add(id);
  }
  return true;
}

export function raceHistoryFromServer(
  userId: string,
  results: readonly StoredDuelResult[],
  duels: readonly StoredDuel[],
  pairedResults: ReadonlyMap<string, readonly PairedResult[]>,
): RaceHistoryItem[] {
  const byId = new Map(duels.map(duel => [duel.id, duel]));
  return results.flatMap((result) => {
    const duel = byId.get(result.duel_id);
    if (!duel || result.user_id !== userId || !Number.isFinite(result.time_ms) || result.time_ms <= 0) return [];
    if (duel.host_user_id !== userId && duel.challenger_user_id !== userId) return [];
    const paired = pairedResults.get(duel.id) ?? [];
    // Require two distinct authorized participants, with no duplicate identities.
    const correctParticipants = Boolean(duel.host_user_id) &&
      Boolean(duel.challenger_user_id) &&
      duel.host_user_id !== duel.challenger_user_id &&
      paired.length === 2 &&
      paired.every(row => row && typeof row === 'object' && typeof row.user_id === 'string' && row.user_id.trim().length > 0) &&
      new Set(paired.map(row => row.user_id)).size === 2 &&
      // The authorized pair must agree with the player's stored result before ranking.
      paired.some(row => row.user_id === userId && row.time_ms === result.time_ms) &&
      paired.some(row => row.user_id === duel.host_user_id) &&
      paired.some(row => row.user_id === duel.challenger_user_id) &&
      paired.every(row => Number.isFinite(row.time_ms) && row.time_ms > 0);
    const rival = correctParticipants ? paired.find(row => row.user_id !== userId) : undefined;
    const completed = duel.status === 'completed' && Boolean(rival);
    const outcome: RaceOutcome = !completed || !rival ? 'pending'
      : result.time_ms < rival.time_ms ? 'won'
        : result.time_ms > rival.time_ms ? 'lost' : 'tie';
    // A race target is not a sensor reading. Missing GPS distance remains unknown.
    const measuredDistanceM = nonnegative(result.distance_m);
    const evidence = result.metrics_json;
    const motionSamples = evidence && typeof evidence === 'object' && 'motionSamples' in evidence
      ? evidence.motionSamples : undefined;
    return [{
      id: result.duel_id, occurredAt: result.created_at || duel.created_at,
      distanceM: nonnegative(duel.target_distance_m) ?? 0,
      timeMs: result.time_ms, stepsCount: recordedStepCount(result.steps_count, motionSamples),
      measuredDistanceM, completed, outcome,
      maxSpeedMps: nonnegative(result.max_speed_mps), maxAccelMps2: nonnegative(result.max_accel_mps2),
      opponentTimeMs: rival?.time_ms ?? null,
      opponentUserId: rival?.user_id ?? null,
      opponentName: typeof rival?.username === 'string' ? rival.username.trim() || null : null,
    }];
  }).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
}

export type StoredArchivedPersonalTime = {
  id: string; occurred_at: string; target_distance_m: number | null;
  time_ms: number; steps_count: number | null; distance_m: number | null;
};

/** An archived own result is a private historical time, not a scored duel. */
export function archivedPersonalTimes(rows: readonly StoredArchivedPersonalTime[]): RaceHistoryItem[] {
  return rows.flatMap(row => {
    if (typeof row.id !== 'string' || !Number.isFinite(Date.parse(row.occurred_at)) ||
        !Number.isFinite(row.time_ms) || row.time_ms<=0) return [];
    return [{id:row.id, occurredAt:row.occurred_at, distanceM:nonnegative(row.target_distance_m) ?? 0,
      timeMs:row.time_ms, stepsCount:nonnegative(row.steps_count), measuredDistanceM:nonnegative(row.distance_m),
      completed:false, outcome:'pending' as const, opponentTimeMs:null, archivedPersonal:true}];
  });
}

/** Reject malformed dates and records after the requested observation time. */
export function isRecordedBy(stamp: string, asOfMs: number): boolean {
  const time = Date.parse(stamp);
  return Number.isFinite(time) && time <= asOfMs;
}

/** Only recorded sensor sessions and completed server-paired duels count.
 * This is NOT a daily pedometer, calorie estimator, or anti-cheat rating. */
export function calculateActivityTotals(
  races: readonly RaceHistoryItem[],
  ghosts: readonly StoredGhostSession[],
  weekStartMs: number,
  asOfMs: number = Infinity,
): ActivityTotals {
  const finishedRaces = races.filter(r => isSprintDistance(r.distanceM) && r.completed && Number.isFinite(r.timeMs) &&
    r.timeMs > 0 && isRecordedBy(r.occurredAt, asOfMs));
  const finishedGhosts = ghosts.filter(g => isSprintDistance(g.target_distance_m) && g.run_state === 'finished' &&
    Number.isFinite(g.elapsed_ms) && (g.elapsed_ms ?? 0) > 0 &&
    isRecordedBy(g.created_at, asOfMs));
  // Include exactly the selected local week, even across DST boundaries.
  const weekEnd = new Date(weekStartMs);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekEndMs = weekEnd.getTime();
  const isInWeek = (date: string) => {
    const stamp = Date.parse(date);
    return Number.isFinite(stamp) && stamp >= weekStartMs && stamp < weekEndMs;
  };
  const weekRaces = finishedRaces.filter(r => isInWeek(r.occurredAt));
  const weekGhosts = finishedGhosts.filter(g => isInWeek(g.created_at));
  const steps = [
    ...weekRaces.map(r => nonnegative(r.stepsCount)),
    ...weekGhosts.map(trainingSteps),
  ].filter((value): value is number => value !== null);
  const distances = [
    ...weekRaces.map(r => nonnegative(r.measuredDistanceM)),
    ...weekGhosts.map(g => nonnegative(g.observed_distance_m)),
  ].filter((value): value is number => value !== null);
  // Compensated summation avoids losing a goal to accumulated addition
  // error (10 × 95.3 m + 47 m). Keep every measurement at full precision.
  let distanceTotal = 0, compensation = 0;
  for (const distance of distances) {
    const adjusted = distance - compensation;
    const next = distanceTotal + adjusted;
    compensation = (next - distanceTotal) - adjusted;
    distanceTotal = next;
  }
  const best = (distance: number) => finishedRaces
    .filter(r => r.distanceM === distance)
    .reduce<number | null>((min, r) => min === null ? r.timeMs : Math.min(min, r.timeMs), null);
  return {
    completedDuels: finishedRaces.length,
    wins: finishedRaces.filter(r => r.outcome === 'won').length,
    losses: finishedRaces.filter(r => r.outcome === 'lost').length,
    ties: finishedRaces.filter(r => r.outcome === 'tie').length,
    recordedSessions: finishedRaces.length + finishedGhosts.length,
    weeklySessions: weekRaces.length + weekGhosts.length,
    weeklySteps: steps.length ? Math.round(steps.reduce((a, b) => a + b, 0)) : null,
    weeklyStepSessions: steps.length,
    weeklyDistanceM: distances.length ? distanceTotal : null,
    best50Ms: best(50), best60Ms: best(60), best100Ms: best(100),
    ghostBestTimes: Object.fromEntries(SPRINT_DISTANCES.map(distance => {
      const fastest = finishedGhosts.reduce<number | null>((min, g) => {
        if (g.target_distance_m !== distance) return min;
        const time = g.elapsed_ms as number;
        return min === null ? time : Math.min(min, time);
      }, null);
      return [distance, fastest];
    })) as ActivityTotals['ghostBestTimes'],
  };
}

export function currentLocalWeekStart(now = new Date()): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start.getTime();
}
export function formatRaceTime(timeMs: number | null | undefined): string {
  return typeof timeMs === 'number' && Number.isFinite(timeMs) && timeMs > 0
    ? formatRaceSeconds(timeMs).replace('.', ',') + ' s'
    : '—';
}


/** The generic personal profile tile shows the fastest loaded private time.
 * It carries its source; a Ghost time never becomes a scored duel. */
export function personalBest50(totals: ActivityTotals): {timeMs: number | null; mode: 'duel' | 'ghost' | null} {
  const duel = totals.best50Ms;
  const ghost = totals.ghostBestTimes[50];
  if (ghost !== null && (duel === null || ghost < duel)) return {timeMs:ghost,mode:'ghost'};
  return {timeMs:duel,mode:duel === null ? null : 'duel'};
}
