import { MAX_RACE_MOTION_SAMPLES, motionCaptureTruncatedAt, summarizeMotionWindow } from './motionGap.ts';
import { withRequestDeadline } from './requestDeadline.ts';
import { isValidAccelerationMagnitude } from './motionMagnitude.ts';
import { analyzeSprintCadence, type SprintMotionSample } from './sprintCadence.ts';
import { summarizeCapturedRhythm, type LocalRhythmDiagnostic, type RhythmDiagnosticReader } from './rhythmRaceDiagnostic.ts';

export type DuelMotionEvidence = Readonly<{
  motionEvidence: 'consistent' | 'uncertain' | 'incomplete';
  motionCoverage: number;
  motionSamples: number;
  motionGapCount: number;
  sprintCadenceSpm: number | null;
}>;

/** Match the staged server's completeness rule for allowlisted aggregates.
 * Missing legacy fields alone do not establish an incomplete capture. */
export function hasIncompleteDuelMotionEvidence(evidence: unknown): boolean {
  if (!evidence || typeof evidence !== 'object') return false;
  const { motionEvidence, motionSamples, motionCoverage, motionGapCount } = evidence as Partial<DuelMotionEvidence>;
  return motionEvidence === 'incomplete' ||
    (typeof motionSamples === 'number' && Number.isInteger(motionSamples) && motionSamples >= 0 && motionSamples < 10) ||
    (typeof motionCoverage === 'number' && motionCoverage >= 0 && motionCoverage < 0.7) ||
    (typeof motionGapCount === 'number' && Number.isInteger(motionGapCount) && motionGapCount > 0 && motionGapCount <= 30000);
}

/** A partial count remains diagnostic, but cannot establish full-race
 * step length. Explicitly absent samples are not a measured zero.
 * Preserve legacy callers without persisted motion evidence. Only a read
 * of historical profile data may retain a standalone stored stride. */
export function duelObservedStepMetrics(
  stepsCount: number | undefined, stepLengthAvgM: number | undefined, evidence: unknown,
  allowLegacyStoredStride = false,
): { stepsCount?: number; stepLengthAvgM?: number } {
  const motion = evidence && typeof evidence === 'object' ? evidence as Partial<DuelMotionEvidence> : null;
  const absent = motion?.motionSamples === 0;
  // The RPC has an integer step-count argument. Never let a malformed
  // optional count (including recovered local data) reject a valid finish.
  // Match the existing staged SQL bounds; do not round or invent counts.
  const count = !absent && typeof stepsCount === 'number' &&
    Number.isInteger(stepsCount) && stepsCount >= 0 && stepsCount <= 10000
    ? stepsCount : undefined;
  const stride = typeof stepLengthAvgM === 'number' && Number.isFinite(stepLengthAvgM) &&
    stepLengthAvgM >= 0 && stepLengthAvgM <= 10 ? stepLengthAvgM : undefined;
  const legacyStride = allowLegacyStoredStride && stepsCount === undefined && !absent;
  return {
    stepsCount: count,
    stepLengthAvgM: (count === undefined && !legacyStride) || count === 0 || hasIncompleteDuelMotionEvidence(evidence)
      ? undefined : stride,
  };
}


/** Invoke directly in the user gesture, before any network await or timer.
 * Permission is optional for GPS racing; preserve the outcome for diagnostics.
 * 'granted' without a prompt does not establish that samples will arrive. */
export async function requestRaceMotionPermission(): Promise<'granted' | 'denied' | 'unavailable'> {
  try {
    if (typeof DeviceMotionEvent === 'undefined') return 'unavailable';
    const motion = DeviceMotionEvent as typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof motion.requestPermission !== 'function') return 'granted';
    // Keep the prompt in the tap handler. A lost OS dialog must not block
    // the GPS preflight indefinitely or later grant this attempt access.
    const permission = motion.requestPermission().catch(() => 'denied' as const);
    return await withRequestDeadline(() => permission).catch(() => 'unavailable' as const);
  } catch { return 'denied'; }
}

/** Server readiness must not wait for or depend on the optional IMU prompt. */
export async function requestDuelMotionPermission(): Promise<void> {
  await requestRaceMotionPermission();
}

/** One locally acquired, validated acceleration vector; no geographic orientation implied. */
export type RaceMotionSample = SprintMotionSample & Readonly<{
  ax: number;
  ay: number;
  az: number;
}>;

/** Convert modern DOM monotonic event timestamps to the GPS epoch clock.
 * Reject ambiguous, future or stale timestamps instead of inventing a sample time.
 */
export function motionEventSample(
  event: Pick<DeviceMotionEvent, 'timeStamp' | 'acceleration'>,
  timeOrigin: number, nowMs: number,
): RaceMotionSample | null {
  const a = event.acceleration;
  const t = event.timeStamp;
  if (!a || !Number.isFinite(timeOrigin) || !Number.isFinite(nowMs) ||
      !Number.isFinite(t) || t < 0 || t > nowMs || nowMs - t > 1000) return null;
  // Retain direction from the very same acquisition as the existing magnitude.
  // Local input for the staged rhythm detector, not a second capture or upload.
  const { x: ax, y: ay, z: az } = a;
  if (ax === null || ay === null || az === null ||
      ![ax, ay, az].every(Number.isFinite)) return null;
  const magnitude = Math.hypot(ax, ay, az);
  const timestampMs = timeOrigin + t;
  if (!Number.isFinite(timestampMs) || !isValidAccelerationMagnitude(magnitude)) return null;
  return { timestampMs, accelerationMagnitudeMps2: magnitude, ax, ay, az };
}

/** Bounded, local-only samples. No coordinates, audio, or raw sensor upload. */
export class DuelMotionCapture {
  private samples: SprintMotionSample[] = [];
  private firstOmittedMs: number | null = null;
  private resumeAfterMs: number | null = null;
  private firstResumeMs: number | null = null;
  // Index of the first observation after each interruption, including
  // a trailing interruption that has not yet received another observation.
  private discontinuities = new Map<number, number>();
  private readonly startedAtMs: number;

  constructor(startedAtMs: number) {
    this.startedAtMs = startedAtMs;
  }

  get hasSamples(): boolean { return this.samples.length > 0; }

  /** Keep previous samples but mark the explicit interruption as a gap. */
  resumeAfter(timestampMs: number): void {
    if (!Number.isFinite(timestampMs)) return;
    this.resumeAfterMs = Math.max(this.resumeAfterMs ?? -Infinity, timestampMs);
    this.firstResumeMs = Math.min(this.firstResumeMs ?? Infinity, timestampMs);
    const index = this.samples.length;
    this.discontinuities.set(index, Math.min(this.discontinuities.get(index) ?? Infinity, timestampMs));
  }

  push(sample: SprintMotionSample): boolean {
    if (!Number.isFinite(sample.timestampMs) || sample.timestampMs < this.startedAtMs ||
        !isValidAccelerationMagnitude(sample.accelerationMagnitudeMps2)) return false;
    if (this.resumeAfterMs !== null && sample.timestampMs <= this.resumeAfterMs) return false;
    const previous = this.samples[this.samples.length - 1];
    if (previous && sample.timestampMs <= previous.timestampMs) return false;
    if (this.samples.length >= MAX_RACE_MOTION_SAMPLES) {
      this.firstOmittedMs = Math.min(this.firstOmittedMs ?? Infinity, sample.timestampMs);
      return false;
    }
    this.samples.push({ ...sample });
    return true;
  }

  /** Terminal prefix retained only by the local result owner. No analysis
   * during finish; release sample references after first manual export. */
  rhythmDiagnosticReader(finishedAtMs: number, reportedGaps: number): RhythmDiagnosticReader {
    const start=this.startedAtMs;
    const interrupted=this.firstResumeMs!==null&&this.firstResumeMs<=finishedAtMs;
    const truncated=motionCaptureTruncatedAt(this.firstOmittedMs,finishedAtMs);
    let prefix=this.samples.filter(s=>s.timestampMs<=finishedAtMs);
    let cached:LocalRhythmDiagnostic|undefined;
    return ()=>{
      if(cached===undefined){
        cached=summarizeCapturedRhythm(prefix,start,finishedAtMs,interrupted,truncated,reportedGaps);
        prefix=[];
      }
      return cached;
    };
  }

  summarize(finishedAtMs: number, distanceM: number): DuelMotionEvidence {
    const duration = finishedAtMs - this.startedAtMs;
    const samples = this.samples.filter(s => s.timestampMs <= finishedAtMs);
    // A finish can precede the next retained observation even when
    // recovery has already occurred by the time GPS confirms the finish.
    const edgeInterrupted = (index: number) =>
      (this.discontinuities.get(index) ?? Infinity) <= finishedAtMs;
    const truncated = motionCaptureTruncatedAt(this.firstOmittedMs, finishedAtMs);
    const { coverage, gaps } = summarizeMotionWindow(samples, s => s.timestampMs,
      this.startedAtMs, finishedAtMs, this.discontinuities, {
        leading: edgeInterrupted(0), trailing: truncated || edgeInterrupted(samples.length),
      });
    const interrupted = this.firstResumeMs !== null && this.firstResumeMs <= finishedAtMs;
    const enough = !truncated && !interrupted && samples.length >= 10 && coverage >= 0.7 && gaps === 0;
    const analysis = enough ? analyzeSprintCadence(samples, true) : null;
    const speed = duration > 0 ? distanceM / (duration / 1000) : 0;
    const consistent = analysis?.status === 'sprint-like-rhythm' &&
      Number.isFinite(speed) && speed >= 3 && speed <= 15;
    return {
      motionEvidence: !enough ? 'incomplete' : consistent ? 'consistent' : 'uncertain',
      motionCoverage: coverage,
      motionSamples: samples.length,
      motionGapCount: gaps,
      sprintCadenceSpm: analysis?.status === 'sprint-like-rhythm' ? analysis.cadenceSpm : null,
    };
  }
}
