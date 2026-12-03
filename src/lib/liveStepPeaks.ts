import { MAX_MOTION_GAP_MS } from './motionGap.ts';
import { isValidAccelerationMagnitude } from './motionMagnitude.ts';
import { MIN_SPRINT_PEAK_INTERVAL_MS } from './sprintCadence.ts';
import type { MotionSample } from './fairPlay';

/** Diagnostic algorithm identity, not a measurement-quality or verification flag. */
export const SPRINT_STEP_COUNTER_VERSION = 'live-peak-sprint-v1';

/** Keep only confirmed peaks belonging to the same inclusive GO/finish window. */
export function raceStepTimestamps(timestampsMs: readonly number[], startedAtMs: number, finishedAtMs: number): number[] {
  return timestampsMs.filter(t => Number.isFinite(t) && t >= startedAtMs && t <= finishedAtMs);
}

/**
 * Experimental, causal peak counter for foreground DeviceMotion samples.
 * Detects acceleration crests backed by a local 250 ms rise and
 * debounces subsequent crests for 450 ms when walking, or the existing
 * sprint cadence interval when explicitly configured for a race. The optional causal 67 ms
 * smoothing reduces brief pocket-motion crests during walking; it is
 * opt-in so that sprint cadence is not accidentally filtered.
 *
 * Counts are provisional: device position, pace and phone handling affect
 * sensitivity; this does not verify a step or provide FairPlay evidence.
 */
export class LiveStepPeakCounter {
  private recent: { t: number; value: number }[] = [];
  private rawWindow: { t: number; value: number }[] = [];
  private lastInputMs: number | null = null;
  private lastStepMs = -Infinity;
  private accepted: number[] = [];

  private readonly smoothingWindowMs: number;

  private readonly minPeakIntervalMs: number;

  constructor(smoothingWindowMs = 0, mode: 'walking' | 'sprint' = 'walking') {
    this.smoothingWindowMs = smoothingWindowMs;
    this.minPeakIntervalMs = mode === 'sprint' ? MIN_SPRINT_PEAK_INTERVAL_MS : 450;
  }

  get count(): number { return this.accepted.length; }
  get timestampsMs(): readonly number[] { return this.accepted; }

  reset(): void {
    this.recent = [];
    this.rawWindow = [];
    this.lastInputMs = null;
    this.lastStepMs = -Infinity;
    this.accepted = [];
  }

  /** Break an interrupted observation without discarding confirmed steps. */
  resumeAfter(timestampMs: number): void {
    if (!Number.isFinite(timestampMs)) return;
    this.recent = [];
    this.rawWindow = [];
    this.lastInputMs = Math.max(this.lastInputMs ?? -Infinity, timestampMs);
  }

  /** Return a new total on each confirmed local crest; otherwise null. */
  push(sample: Pick<MotionSample, 'timestampMs' | 'accelerationMagnitudeMps2'>): number | null {
    const t = sample.timestampMs;
    const value = sample.accelerationMagnitudeMps2;
    if (!Number.isFinite(t) || !isValidAccelerationMagnitude(value)) return null;
    // A duplicate or late callback must not move the input clock backwards
    // or seed a peak from samples that have already been superseded.
    if (this.lastInputMs !== null && t <= this.lastInputMs) return null;
    if (this.lastInputMs !== null && t - this.lastInputMs > MAX_MOTION_GAP_MS) {
      // Never infer steps across suspended sensor events.
      // Previously accepted steps remain visible.
      this.recent = [];
      this.rawWindow = [];
    }
    this.lastInputMs = t;
    let observed = value;
    if (this.smoothingWindowMs > 0 && Number.isFinite(this.smoothingWindowMs)) {
      this.rawWindow.push({ t, value });
      while (this.rawWindow.length > 1 && this.rawWindow[0].t < t - this.smoothingWindowMs)
        this.rawWindow.shift();
      observed = this.rawWindow.reduce((sum, sample) => sum + sample.value, 0) / this.rawWindow.length;
    }
    this.recent.push({ t, value: observed });
    // Keep at most the preceding 250 ms plus the two nearest neighbours.
    while (this.recent.length > 3 && this.recent[0].t < t - 270) this.recent.shift();
    const length = this.recent.length;
    if (length < 3) return null;

    const preceding = this.recent[length - 3];
    const peak = this.recent[length - 2];
    const following = this.recent[length - 1];
    if (peak.value < 3.5 || peak.value <= preceding.value || peak.value < following.value ||
        peak.t - this.lastStepMs < this.minPeakIntervalMs) return null;

    let baseline = Infinity;
    let baselineSamples = 0;
    for (let i = 0; i < length - 2; i++) {
      const previous = this.recent[i];
      if (peak.t - previous.t > 250) continue;
      baseline = Math.min(baseline, previous.value);
      baselineSamples++;
    }
    if (baselineSamples < 2 || peak.value - baseline < 2) return null;

    this.lastStepMs = peak.t;
    this.accepted.push(peak.t);
    return this.accepted.length;
  }
}
