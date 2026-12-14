import { hasValidGhostHistoryMeasurements, type RaceHistoryItem, type StoredGhostSession } from './runnerHistory.ts';
import { isRecordedDistance, type RecordedDistance } from './sprintDistance.ts';

export type HistoryRun = {
  id: string;
  mode: 'ghost' | 'duel' | 'archive';
  distance: RecordedDistance;
  ms: number;
  created: number;
  steps: number | null;
  outcome: 'won' | 'lost' | 'tie' | null;
  opponentMs: number | null;
};

const validId = (id: unknown): id is string => typeof id === 'string' && !!id.trim() && id.trim() === id;
const validTime = (ms: number | null): ms is number => ms !== null && Number.isSafeInteger(ms) && ms > 0;

function personalResult(row: RaceHistoryItem, now: number): HistoryRun | null {
  const {id, distanceM:distance, timeMs:ms, stepsCount, occurredAt} = row;
  const created = typeof occurredAt === 'string' ? Date.parse(occurredAt) : NaN;
  if (!Number.isFinite(created) || created > now || !isRecordedDistance(distance) || !validTime(ms)) return null;
  // raceHistoryFromServer has already suppressed explicitly empty motion recordings.
  const steps = stepsCount !== null && Number.isSafeInteger(stepsCount) && stepsCount >= 0 ? stepsCount : null;
  if (row.archivedPersonal === true) {
    if (row.completed !== false || row.outcome !== 'pending' || row.opponentTimeMs !== null) return null;
    return {id, mode:'archive', distance, ms, created, steps, outcome:null, opponentMs:null};
  }
  const {opponentTimeMs:opponentMs, outcome} = row;
  if ((row.archivedPersonal !== undefined && row.archivedPersonal !== false) ||
      row.completed !== true || !validId(row.opponentUserId) || !validTime(opponentMs) ||
      outcome !== (ms < opponentMs ? 'won' : ms > opponentMs ? 'lost' : 'tie')) return null;
  return {id, mode:'duel', distance, ms, created, steps, outcome, opponentMs};
}

function trainingResult(row: StoredGhostSession, now: number): HistoryRun | null {
  const {id, target_distance_m:distance, elapsed_ms:ms, motion_samples:samples} = row;
  if (row.run_state !== 'finished' || !hasValidGhostHistoryMeasurements([row]) ||
      !isRecordedDistance(distance) || !validTime(ms)) return null;
  const created = Date.parse(row.created_at);
  if (created > now) return null;
  const steps = row.motion_permission === 'granted' &&
    (samples == null || (Number.isSafeInteger(samples) && samples > 0)) ? row.steps_count : null;
  return {id, mode:'ghost', distance, ms, created, steps, outcome:null, opponentMs:null};
}

/** Project the current account's loaded history without carrying participant
 * identities or sensor details into the display model. IDs are table-local.
 * Reserve even rejected rows so an ambiguous pair cannot win by input order. */
export function accountHistory(
  races: readonly RaceHistoryItem[], ghosts: readonly StoredGhostSession[], now: number,
): HistoryRun[] {
  if (!Number.isFinite(now)) return [];
  const rows = new Map<string, HistoryRun | null>();
  function add(mode: HistoryRun['mode'], id: string, run: HistoryRun | null) {
    const key = mode + ':' + id;
    rows.set(key, rows.has(key) ? null : run);
  }
  for (const row of races) {
    if (validId(row?.id)) add(row.archivedPersonal === true ? 'archive' : 'duel', row.id, personalResult(row, now));
  }
  for (const row of ghosts) {
    if (validId(row?.id)) add('ghost', row.id, trainingResult(row, now));
  }
  return [...rows.values()].filter((run): run is HistoryRun => run !== null).sort((a,b) => b.created - a.created);
}
