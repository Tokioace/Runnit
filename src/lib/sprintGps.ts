import { isSprintDistance } from './sprintDistance.ts';
import { hasValidGpsCoordinates } from './gpsCoordinates.ts';
/**
 * Experimental GPS sprint evaluator. Pure and deterministic: no permissions,
 * network calls or writes. It does NOT certify timing accuracy or prevent cheating.
 * Distance is straight-line displacement from the first accepted sample, NOT a
 * GPS path-length measurement. Suitable for reproducible synthetic testing only.
 */
export type GpsSample = Readonly<{
  latitude: number;
  longitude: number;
  accuracyM: number;
  timestampMs: number;
}>;

type GpsDecision =
  | 'accepted'
  | 'poor-accuracy'
  | 'invalid-sample'
  | 'before-start'
  | 'out-of-order'
  | 'too-frequent'
  | 'implausible-speed'
  | 'already-finished';

type GpsNeighborSpeed = Readonly<{ durationMs: number; speedMps: number }>;

export type GpsSprintState = Readonly<{
  targetMeters: number;
  startedAtMs: number;
  origin: GpsSample | null;
  lastAccepted: GpsSample | null;
  distanceM: number;
  maxSpeedMps: number;
  /** Local metadata for the exact interval contributing the peak, not an error bound. */
  peakSpeedInterval?: Readonly<{ durationMs: number; startOffsetMs: number; endOffsetMs: number; startAccuracyM: number; endAccuracyM: number }>;
  /** Adjacent eligible intervals around the selected peak; missing is not zero. */
  peakSpeedNeighbors?: Readonly<{ before: GpsNeighborSpeed | null; after: GpsNeighborSpeed | null }>;
  /** Last eligible GPS interval speed, reset on observation interruptions. */
  previousSpeedMps: number | null;
  previousSpeedStartOffsetMs?: number;
  /** Local metadata for the two contiguous intervals underlying the peak absolute speed change. */
  peakAccelerationInterval?: Readonly<{ startOffsetMs: number; middleOffsetMs: number; endOffsetMs: number;
    previousSpeedMps: number; currentSpeedMps: number }>;
  /** Experimental absolute speed-change rate, not verified runner acceleration. */
  maxAccelMps2: number;
  /** Whether two contiguous eligible speed intervals have been compared. */
  hasAccelerationObservation?: boolean;
  acceptedSamples: number;
  rejectedSamples: number;
  beyondTargetCount: number;
  crossingTimestampMs: number | null;
  crossingIntervalMs: number | null;
  finishTimestampMs: number | null;
  lastDecision: GpsDecision | null;
  /** Live-only aggregates of intervals >3 s between accepted fixes. */
  observationGapCount?: number;
  longestObservationGapMs?: number;
}>;

export const MAX_ACCURACY_M = 15;
export const MAX_LIVE_FIX_AGE_MS = 3000;
export const MAX_SPEED_MPS = 12;
export const MIN_SAMPLE_INTERVAL_MS = 200;
export const MAX_GPS_OBSERVATION_INTERVAL_MS = 3000;

export function haversineMeters(a: GpsSample, b: GpsSample): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const lat1 = a.latitude * rad;
  const lat2 = b.latitude * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function createGpsSprint(targetMeters: number, startedAtMs: number): GpsSprintState {
  if (!isSprintDistance(targetMeters) || !Number.isFinite(startedAtMs)) {
    throw new Error('Unsupported sprint distance or start time');
  }
  return {
    targetMeters, startedAtMs, origin: null, lastAccepted: null, distanceM: 0,
    maxSpeedMps: 0, previousSpeedMps: null, maxAccelMps2: 0, acceptedSamples: 0, rejectedSamples: 0, beyondTargetCount: 0,
    crossingTimestampMs: null, crossingIntervalMs: null, finishTimestampMs: null, lastDecision: null,
  };
}

function reject(state: GpsSprintState, reason: GpsDecision): GpsSprintState {
  return { ...state, rejectedSamples: state.rejectedSamples + 1, lastDecision: reason };
}

export function advanceGpsSprint(state: GpsSprintState, sample: GpsSample): GpsSprintState {
  if (state.finishTimestampMs !== null) return { ...state, lastDecision: 'already-finished' };
  if (
    !hasValidGpsCoordinates(sample) ||
    !Number.isFinite(sample.accuracyM) || sample.accuracyM < 0 ||
    !Number.isFinite(sample.timestampMs)
  ) return reject(state, 'invalid-sample');
  if (sample.timestampMs < state.startedAtMs) return reject(state, 'before-start');
  if (sample.accuracyM > MAX_ACCURACY_M) return reject(state, 'poor-accuracy');

  const prev = state.lastAccepted;
  if (!prev) {
    return { ...state, origin: sample, lastAccepted: sample, acceptedSamples: 1, lastDecision: 'accepted' };
  }
  const elapsedMs = sample.timestampMs - prev.timestampMs;
  if (elapsedMs <= 0) return reject(state, 'out-of-order');
  if (elapsedMs < MIN_SAMPLE_INTERVAL_MS) return reject(state, 'too-frequent');

  const elapsedSeconds = elapsedMs / 1000;
  const speedMps = haversineMeters(prev, sample) / elapsedSeconds;
  if (speedMps > MAX_SPEED_MPS) {
    // Never replace lastAccepted with a rejected GPS jump.
    return reject(state, 'implausible-speed');
  }
  const distanceM = haversineMeters(state.origin!, sample);
  const isBeyond = distanceM >= state.targetMeters;
  const beyondTargetCount = isBeyond ? state.beyondTargetCount + 1 : 0;
  let crossingTimestampMs = isBeyond ? state.crossingTimestampMs : null;
  let crossingIntervalMs = isBeyond ? state.crossingIntervalMs : null;
  if (isBeyond && crossingTimestampMs === null) {
    const oldDistance = state.distanceM;
    const fraction = distanceM > oldDistance
      ? Math.max(0, Math.min(1, (state.targetMeters - oldDistance) / (distanceM - oldDistance)))
      : 1;
    crossingTimestampMs = prev.timestampMs + Math.round(elapsedMs * fraction);
    // Diagnostic bracket, not a calibrated error bound for the finish time.
    crossingIntervalMs = elapsedMs;
  }
  // Segment speeds are interval averages, located at their midpoints.
  // For adjacent intervals the midpoint separation is half their total duration.
  // Dividing by only the newest interval biases acceleration when cadence varies.
  const previousIntervalStart = state.previousSpeedStartOffsetMs;
  const midpointSeconds = previousIntervalStart !== undefined &&
    previousIntervalStart < prev.timestampMs - state.startedAtMs
    ? (sample.timestampMs - state.startedAtMs - previousIntervalStart) / 2000 : NaN;
  const acceleration = beyondTargetCount >= 2 || state.previousSpeedMps === null ||
    !Number.isFinite(midpointSeconds) || midpointSeconds <= 0
    ? null : Math.abs(speedMps - state.previousSpeedMps) / midpointSeconds;
  const newPeak = beyondTargetCount < 2 && speedMps > state.maxSpeedMps;
  return {
    ...state, lastAccepted: sample, distanceM,
    // The second beyond-target fix confirms a crossing that already happened.
    // Its interval is entirely after that crossing, not sprint performance.
    maxSpeedMps: beyondTargetCount >= 2 ? state.maxSpeedMps : Math.max(state.maxSpeedMps, speedMps),
    ...(newPeak ? {
      peakSpeedInterval: { durationMs: elapsedMs,
        startOffsetMs: prev.timestampMs - state.startedAtMs, endOffsetMs: sample.timestampMs - state.startedAtMs,
        startAccuracyM: prev.accuracyM, endAccuracyM: sample.accuracyM },
      peakSpeedNeighbors: {
        before: state.previousSpeedMps !== null && previousIntervalStart !== undefined &&
          Number.isFinite(previousIntervalStart) && previousIntervalStart < prev.timestampMs - state.startedAtMs
          ? { durationMs: prev.timestampMs - state.startedAtMs - previousIntervalStart, speedMps: state.previousSpeedMps }
          : null,
        after: null,
      },
    } : beyondTargetCount < 2 && state.peakSpeedInterval?.endOffsetMs === prev.timestampMs - state.startedAtMs &&
      state.peakSpeedNeighbors && state.peakSpeedNeighbors.after === null && state.previousSpeedMps !== null ? {
      peakSpeedNeighbors: { ...state.peakSpeedNeighbors, after: { durationMs: elapsedMs, speedMps } },
    } : {}),
    previousSpeedMps: beyondTargetCount >= 2 ? state.previousSpeedMps : speedMps,
    previousSpeedStartOffsetMs: beyondTargetCount >= 2 ? state.previousSpeedStartOffsetMs : prev.timestampMs - state.startedAtMs,
    maxAccelMps2: acceleration === null ? state.maxAccelMps2 : Math.max(state.maxAccelMps2, acceleration),
    ...(acceleration !== null ? { hasAccelerationObservation: true } : {}),
    ...(acceleration !== null && state.previousSpeedMps !== null &&
      state.previousSpeedStartOffsetMs !== undefined &&
      (!state.hasAccelerationObservation || acceleration > state.maxAccelMps2) ? {
      peakAccelerationInterval: { startOffsetMs: state.previousSpeedStartOffsetMs,
        middleOffsetMs: prev.timestampMs - state.startedAtMs, endOffsetMs: sample.timestampMs - state.startedAtMs,
        previousSpeedMps: state.previousSpeedMps, currentSpeedMps: speedMps },
    } : {}),
    acceptedSamples: state.acceptedSamples + 1, beyondTargetCount, crossingTimestampMs, crossingIntervalMs,
    finishTimestampMs: beyondTargetCount >= 2 ? crossingTimestampMs : null,
    lastDecision: 'accepted',
  };
}

/** Geometric context for the selected GPS peak, not a calibrated speed error
 * bound. Reported horizontal accuracy radii can overlap even when both fixes
 * passed the position acceptance gate. Never infer stationary motion from overlap. */
export function peakSpeedPositionContext(state: GpsSprintState) {
  const peak = state.peakSpeedInterval;
  if (!peak || !Number.isFinite(peak.durationMs) || peak.durationMs <= 0 ||
    !Number.isFinite(state.maxSpeedMps) || state.maxSpeedMps <= 0 ||
    !Number.isFinite(peak.startAccuracyM) || peak.startAccuracyM < 0 ||
    !Number.isFinite(peak.endAccuracyM) || peak.endAccuracyM < 0) return null;
  const seconds = peak.durationMs / 1000;
  const segmentDistanceM = state.maxSpeedMps * seconds;
  const combinedReportedAccuracyM = peak.startAccuracyM + peak.endAccuracyM;
  const reportedAccuracyRateMps = combinedReportedAccuracyM / seconds;
  if (![segmentDistanceM, combinedReportedAccuracyM, reportedAccuracyRateMps].every(Number.isFinite)) return null;
  return { segmentDistanceM, combinedReportedAccuracyM, reportedAccuracyRateMps,
    nominalAccuracyRegionsOverlap: segmentDistanceM <= combinedReportedAccuracyM,
    neighboringIntervals: state.peakSpeedNeighbors ?? { before: null, after: null } };
}

/** Observed GPS acceleration, not verified runner acceleration. Missing evidence is not zero. */
export function observedGpsAcceleration(state: GpsSprintState): number | null {
  return state.hasAccelerationObservation && Number.isFinite(state.maxAccelMps2)
    ? state.maxAccelMps2 : null;
}

/** Existing shared Ghost/duel database range, not a sensor-quality limit.
 * Validate the unrounded observation; preserve measured zero and precision.
 * A missing or out-of-range value must not be coerced into that range. */
export function gpsAccelerationForStorage(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 60
    ? value : null;
}

/** All live GPS consumers share this epoch-clock freshness check. */
export function isFreshLiveGpsFix(sample: GpsSample, receivedAtMs: number): boolean {
  return Number.isFinite(receivedAtMs) && Number.isFinite(sample.timestampMs) &&
    sample.timestampMs <= receivedAtMs && receivedAtMs - sample.timestampMs <= MAX_LIVE_FIX_AGE_MS;
}

/** A gap is measured between accepted observations, not callback arrivals. */
export function hasGpsObservationGap(previous: GpsSample | null, sample: GpsSample): boolean {
  return previous !== null && sample.timestampMs - previous.timestampMs > MAX_GPS_OBSERVATION_INTERVAL_MS;
}

/** Retain accepted displacement and counts, but do not infer performance or
 * confirm a crossing across an observation discontinuity. */
export function separateGpsCrossingAfterGap(prior: GpsSprintState, next: GpsSprintState): GpsSprintState {
  if (prior.finishTimestampMs !== null || next.lastDecision !== 'accepted' || next.lastAccepted === null) return next;
  const beyond = next.distanceM >= next.targetMeters;
  const gap = prior.lastAccepted !== null && hasGpsObservationGap(prior.lastAccepted, next.lastAccepted)
    ? next.lastAccepted.timestampMs - prior.lastAccepted.timestampMs : null;
  return { ...next,
    ...(gap === null ? {} : {
      observationGapCount: (prior.observationGapCount ?? 0) + 1,
      longestObservationGapMs: Math.max(prior.longestObservationGapMs ?? 0, gap),
    }),
    maxSpeedMps: prior.maxSpeedMps, peakSpeedInterval: prior.peakSpeedInterval, previousSpeedMps: null, maxAccelMps2: prior.maxAccelMps2,
    peakSpeedNeighbors: prior.peakSpeedNeighbors,
    previousSpeedStartOffsetMs: undefined, peakAccelerationInterval: prior.peakAccelerationInterval,
    hasAccelerationObservation: prior.hasAccelerationObservation,
    beyondTargetCount: beyond ? 1 : 0,
    crossingTimestampMs: beyond ? next.lastAccepted.timestampMs : null,
    crossingIntervalMs: null, finishTimestampMs: null };
}

/** Local measurement diagnostics, not evidence of verified race timing.
 * Counts include the finish confirmation interval and exclude rejected fixes. */
export function gpsGapDiagnostics(state: GpsSprintState) {
  return {
    gpsObservationGapCount: state.observationGapCount ?? 0,
    gpsLongestObservationGapMs: state.longestObservationGapMs ?? null,
    finishTimingMethod: state.finishTimestampMs === null ? null :
      state.crossingIntervalMs === null ? 'observed-after-gap' : 'interpolated',
  };
}

/** Live browser fixes must be current on the same epoch clock. Simulations
 * deliberately keep using advanceGpsSprint without a wall-clock dependency. */
export function advanceLiveGpsSprint(state: GpsSprintState, sample: GpsSample, receivedAtMs: number): GpsSprintState {
  if (state.finishTimestampMs !== null) return { ...state, lastDecision: 'already-finished' };
  if (!isFreshLiveGpsFix(sample, receivedAtMs)) {
    return reject(state, 'invalid-sample');
  }
  const next = advanceGpsSprint(state, sample);
  return hasGpsObservationGap(state.lastAccepted, sample)
    ? separateGpsCrossingAfterGap(state, next) : next;
}

export function runGpsSimulation(targetMeters: number, startedAtMs: number, samples: GpsSample[]): GpsSprintState {
  return samples.reduce(advanceGpsSprint, createGpsSprint(targetMeters, startedAtMs));
}

/** Fake coordinates along the equator. Never send these to a ranking service. */
export function syntheticPoint(distanceMeters: number, timestampMs: number, accuracyM = 3): GpsSample {
  return { latitude: 0, longitude: distanceMeters / (6371000 * Math.PI / 180), accuracyM, timestampMs };
}
