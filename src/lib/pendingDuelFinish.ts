import { isRecordedDistance } from './sprintDistance.ts';
import type { DuelMetrics } from '../db/submitDuelResult.ts';
import { SPRINT_STEP_COUNTER_VERSION } from './liveStepPeaks.ts';
import { duelObservedStepMetrics } from './duelMotionEvidence.ts';
import { canonicalDuelId, inspectActiveDuelId, pruneInvalidActiveDuelId } from './activeDuelStorage.ts';

/** Recover only the last measured finish for this account. Browser data is
 * untrusted and does not confer ranking eligibility or prove a sprint. */
export type PendingFinish = Readonly<{
  userId: string; duelId: string; timeMs: number; startedAt: number;
  // Local GPS epoch; startedAt remains the canonical server start identity.
  measurementStartedAt?: number;
  targetDistanceM: number; metrics?: DuelMetrics;
}>;
// Build 951 sweeps all v1 keys at startup and deletes unknown distances.
// Keep its 50/75/100 m recovery path intact across both upgrade directions.
const PREFIX = 'runnit:pending-finish:v1:';
const SPRINT_60 = 'runnit:pending-finish:v2:';
const PREFIXES = [PREFIX, SPRINT_60];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_AGE_MS = 4 * 60 * 60 * 1000;
const CLOCK_HOLD = Symbol('pending finish ahead of device clock');

function finiteFields(source: Record<string, unknown>, names: readonly string[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const name of names) {
    const value = source[name];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) result[name] = value;
  }
  return result;
}
function aggregateMetrics(value: unknown): DuelMetrics | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const source = value as Record<string, unknown>;
  const result: DuelMetrics = finiteFields(source, ['stepsCount','stepLengthAvgM','maxSpeedMps','maxAccelMps2','distanceM']);
  if (source.metricsJson && typeof source.metricsJson === 'object') {
    const diagnostic = source.metricsJson as Record<string, unknown>;
    const fields: Record<string, unknown> = finiteFields(diagnostic, ['avgAccuracyM','samplesUsed','rejectedSamples','staleFixes','motionCoverage','motionSamples','motionGapCount','sprintCadenceSpm']);
    if (typeof diagnostic.usedPrestartFix === 'boolean') fields.usedPrestartFix = diagnostic.usedPrestartFix;
    if (diagnostic.measurement === 'gps-displacement-v1') fields.measurement = diagnostic.measurement;
    if (diagnostic.stepCounterVersion === SPRINT_STEP_COUNTER_VERSION) fields.stepCounterVersion = diagnostic.stepCounterVersion;
    if (typeof diagnostic.motionEvidence === 'string' && ['consistent','uncertain','incomplete'].includes(diagnostic.motionEvidence)) fields.motionEvidence = diagnostic.motionEvidence;
    fields.verification = 'unverified';
    result.metricsJson = fields;
  }
  // Same optional step contract as live measurement and RPC submission.
  return { ...result, ...duelObservedStepMetrics(result.stepsCount, result.stepLengthAvgM, result.metricsJson) };
}
// Preserve the original spelling for storage and the existing v1 → v2 copy.
function validatedFinish(value: unknown, userId: string, now: number): PendingFinish | null {
  if (typeof userId !== 'string' || !UUID.test(userId) || !value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const duelId = raw.duelId;
  if (raw.userId !== userId || typeof duelId !== 'string' || !UUID.test(duelId) ||
      typeof raw.startedAt !== 'number' || !Number.isFinite(raw.startedAt) ||
      typeof raw.timeMs !== 'number' || !Number.isSafeInteger(raw.timeMs) || raw.timeMs <= 0 ||
      raw.timeMs > MAX_AGE_MS || !Number.isFinite(now) ||
      typeof raw.targetDistanceM !== 'number' || !isRecordedDistance(raw.targetDistanceM)) return null;
  // Legacy records contain only the server epoch. New records carry the
  // same local start that was used for GPS elapsed time. Never compare a
  // calibrated server timestamp directly with the device's wall clock.
  const measurementStart = raw.measurementStartedAt === undefined ? raw.startedAt : raw.measurementStartedAt;
  if (typeof measurementStart !== 'number' || !Number.isFinite(measurementStart) ||
      measurementStart + raw.timeMs > now + 2000 ||
      now - measurementStart > MAX_AGE_MS) return null;
  return { userId, duelId, startedAt: raw.startedAt, timeMs: raw.timeMs,
    ...(raw.measurementStartedAt === undefined ? {} : {measurementStartedAt: measurementStart}),
    targetDistanceM: raw.targetDistanceM, metrics: aggregateMetrics(raw.metrics) };
}
function normalized(finish: PendingFinish): PendingFinish {
  return {...finish, duelId: finish.duelId.toLowerCase()};
}
export function parsePendingFinish(value: unknown, userId: string, duelId: string, now = Date.now()): PendingFinish | null {
  const clean = validatedFinish(value, userId, now);
  return clean && clean.duelId.toLowerCase() === canonicalDuelId(duelId) ? normalized(clean) : null;
}
export function rememberPendingFinish(payload: PendingFinish): boolean {
  if (typeof window === 'undefined') return false;
  const clean = validatedFinish(payload, payload.userId, Date.now());
  if (!clean) return false;
  try {
    const storage = window.localStorage;
    const key = (clean.targetDistanceM === 60 ? SPRINT_60 : PREFIX) + clean.userId;
    const encoded = JSON.stringify(clean);
    const raw = storage.getItem(key);
    const previous = decodeStoredFinish(raw, clean.userId, Date.now(), clean.targetDistanceM === 60);
    if (previous === CLOCK_HOLD) return false;
    if (clean.targetDistanceM !== 60 && previous?.targetDistanceM === 60) {
      // A failed upgrade copy must not be overwritten by a later v1 save.
      migrateSprint60(storage, previous, raw);
      if (storage.getItem(key) !== null) return false;
    } else if (previous) {
      // A retry can race another tab or follow an ambiguous readback.
      // Never replace another live measurement with this one.
      return JSON.stringify(normalized(previous)) === JSON.stringify(normalized(clean)) && storage.getItem(key) === raw;
    } else if (storage.getItem(key) !== raw) return false;
    storage.setItem(key, encoded);
    return storage.getItem(key) === encoded;
  } catch { return false; }
}
// A clock correction after a loss of connectivity can put a genuine finish
// ahead of the device. Keep only a bounded reservation, never expose that
// time or its ID for discovery, migration, display or submission.
function decodeStoredFinish(raw: string | null, userId: string, now: number,
  sprintOnly = false): PendingFinish | typeof CLOCK_HOLD | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw);
    const start = value?.measurementStartedAt === undefined ? value?.startedAt : value.measurementStartedAt;
    if (sprintOnly && value?.targetDistanceM !== 60) return null;
    if (typeof start === 'number' && typeof value.timeMs === 'number') {
      const end = start + value.timeMs;
      if (Number.isFinite(now) && end > now + 2000 && end <= now + MAX_AGE_MS &&
          validatedFinish(value, userId, end)) return CLOCK_HOLD;
    }
    return validatedFinish(value, userId, now);
  } catch { return null; }
}

// Copy only validated aggregates. Never trade one outstanding duel for
// another or delete the old entry before the new copy can be read back.
function migrateSprint60(storage: Storage, finish: PendingFinish, source: string | null): void {
  const from = PREFIX + finish.userId;
  const to = SPRINT_60 + finish.userId;
  const encoded = JSON.stringify(finish);
  if (storage.getItem(from) !== source) return;
  if (storage.getItem(to) === null) storage.setItem(to, encoded);
  if (storage.getItem(to) === encoded && storage.getItem(from) === source) storage.removeItem(from);
}

function readSlot(storage: Storage, prefix: string, userId: string, now: number, prune: boolean) {
  const key = prefix + userId;
  const raw = storage.getItem(key);
  const clean = decodeStoredFinish(raw, userId, now, prefix === SPRINT_60);
  if (clean) return clean;
  if (prune && raw !== null && storage.getItem(key) === raw) storage.removeItem(key);
  return null;
}

// Different duels can coexist after a rollback. Pick the newer local
// measurement for discovery, but allow exact recovery of either duel.
function findFinish(userId: string, now: number, duelId?: string) {
  let clock = false;
  let unreadable = false;
  let found: PendingFinish | null = null;
  for (const prefix of PREFIXES) {
    try {
      const stored = readSlot(window.localStorage, prefix, userId, now, duelId !== undefined);
      if (stored === CLOCK_HOLD) clock = true;
      if (!stored || stored === CLOCK_HOLD) continue;
      const item = normalized(stored);
      if (duelId !== undefined && item.duelId !== duelId) continue;
      if (!found || item.duelId === found.duelId ||
          (item.measurementStartedAt ?? item.startedAt) >= (found.measurementStartedAt ?? found.startedAt)) {
        found = item;
      }
    } catch { unreadable = true; }
  }
  return {found, clock, unreadable};
}

/** Read-only fallback when the active-duel key is missing. The ID only
 * selects the server row to check. Re-read the matching finish after
 * confirming membership, start and distance, even if this hint was valid. */
export function readPendingDuelId(userId: string): string | null {
  return inspectFinishRecovery(userId).duelId;
}

export function hasFinishClockConflict(userId: string): boolean {
  return typeof window !== 'undefined' && typeof userId === 'string' && UUID.test(userId) &&
    findFinish(userId, Date.now()).clock;
}

// Read both slots once. A readable sibling is evidence for a start guard,
// but an incomplete read must never redirect recovery to a different race.
export function inspectFinishRecovery(userId: string) {
  const now = Date.now();
  if (typeof window === 'undefined' || typeof userId !== 'string' ||
      !UUID.test(userId) || !Number.isFinite(now)) {
    return {duelId: null, hold: 'unavailable', clock: false} as const;
  }
  const {found, clock, unreadable} = findFinish(userId, now);
  const hold: 'unavailable' | 'clock' | null = unreadable ? 'unavailable' : clock && !found ? 'clock' : null;
  return {duelId: found?.duelId ?? null, hold, clock} as const;
}

export function inspectPendingFinish(userId: string): 'free' | 'pending' | 'clock' | 'unavailable' {
  const {duelId, clock, hold} = inspectFinishRecovery(userId);
  return duelId ? 'pending' : clock ? 'clock' : hold ?? 'free';
}

// On the map a readable hint can be reconciled with a newer server match.
// An unreadable one must not look like an empty slot. An exact pending time
// already identifies the race to recover and takes priority over that hint.
export function inspectDuelRecovery(userId: string) {
  const {duelId, hold} = inspectFinishRecovery(userId);
  const hint = duelId || hold ? null : inspectActiveDuelId(userId);
  return {
    pending: duelId,
    hint: hint ?? null,
    hold: hint === undefined ? 'unavailable' as const : hold,
    blocksOffer: !!duelId || !!hold || hint === undefined,
  };
}

export function inspectDuelStart(userId: string, matchedId: string | null = null) {
  const active = inspectActiveDuelId(userId);
  if (active === undefined) return 'unavailable';
  if (active && active !== matchedId) return 'occupied';
  const finish = inspectPendingFinish(userId);
  if (finish === 'unavailable') return 'unavailable';
  if (finish !== 'free') return 'occupied';
  return active ? 'matched' : 'free';
}

// Admission may run on every GPS callback. It must not remove a receipt
// on a transient clock jump. Leave expiry cleanup to recovery itself.
export function hasPendingDuelFinish(userId: string): boolean {
  return inspectPendingFinish(userId) !== 'free';
}

/** One startup sweep for account-keyed race recovery records.
 * Keep valid records for every account; never clear unrelated storage. */
export function pruneRaceRecoveryStorage(now = Date.now()): void {
  if (typeof window === 'undefined' || !Number.isFinite(now)) return;
  try {
    const storage = window.localStorage;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null) keys.push(key);
    }
    for (const key of keys) {
      // A failure on one record must not prevent cleanup of subsequent ones.
      try {
        const prefix = PREFIXES.find(p => key.startsWith(p));
        if (prefix) {
          const userId = key.slice(prefix.length);
          if (!UUID.test(userId)) continue;
          const item = readSlot(storage, prefix, userId, now, true);
          if (prefix === PREFIX && item !== CLOCK_HOLD && item?.targetDistanceM === 60) {
            // Prune an expired destination regardless of enumeration order.
            readSlot(storage, SPRINT_60, userId, now, true);
            const raw = storage.getItem(key);
            const current = decodeStoredFinish(raw, userId, now);
            if (current !== CLOCK_HOLD && current?.targetDistanceM === 60) migrateSprint60(storage, current, raw);
          }
        } else {
          pruneInvalidActiveDuelId(storage, key);
        }
      } catch { /* Best effort per key. */ }
    }
  } catch { /* Restricted storage must not prevent startup. */ }
}

export function readPendingFinish(userId: string, duelId: string): PendingFinish | null {
  const expected = canonicalDuelId(duelId);
  if (typeof userId !== 'string' || !UUID.test(userId) || !expected || typeof window === 'undefined') return null;
  return findFinish(userId, Date.now(), expected).found;
}
export function forgetPendingFinish(userId: string, duelId: string): void {
  const expected = canonicalDuelId(duelId);
  if (typeof userId !== 'string' || !UUID.test(userId) || !expected || typeof window === 'undefined') return;
  for (const prefix of PREFIXES) {
    try {
      const storage = window.localStorage;
      const key = prefix + userId;
      const raw = storage.getItem(key);
      const item = decodeStoredFinish(raw, userId, Date.now());
      if (item && item !== CLOCK_HOLD && (prefix === PREFIX || item.targetDistanceM === 60) &&
          item.duelId.toLowerCase() === expected && storage.getItem(key) === raw) storage.removeItem(key);
    } catch { /* storage may be unavailable */ }
  }
}
