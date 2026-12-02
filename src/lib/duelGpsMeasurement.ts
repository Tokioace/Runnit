import { advanceLiveGpsSprint, createGpsSprint, haversineMeters, isFreshLiveGpsFix, separateGpsCrossingAfterGap, type GpsSample, type GpsSprintState } from './sprintGps.ts';
import { isFreshStartFix, primeGpsSprint } from './gpsField.ts';
import type { DuelMetrics } from '../db/submitDuelResult.ts';
import type { DuelMotionEvidence } from './duelMotionEvidence.ts';

/** Unverified client measurement only. Not server-side anti-cheat or proof of a sprint. */
type DuelGpsMeasurement = Readonly<{
  sprint: GpsSprintState;
  accuracySum: number;
  previousSpeedMps: number | null;
  maxAccelMps2: number;
  usedPrestartFix: boolean;
  staleFixes: number;
  resumeAfterMs?: number;
}>;

export function createDuelGpsMeasurement(targetM: number, startedAtMs: number, startFix: GpsSample | null): DuelGpsMeasurement {
  const initial = createGpsSprint(targetM, startedAtMs);
  if (isFreshStartFix(startFix, startedAtMs)) {
    return { sprint: primeGpsSprint(initial, startFix), accuracySum: startFix.accuracyM,
      previousSpeedMps: null, maxAccelMps2: 0, usedPrestartFix: true, staleFixes: 0 };
  }
  return { sprint: initial, accuracySum: 0, previousSpeedMps: null,
    maxAccelMps2: 0, usedPrestartFix: false, staleFixes: 0 };
}

/** A rejected abort or reported GPS outage interrupts crossing and speed
 * evidence, not the race clock. Require new fixes after the boundary. */
export function resumeDuelGpsMeasurement(state: DuelGpsMeasurement, resumedAtMs: number): DuelGpsMeasurement {
  if (state.sprint.finishTimestampMs !== null || !Number.isFinite(resumedAtMs)) return state;
  return { ...state, resumeAfterMs: Math.max(resumedAtMs, state.resumeAfterMs ?? -Infinity),
    previousSpeedMps: null, sprint: { ...state.sprint, beyondTargetCount: 0,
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
  const previous = state.sprint.lastAccepted;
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
    return { ...state, resumeAfterMs: undefined, previousSpeedMps: null,
      accuracySum: state.accuracySum + sample.accuracyM,
      sprint: observationGap ? sprint : separateGpsCrossingAfterGap(state.sprint, sprint) };
  }
  let speed = state.previousSpeedMps;
  let maxAccel = state.maxAccelMps2;
  // Keep confirmation diagnostics, but exclude the post-crossing interval from peak acceleration.
  if (previous && sprint.finishTimestampMs === null) {
    const dt = (sample.timestampMs - previous.timestampMs) / 1000;
    // Observation gaps were handled above, before using interval averages.
    speed = haversineMeters(previous, sample) / dt;
    if (state.previousSpeedMps !== null) {
      maxAccel = Math.max(maxAccel, Math.abs(speed - state.previousSpeedMps) / dt);
    }
  }
  return { ...state, sprint, accuracySum: state.accuracySum + sample.accuracyM,
    previousSpeedMps: speed, maxAccelMps2: maxAccel };
}

/** Only aggregate diagnostic values cross the submission boundary. No coordinates. */
export function duelGpsMetrics(state: DuelGpsMeasurement, steps: number, motion?: DuelMotionEvidence): DuelMetrics {
  const sprint = state.sprint;
  // Steps are counted through the interpolated finish, not the later
  // confirmation fix. Use the displacement at that same crossing for the
  // estimated step length; retain the observed fix distance for diagnostics.
  const stepDistanceM = sprint.finishTimestampMs !== null ? sprint.targetMeters : sprint.distanceM;
  return {
    stepsCount: steps,
    stepLengthAvgM: steps > 0 ? stepDistanceM / steps : undefined,
    maxSpeedMps: sprint.maxSpeedMps,
    maxAccelMps2: state.maxAccelMps2,
    distanceM: sprint.distanceM,
    metricsJson: {
      avgAccuracyM: sprint.acceptedSamples ? state.accuracySum / sprint.acceptedSamples : null,
      samplesUsed: sprint.acceptedSamples,
      rejectedSamples: sprint.rejectedSamples,
      staleFixes: state.staleFixes,
      usedPrestartFix: state.usedPrestartFix,
      measurement: 'gps-displacement-v1',
      verification: 'unverified',
      ...(motion ? { motionEvidence: motion.motionEvidence, motionCoverage: motion.motionCoverage,
        motionSamples: motion.motionSamples, motionGapCount: motion.motionGapCount,
        ...(motion.sprintCadenceSpm !== null ? { sprintCadenceSpm: motion.sprintCadenceSpm } : {}) } : {}),
    },
  };
}
