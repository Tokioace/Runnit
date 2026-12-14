import { isRecordedDistance } from './sprintDistance.ts';
import type { DuelMetrics } from '../db/submitDuelResult.ts';
import { SPRINT_STEP_COUNTER_VERSION } from './liveStepPeaks.ts';
import { duelObservedStepMetrics } from './duelMotionEvidence.ts';
import { pruneInvalidActiveDuelId } from './activeDuelStorage.ts';

/** Recover only the last measured finish for this account. Browser data is
 * untrusted and does not confer ranking eligibility or prove a sprint. */
export type PendingFinish = Readonly<{
  userId: string; duelId: string; timeMs: number; startedAt: number;
  // Local GPS epoch; startedAt remains the canonical server start identity.
  measurementStartedAt?: number;
  targetDistanceM: number; metrics?: DuelMetrics;
}>;
const PREFIX = 'runnit:pending-finish:v1:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_AGE_MS = 4 * 60 * 60 * 1000;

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
export function parsePendingFinish(value: unknown, userId: string, duelId: string, now = Date.now()): PendingFinish | null {
  if (!UUID.test(userId) || !UUID.test(duelId) || !value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (raw.userId !== userId || raw.duelId !== duelId ||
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
export function rememberPendingFinish(payload: PendingFinish): boolean {
  if (typeof window === 'undefined') return false;
  const clean = parsePendingFinish(payload, payload.userId, payload.duelId);
  if (!clean) return false;
  try { window.localStorage.setItem(PREFIX + payload.userId, JSON.stringify(clean)); return true; }
  catch { return false; }
}
function decodeStoredFinish(raw: string | null, userId: string, now: number): PendingFinish | null {
  if (raw === null) return null;
  try {
    const value = JSON.parse(raw);
    return typeof value?.duelId === 'string' ? parsePendingFinish(value, userId, value.duelId, now) : null;
  } catch { return null; }
}

/** Read-only fallback when the active-duel key is missing. The ID only
 * selects the server row to check. Re-read the matching finish after
 * confirming membership, start and distance, even if this hint was valid. */
export function readPendingDuelId(userId: string): string | null {
  if (typeof userId !== 'string' || !UUID.test(userId) || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PREFIX + userId);
    return decodeStoredFinish(raw, userId, Date.now())?.duelId ?? null;
  } catch { return null; }
}

// Validate the stored identity before matching the requested duel. Expired
// or malformed records must not survive merely because another duel is read.
function readStoredPendingFinish(storage: Storage, userId: string, now: number): PendingFinish | null {
  const key = PREFIX + userId;
  const raw = storage.getItem(key);
  if (raw === null) return null;
  const clean = decodeStoredFinish(raw, userId, now);
  // Best effort: do not intentionally remove a replacement from another tab.
  if (!clean && storage.getItem(key) === raw) storage.removeItem(key);
  return clean;
}

/** A new route attempt must never take precedence over a pending finish. */
export function hasPendingDuelFinish(userId: string): boolean {
  if (!UUID.test(userId)) return true;
  try { return readStoredPendingFinish(window.localStorage, userId, Date.now()) !== null; }
  catch { return true; }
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
        if (key.startsWith(PREFIX)) {
          const userId = key.slice(PREFIX.length);
          if (UUID.test(userId)) readStoredPendingFinish(storage, userId, now);
        } else {
          pruneInvalidActiveDuelId(storage, key);
        }
      } catch { /* Best effort per key. */ }
    }
  } catch { /* Restricted storage must not prevent startup. */ }
}

export function readPendingFinish(userId: string, duelId: string): PendingFinish | null {
  if (!UUID.test(userId) || !UUID.test(duelId) || typeof window === 'undefined') return null;
  try {
    const clean = readStoredPendingFinish(window.localStorage, userId, Date.now());
    return clean?.duelId === duelId ? clean : null;
  } catch { return null; }
}
export function forgetPendingFinish(userId: string, duelId: string): void {
  if (!UUID.test(userId) || !UUID.test(duelId) || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(PREFIX + userId);
    if (raw && JSON.parse(raw)?.duelId === duelId) window.localStorage.removeItem(PREFIX + userId);
  } catch { /* storage may be unavailable */ }
}
