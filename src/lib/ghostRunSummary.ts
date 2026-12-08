import { hasValidGpsCoordinates } from './gpsCoordinates.ts';
import { MAX_MOTION_GAP_MS, motionCaptureTruncatedAt, motionWindowGapCount, summarizeMotionWindow } from './motionGap.ts';
import { isValidAccelerationMagnitude } from './motionMagnitude.ts';
import { raceStepTimestamps, SPRINT_STEP_COUNTER_VERSION } from './liveStepPeaks.ts';
import type { GpsSample, GpsSprintState } from './sprintGps';
import { gpsGapDiagnostics, observedGpsAcceleration, peakSpeedPositionContext } from './sprintGps.ts';

export type MotionPermission = 'granted' | 'denied' | 'unavailable';
export type DiagnosticSummary = {
  target_distance_m: number;
  run_state: 'finished' | 'stopped';
  elapsed_ms: number | null;
  observed_distance_m: number;
  steps_count: number;
  gps_accepted: number;
  gps_rejected: number;
  motion_samples: number;
  motion_gaps: number;
  max_speed_mps: number;
  motion_permission: MotionPermission;
  interrupted: boolean;
};

export function safeNumber(value: number, digits = 2): number {
  return Number.isFinite(value) ? Number(value.toFixed(digits)) : 0;
}

/** Limit finish diagnostics to the interpolated crossing, not the later GPS
 * confirmation. A confirmed peak can precede the sample that confirmed it.
 * Do not invent missing samples or steps. */
export function ghostFinishMotion<T extends { t_ms: number; steps: number }>(
  trace: readonly T[], stepTimestampsMs: readonly number[], startedAtMs: number, finishedAtMs: number,
  firstMotionOmittedMs: number | null = null,
): { trace: T[]; steps: number; gaps: number } {
  const cutoff = finishedAtMs - startedAtMs;
  const peaks = raceStepTimestamps(stepTimestampsMs, startedAtMs, finishedAtMs);
  let index = 0;
  let gaps = 0;
  let previous: number | null = null;
  const retained = trace.filter(s => Number.isFinite(s.t_ms) && s.t_ms >= 0 && s.t_ms <= cutoff)
    .map(s => {
      if (previous !== null && s.t_ms - previous > MAX_MOTION_GAP_MS) gaps++;
      previous = s.t_ms;
      while (index < peaks.length && peaks[index] - startedAtMs <= s.t_ms) index++;
      return { ...s, steps: index };
    });
  gaps = motionWindowGapCount(0, cutoff, retained[0]?.t_ms, retained[retained.length - 1]?.t_ms, retained.length, gaps,
    { trailing: motionCaptureTruncatedAt(firstMotionOmittedMs, cutoff) });
  return { trace: retained, steps: peaks.length, gaps };
}

/** Experimental GPS and IMU summary, never eligible for official standings. */
export function ghostSummary(state: GpsSprintState, steps: number, imu: number, gaps: number,
  permission: MotionPermission, interrupted: boolean, finish: boolean): DiagnosticSummary {
  const completed = finish && state.finishTimestampMs !== null;
  return {
    target_distance_m: state.targetMeters,
    run_state: completed ? 'finished' : 'stopped',
    elapsed_ms: completed
      ? Math.max(1, Math.round((state.finishTimestampMs as number) - state.startedAtMs))
      : null,
    observed_distance_m: safeNumber(state.distanceM),
    steps_count: Math.max(0, Math.floor(steps)),
    gps_accepted: state.acceptedSamples,
    gps_rejected: state.rejectedSamples,
    motion_samples: Math.max(0, Math.floor(imu)),
    motion_gaps: Math.max(0, Math.floor(gaps)),
    // Preserve the shared evaluator's precision through the saved summary
    // and reference export, as duel does. Round only in the UI.
    max_speed_mps: Number.isFinite(state.maxSpeedMps) ? state.maxSpeedMps : 0,
    motion_permission: permission,
    interrupted,
  };
}

/** Local diagnostic values: unknown is null, never a fabricated zero.
 * Relative positions are approximate and do not change the sprint evaluator. */
export function ghostRelativeGpsFix(sample: GpsSample, origin: GpsSample | null, startedAtMs: number) {
  const validCoordinates = origin !== null && hasValidGpsCoordinates(origin) && hasValidGpsCoordinates(sample);
  const deltaMs = sample.timestampMs - startedAtMs;
  const validTime = Number.isFinite(deltaMs) && deltaMs >= 0;
  return {
    t_ms: validTime ? deltaMs : null,
    east_m: validCoordinates ? safeNumber(((sample.longitude - origin.longitude + 540) % 360 - 180) *
      111320 * Math.cos(origin.latitude * Math.PI / 180)) : null,
    north_m: validCoordinates ? safeNumber((sample.latitude - origin.latitude) * 111320) : null,
    accuracy_m: Number.isFinite(sample.accuracyM) && sample.accuracyM >= 0 ? safeNumber(sample.accuracyM) : null,
  };
}

/** Local IMU context over the acquisition interval(s) supporting a GPS peak.
 * Phone acceleration magnitude is not runner acceleration or validation of speed.
 * Keep the original GPS support window visible via fullGpsIntervalInRace. */
function peakMotionContext(
  peak: { startOffsetMs: number; endOffsetMs: number } | null | undefined,
  cutoff: number, firstMotionOmittedMs: number | null,
  motionTrace?: readonly { t_ms: number; magnitude: number }[],
) {
  if (!peak || !motionTrace) return null;
  const windowStart = Math.max(0, peak.startOffsetMs);
  const windowEnd = Math.min(cutoff, peak.endOffsetMs);
  if (!Number.isFinite(windowStart) || !Number.isFinite(windowEnd) || windowEnd <= windowStart) return null;
  const samples = motionTrace.filter(s => Number.isFinite(s.t_ms) && s.t_ms >= windowStart && s.t_ms <= windowEnd &&
    isValidAccelerationMagnitude(s.magnitude));
  const traceTruncated = motionCaptureTruncatedAt(firstMotionOmittedMs, windowEnd);
  const { coverage, gaps } = summarizeMotionWindow(samples, s => s.t_ms, windowStart, windowEnd,
    undefined, { trailing: traceTruncated });
  let maxMagnitude: number | null = null;
  for (const sample of samples) maxMagnitude = Math.max(maxMagnitude ?? 0, sample.magnitude);
  return { windowStartOffsetMs: windowStart, windowEndOffsetMs: windowEnd,
    fullGpsIntervalInRace: windowStart === peak.startOffsetMs && windowEnd === peak.endOffsetMs,
    motionSamples: samples.length, motionCoverage: coverage, motionGapCount: gaps,
    traceTruncated,
    maxPhoneAccelerationMagnitudeMps2: maxMagnitude };
}

/** Local export metadata only. The primed anchor is not in the live GPS trace,
 * which may also include the confirmation fix after the estimated crossing.
 * Motion omitted after the crossing does not truncate the exported sprint. */
export function ghostTraceDiagnostics(state: GpsSprintState, gpsOmitted: number,
  firstMotionOmittedMs: number | null, motionTrace?: readonly { t_ms: number; magnitude: number }[]) {
  const origin = state.origin;
  const age = origin === null ? NaN : state.startedAtMs - origin.timestampMs;
  const last = state.lastAccepted;
  const observed = last === null ? NaN : last.timestampMs - state.startedAtMs;
  const cutoff = state.finishTimestampMs === null ? Infinity : state.finishTimestampMs - state.startedAtMs;
  const motionTruncated = motionCaptureTruncatedAt(firstMotionOmittedMs, cutoff);
  const acceleration = observedGpsAcceleration(state);
  const peakAcceleration = acceleration === null ? null : state.peakAccelerationInterval ?? null;
  return {
    stepCounterVersion: SPRINT_STEP_COUNTER_VERSION,
    startFixAgeMs: Number.isFinite(age) && age >= 0 ? age : null,
    startFixAccuracyM: origin !== null && Number.isFinite(origin.accuracyM) && origin.accuracyM >= 0
      ? origin.accuracyM : null,
    observationMs: Number.isFinite(observed) ? Math.max(0, observed) : null,
    crossingIntervalMs: state.finishTimestampMs !== null ? state.crossingIntervalMs : null,
    ...gpsGapDiagnostics(state),
    peakSpeedInterval: state.peakSpeedInterval ?? null,
    peakSpeedPositionContext: peakSpeedPositionContext(state),
    peakSpeedMotionContext: peakMotionContext(state.peakSpeedInterval, cutoff, firstMotionOmittedMs, motionTrace),
    maxAccelMps2: acceleration === null ? null : safeNumber(acceleration),
    peakAccelerationInterval: peakAcceleration,
    peakAccelerationMotionContext: peakMotionContext(peakAcceleration, cutoff, firstMotionOmittedMs, motionTrace),
    gpsTraceOmitted: gpsOmitted,
    motionTraceTruncated: motionTruncated,
    motionTraceFirstOmittedMs: motionTruncated ? firstMotionOmittedMs : null,
  };
}
