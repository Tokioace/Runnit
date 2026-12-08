import { gpsGapDiagnostics, peakSpeedPositionContext, observedGpsAcceleration, gpsAccelerationForStorage, advanceLiveGpsSprint, createGpsSprint, isFreshLiveGpsFix, separateGpsCrossingAfterGap, type GpsSample, type GpsSprintState } from './sprintGps.ts';
import { createExperimentalRunReport, gpsFieldObservationMs, isFreshStartFix, primeGpsSprint } from './gpsField.ts';
import type { DuelMetrics } from '../db/submitDuelResult.ts';
import { duelObservedStepMetrics, type DuelMotionEvidence } from './duelMotionEvidence.ts';
import { SPRINT_STEP_COUNTER_VERSION } from './liveStepPeaks.ts';

/** Unverified client measurement only. Not server-side anti-cheat or proof of a sprint. */
type DuelGpsMeasurement = Readonly<{
  sprint: GpsSprintState;
  accuracySum: number;
  usedPrestartFix: boolean;
  staleFixes: number;
  resumeAfterMs?: number;
  /** Explicit recovery episodes, separate from silent >3 s observation gaps. */
  recoveryEpisodes?: number;
}>;

export function createDuelGpsMeasurement(targetM: number, startedAtMs: number, startFix: GpsSample | null): DuelGpsMeasurement {
  const initial = createGpsSprint(targetM, startedAtMs);
  if (isFreshStartFix(startFix, startedAtMs)) {
    return { sprint: primeGpsSprint(initial, startFix), accuracySum: startFix.accuracyM,
      usedPrestartFix: true, staleFixes: 0 };
  }
  return { sprint: initial, accuracySum: 0, usedPrestartFix: false, staleFixes: 0 };
}

/** A rejected abort or reported GPS outage interrupts crossing and speed
 * evidence, not the race clock. Require new fixes after the boundary. */
export function resumeDuelGpsMeasurement(state: DuelGpsMeasurement, resumedAtMs: number): DuelGpsMeasurement {
  if (state.sprint.finishTimestampMs !== null || !Number.isFinite(resumedAtMs)) return state;
  return { ...state, resumeAfterMs: Math.max(resumedAtMs, state.resumeAfterMs ?? -Infinity),
    recoveryEpisodes: (state.recoveryEpisodes ?? 0) + Number(state.resumeAfterMs === undefined),
    sprint: { ...state.sprint, previousSpeedMps: null, previousSpeedStartOffsetMs: undefined, beyondTargetCount: 0,
      crossingTimestampMs: null, crossingIntervalMs: null } };
}

export function advanceDuelGpsMeasurement(state: DuelGpsMeasurement, sample: GpsSample, receivedAtMs: number): DuelGpsMeasurement {
  // A reported interruption has its own acceptance boundary. Preserve
  // completed measurements even when a late callback predates that boundary.
  if (state.sprint.finishTimestampMs === null && state.resumeAfterMs !== undefined &&
      sample.timestampMs <= state.resumeAfterMs) {
    return { ...state, staleFixes: state.staleFixes + 1,
      sprint: { ...state.sprint, rejectedSamples: state.sprint.rejectedSamples + 1, lastDecision: 'invalid-sample' } };
  }
  // Same live GPS freshness, displacement, gap and crossing rules as Ghost.
  const sprint = advanceLiveGpsSprint(state.sprint, sample, receivedAtMs);
  if (sprint.lastDecision !== 'accepted') {
    // Distinguish stale callbacks from other invalid samples for existing
    // duel diagnostics; do not repeat freshness checks on accepted fixes.
    const stale = sprint.lastDecision === 'invalid-sample' && !isFreshLiveGpsFix(sample, receivedAtMs);
    return { ...state, sprint, staleFixes: state.staleFixes + (stale ? 1 : 0) };
  }
  const observationGap = sprint.observationGapCount !== state.sprint.observationGapCount;
  if (state.resumeAfterMs !== undefined || observationGap) {
    // The shared evaluator already separated silent observation gaps.
    // Only an explicit interruption without such a gap needs this adjustment.
    return { ...state, resumeAfterMs: undefined,
      accuracySum: state.accuracySum + sample.accuracyM,
      sprint: observationGap ? sprint : separateGpsCrossingAfterGap(state.sprint, sprint) };
  }
  return { ...state, sprint, accuracySum: state.accuracySum + sample.accuracyM };
}

/** Only aggregate diagnostic values cross the submission boundary. No coordinates. */
export function duelGpsMetrics(state: DuelGpsMeasurement, steps: number, motion?: DuelMotionEvidence): DuelMetrics {
  const sprint = state.sprint;
  // Steps are counted through the interpolated finish, not the later
  // confirmation fix. Use the displacement at that same crossing for the
  // estimated step length; retain the observed fix distance for diagnostics.
  const stepDistanceM = sprint.finishTimestampMs !== null ? sprint.targetMeters : sprint.distanceM;
  return {
    ...duelObservedStepMetrics(steps, steps > 0 ? stepDistanceM / steps : undefined, motion),
    maxSpeedMps: sprint.maxSpeedMps,
    // Missing interval evidence is not a measured zero. Preserve existing precision.
    maxAccelMps2: gpsAccelerationForStorage(observedGpsAcceleration(sprint)) ?? undefined,
    distanceM: sprint.distanceM,
    metricsJson: {
      avgAccuracyM: sprint.acceptedSamples ? state.accuracySum / sprint.acceptedSamples : null,
      samplesUsed: sprint.acceptedSamples,
      rejectedSamples: sprint.rejectedSamples,
      staleFixes: state.staleFixes,
      usedPrestartFix: state.usedPrestartFix,
      measurement: 'gps-displacement-v1',
      stepCounterVersion: SPRINT_STEP_COUNTER_VERSION,
      verification: 'unverified',
      ...(motion ? { motionEvidence: motion.motionEvidence, motionCoverage: motion.motionCoverage,
        motionSamples: motion.motionSamples, motionGapCount: motion.motionGapCount,
        ...(motion.sprintCadenceSpm !== null ? { sprintCadenceSpm: motion.sprintCadenceSpm } : {}) } : {}),
    },
  };
}

/** Local reference evidence only; a recovered server result cannot reconstruct this.
 * No IDs, timestamps, coordinates, native samples or ranking fields. */
export function duelReferenceReport(state: DuelGpsMeasurement, steps?: number, motion?: DuelMotionEvidence) {
  const sprint = state.sprint;
  if (sprint.finishTimestampMs === null) return null;
  const report = createExperimentalRunReport('device-gps', sprint);
  return {
    schema: 'runnit-duel-diagnostic-v1' as const,
    raw_location_included: false as const,
    ...report,
    durationSeconds: Math.round(Math.max(1, sprint.finishTimestampMs - sprint.startedAtMs)) / 1000,
    observationMs: gpsFieldObservationMs(sprint),
    crossingIntervalMs: sprint.crossingIntervalMs,
    ...gpsGapDiagnostics(sprint),
    recoveryEpisodes: state.recoveryEpisodes ?? 0,
    performance: {
      stepsCount: duelObservedStepMetrics(steps, undefined, motion).stepsCount ?? null,
      stepCounterVersion: SPRINT_STEP_COUNTER_VERSION,
      motionSamples: motion?.motionSamples ?? null,
      motionGapCount: motion?.motionGapCount ?? null,
      motionEvidence: motion?.motionEvidence ?? null,
      peakSpeedInterval: sprint.peakSpeedInterval ?? null,
      peakSpeedPositionContext: peakSpeedPositionContext(sprint),
      maxAccelMps2: observedGpsAcceleration(sprint),
      peakAccelerationInterval: sprint.peakAccelerationInterval ?? null,
    },
  };
}
export type DuelReferenceReport = NonNullable<ReturnType<typeof duelReferenceReport>>;
