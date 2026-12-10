import type { RaceMotionSample } from './duelMotionEvidence.ts';
import { MAX_MOTION_GAP_MS, MAX_RACE_MOTION_SAMPLES } from './motionGap.ts';
import { analyzeRhythmPeaks, type RhythmWaveRejection } from './rhythmPeaks.ts';
import { RHYTHM_WINDOW_MS, RHYTHM_MAX_SAMPLES, isValidRhythmSample, type RhythmActivityDecision, type RhythmActivityMode, type RhythmRecurrenceEvidence } from './rhythmWindow.ts';

/** Original V8 stream schedule, not a calibrated latency guarantee. */
export const RHYTHM_CONFIRMATION_DELAY_MS = 2500;
export const RHYTHM_UPDATE_MS = 500;
export const RHYTHM_STREAM_VERSION = 'v8-rhythm-diagnostic-v1';

// Experimental temporal corroboration bounds, not gait calibration.
const TRANSITION_HISTORY_MS=1500;
const TRANSITION_MATCH_MS=100;
export type RhythmTransitionEvidence = Readonly<{
  firstObservedAtOffsetMs: number;
  lastObservedAtOffsetMs: number;
  rejectedPeakOffsetMs: number;
}>;
export type RhythmCandidate = Readonly<{
  offsetMs: number;
  frequencyHz: number;
  baseFrequencyHz: number;
  harmonicSelected: boolean;
  channel: number;
  availableAtOffsetMs: number;
  recurrence?: RhythmRecurrenceEvidence;
  transitionEvidence?: RhythmTransitionEvidence;
}>;
export type RhythmCommittedRejection = RhythmWaveRejection & Readonly<{
  availableAtOffsetMs: number;
}>;
export type RhythmRejectionObserver = (rejection: RhythmCommittedRejection) => void;
/** Audit the actual rolling evaluation, including rejected groups outside
 * the newly committed interval. These are not committed footfall events. */
export type RhythmActivityEvaluation = RhythmActivityDecision & Readonly<{
  availableAtOffsetMs: number;
  previousWatermarkOffsetMs: number | null;
  commitThroughOffsetMs: number;
}>;
export type RhythmEvaluationObserver = (decision: RhythmActivityEvaluation) => void;
/** Evaluation-local disposition of an already accepted spectral peak.
 * Outside the commit interval does not mean a missed footfall: a peak
 * may have been counted before, or may be seen again in a later window. */
export type RhythmCandidateDisposition = Readonly<{
  reason: 'at-or-before-watermark' | 'after-commit-limit' | 'deduplicated';
  candidate: RhythmCandidate;
  previousWatermarkOffsetMs: number | null;
  commitThroughOffsetMs: number;
  previousCandidateOffsetMs?: number;
}>;
export type RhythmDispositionObserver = (decision: RhythmCandidateDisposition) => void;
export type RhythmMotionWindow = Readonly<{
  startOffsetMs: number;
  endOffsetMs: number;
  frequencyHz: number;
}>;
export type RhythmStreamReport = Readonly<{
  version: typeof RHYTHM_STREAM_VERSION;
  activityMode?: Exclude<RhythmActivityMode,'v8'>;
  candidateEvents: readonly RhythmCandidate[];
  motionWindows: readonly RhythmMotionWindow[];
  observationOffsetMs: number | null;
  watermarkOffsetMs: number | null;
  finishedAtOffsetMs: number | null;
  gapCount: number;
  sampleCount: number;
  evaluations: number;
  maxBufferSamples: number;
}>;

/**
 * Bounded, chronological V8 research stream. It consumes only already
 * accepted samples, with no listener, timer, network or result mutation.
 * All reported times are relative to the explicit GO epoch. A watermark
 * commits a disjoint prefix; later evaluations cannot rewrite it.
 * Availability is acquisition-time evidence, not actual UI latency.
 * Terminal or interruption flush uses only the observed prefix, not
 * invented post-finish context. Candidate events are not verified steps.
 */
export class RhythmStream {
  private readonly startedAtMs: number;
  private buffer: RaceMotionSample[] = [];
  private events: RhythmCandidate[] = [];
  private windows: RhythmMotionWindow[] = [];
  private lastInput = -Infinity;
  private lastSample: number | null = null;
  private watermark = -Infinity;
  private nextUpdate: number | null = null;
  private finishedAt: number | null = null;
  private gaps = 0;
  private samples = 0;
  private evaluations = 0;
  private maxBuffer = 0;

  private readonly onRejected: RhythmRejectionObserver | undefined;

  private readonly onActivity: RhythmEvaluationObserver | undefined;

  private readonly mode: RhythmActivityMode;
  private readonly onDisposition: RhythmDispositionObserver | undefined;
  // Only provisional adaptive peaks; never survive a capture boundary.
  private transitionHistory: RhythmCandidate[] = [];

  constructor(startedAtMs: number, onRejected?: RhythmRejectionObserver, onActivity?: RhythmEvaluationObserver,
    mode: RhythmActivityMode='v8', onDisposition?: RhythmDispositionObserver) {
    if(!Number.isFinite(startedAtMs)||startedAtMs<0)throw new RangeError('Invalid rhythm GO epoch');
    this.startedAtMs=startedAtMs;
    this.onRejected=onRejected;
    this.onActivity=onActivity;
    this.mode=mode;
    this.onDisposition=onDisposition;
  }

  get confirmedCandidateCount(): number { return this.events.length; }

  /** Detached local snapshot; no raw acceleration samples are exposed. */
  snapshot(): RhythmStreamReport {
    return {
      version:RHYTHM_STREAM_VERSION,
      ...(this.mode!=='v8'?{activityMode:this.mode}:{}),
      candidateEvents:this.events.map(e=>({...e,...(e.recurrence?{recurrence:{...e.recurrence}}:{}),
        ...(e.transitionEvidence?{transitionEvidence:{...e.transitionEvidence}}:{})})),
      motionWindows:this.windows.map(w=>({...w})),
      observationOffsetMs:this.lastSample,
      watermarkOffsetMs:Number.isFinite(this.watermark)?this.watermark:null,
      finishedAtOffsetMs:this.finishedAt,
      gapCount:this.gaps,
      sampleCount:this.samples,
      evaluations:this.evaluations,
      maxBufferSamples:this.maxBuffer,
    };
  }

  /** A rejected edge peak may corroborate (not create) a previously observed
   * candidate. Require two distinct earlier evaluations of a recovered bout,
   * keep the actual prior peak time and frequency, and never cross a committed
   * prefix. No override of distance/spectral rejection or ordinary V8 bouts. */
  private confirmTransitions(candidates: RhythmCandidate[], rejected: RhythmWaveRejection[],
    future: RhythmCandidate[], limit: number, available: number): void {
    const history=this.transitionHistory.filter(p=>
      p.offsetMs>this.watermark&&available-p.availableAtOffsetMs<=TRANSITION_HISTORY_MS);
    for(const r of rejected){
      const prior=history.filter(p=>p.offsetMs<=limit&&
        Math.abs(p.offsetMs-r.offsetMs)<=TRANSITION_MATCH_MS);
      const latest=prior[prior.length-1];
      if(!latest)continue;
      const first=prior.find(p=>p.availableAtOffsetMs<latest.availableAtOffsetMs);
      if(!first||Math.abs(first.offsetMs-latest.offsetMs)>TRANSITION_MATCH_MS)continue;
      // Preserve current accepted candidates. Reuse the stream's separation
      // rule rather than overriding peak distance or adding an offset.
      if(candidates.some(c=>Math.abs(c.offsetMs-latest.offsetMs)<
        550/Math.max(c.frequencyHz,latest.frequencyHz)))continue;
      candidates.push({...latest,availableAtOffsetMs:available,transitionEvidence:{
        firstObservedAtOffsetMs:first.availableAtOffsetMs,
        lastObservedAtOffsetMs:latest.availableAtOffsetMs,rejectedPeakOffsetMs:r.offsetMs}});
    }
    // At most the last 1.5 s of evaluation-local peaks (500 ms schedule,
    // bounded six-second input). Retire already committed observations.
    this.transitionHistory=[...history.filter(p=>p.offsetMs>limit),...future];
  }

  private evaluate(limit: number): void {
    if(this.lastSample===null||this.buffer.length<2||limit<=this.watermark)return;
    const observer=this.onRejected;
    const activity=this.onActivity;
    const disposition=this.onDisposition;
    const previousWatermarkOffsetMs=Number.isFinite(this.watermark)?this.watermark:null;
    const availableAtOffsetMs=this.lastSample;
    const transition=this.mode==='adaptive-transition-v1';
    const rejected: RhythmWaveRejection[]=[];
    const future: RhythmCandidate[]=[];
    const bouts=analyzeRhythmPeaks(this.buffer,observer||transition?r=>{
      const offsetMs=Math.round(r.offsetMs);
      // Audit only the same newly committed prefix as the normal candidates.
      // Later overlapping windows cannot report the same committed interval.
      if(this.watermark<offsetMs&&offsetMs<=limit){
        observer?.({...r,offsetMs,availableAtOffsetMs});
        if(transition&&r.recurrence&&r.reason==='prominence'&&
          Math.min(r.offsetMs-r.boutStartMs,r.boutEndMs-r.offsetMs)<=1000/r.frequencyHz)
          rejected.push({...r,offsetMs});
      }
    }:undefined,activity?decision=>activity({...decision,availableAtOffsetMs,
      previousWatermarkOffsetMs:Number.isFinite(this.watermark)?this.watermark:null,
      commitThroughOffsetMs:limit}):undefined,this.mode);
    this.evaluations++;
    const candidates: RhythmCandidate[]=[];
    for(const bout of bouts){
      // The Python stream rounds its replay output to milliseconds and
      // frequency to three decimals before watermark/deduplication.
      const hz=Math.round(bout.frequencyHz*1000)/1000;
      const lo=Math.max(Math.round(bout.startMs),this.watermark);
      const hi=Math.min(Math.round(bout.endMs),limit);
      if(hi>lo)this.windows.push({startOffsetMs:lo,endOffsetMs:hi,frequencyHz:hz});
      for(const peak of bout.candidateTimesMs){
        const ms=Math.round(peak);
        const eligible=this.watermark<ms&&ms<=limit;
        const pending=transition&&!!bout.recurrence&&ms>limit;
        if(!eligible&&!disposition&&!pending)continue;
        const candidate: RhythmCandidate={
          offsetMs:ms,frequencyHz:hz,
          baseFrequencyHz:Math.round(bout.baseHz*1000)/1000,
          harmonicSelected:bout.harmonicSelected,channel:bout.channel,
          availableAtOffsetMs:this.lastSample,
          ...(bout.recurrence?{recurrence:bout.recurrence}:{}),
        };
        if(eligible)candidates.push(candidate);
        else {
          if(pending)future.push(candidate);
          disposition?.({reason:ms<=this.watermark?'at-or-before-watermark':'after-commit-limit',
            candidate,previousWatermarkOffsetMs,commitThroughOffsetMs:limit});
        }
      }
    }
    if(transition)this.confirmTransitions(candidates,rejected,future,limit,availableAtOffsetMs);
    for(const c of candidates.sort((a,b)=>a.offsetMs-b.offsetMs)){
      const previous=this.events[this.events.length-1];
      if(previous&&c.offsetMs-previous.offsetMs<550/Math.max(c.frequencyHz,previous.frequencyHz)){
        disposition?.({reason:'deduplicated',candidate:c,previousWatermarkOffsetMs,
          commitThroughOffsetMs:limit,previousCandidateOffsetMs:previous.offsetMs});
        continue;
      }
      this.events.push(c);
    }
    this.watermark=limit;
  }

  /** Flush the observed side of a discontinuity before retiring its buffer.
   * Repeated hide/resume boundaries without samples do not add extra gaps. */
  private breakSegment(): void {
    if(this.buffer.length===0)return;
    if(this.lastSample!==null)this.evaluate(this.lastSample);
    this.buffer=[];
    this.transitionHistory=[];
    this.nextUpdate=null;
    this.gaps++;
  }

  /** Explicit interruption boundary from the existing capture lifecycle.
   * Reject stale queued samples even if the outage is shorter than 250 ms. */
  resumeAfter(timestampMs: number): boolean {
    const t=timestampMs-this.startedAtMs;
    if(this.finishedAt!==null||!Number.isFinite(t)||t<0||t<this.lastInput)return false;
    this.breakSegment();
    this.lastInput=t;
    return true;
  }

  /** Invalid/stale/pre-GO input is rejected without moving the acquisition
   * clock. Capacity overflow throws before dropping evidence; callers must
   * treat such a diagnostic as unavailable, never as a complete count. */
  push(sample: RaceMotionSample): boolean {
    if(this.finishedAt!==null||!isValidRhythmSample(sample))return false;
    const t=sample.timestampMs-this.startedAtMs;
    if(!Number.isFinite(t)||t<0||t<=this.lastInput)return false;
    if(this.samples>=MAX_RACE_MOTION_SAMPLES)throw new RangeError('Rhythm race sample capacity exceeded');
    const gap=this.buffer.length>0&&this.lastSample!==null&&t-this.lastSample>MAX_MOTION_GAP_MS;
    let discard=0;
    if(!gap){
      while(discard<this.buffer.length&&this.buffer[discard].timestampMs<t-RHYTHM_WINDOW_MS)discard++;
      if(this.buffer.length-discard>=RHYTHM_MAX_SAMPLES)throw new RangeError('Rhythm window sample capacity exceeded');
    }
    if(gap)this.breakSegment();
    else if(discard>0)this.buffer.splice(0,discard);
    this.buffer.push({
      timestampMs:t,ax:sample.ax,ay:sample.ay,az:sample.az,
      accelerationMagnitudeMps2:sample.accelerationMagnitudeMps2,
    });
    this.lastInput=t;
    this.lastSample=t;
    this.samples++;
    this.maxBuffer=Math.max(this.maxBuffer,this.buffer.length);
    if(this.nextUpdate===null)this.nextUpdate=t+RHYTHM_CONFIRMATION_DELAY_MS;
    if(t>=this.nextUpdate){
      this.evaluate(t-RHYTHM_CONFIRMATION_DELAY_MS);
      this.nextUpdate=t+RHYTHM_UPDATE_MS;
    }
    return true;
  }

  /**
   * Finalize exactly once using the already observed prefix. A GPS crossing
   * may be reported retrospectively: if later samples or lifecycle events
   * were consumed, do not trim committed events (their filter could have
   * seen later evidence). The caller must replay the existing capture prefix
   * in a fresh stream instead. No terminal count is fabricated across gaps.
   */
  finishAt(timestampMs: number): RhythmStreamReport {
    const t=timestampMs-this.startedAtMs;
    if(!Number.isFinite(t)||t<0||t<this.lastInput)throw new RangeError('Rhythm finish precedes consumed input');
    if(this.finishedAt!==null){
      if(t!==this.finishedAt)throw new RangeError('Rhythm finish already finalized');
      return this.snapshot();
    }
    if(this.lastSample!==null)this.evaluate(this.lastSample);
    this.finishedAt=t;
    this.buffer=[];
    this.transitionHistory=[];
    return this.snapshot();
  }
}

/** Reconstruct a retrospective terminal window from the retained chronological
 * capture, never from candidates influenced by later samples. Call only when
 * the caller knows the capture's time origin and has no unrecorded explicit
 * interruption. Validate chronological order even after the finish so a
 * later array entry cannot conceal an earlier observation. */
export function replayRhythmPrefix(samples: readonly RaceMotionSample[],
  startedAtMs: number, finishedAtMs: number, onRejected?: RhythmRejectionObserver,
  onActivity?: RhythmEvaluationObserver, mode: RhythmActivityMode='v8',
  onDisposition?: RhythmDispositionObserver): RhythmStreamReport {
  if(!Number.isFinite(finishedAtMs)||finishedAtMs<startedAtMs||
    samples.length>MAX_RACE_MOTION_SAMPLES)throw new RangeError('Invalid rhythm replay window');
  const stream=new RhythmStream(startedAtMs,onRejected,onActivity,mode,onDisposition);
  let previous=-Infinity;
  for(const sample of samples){
    const t=sample.timestampMs;
    if(!Number.isFinite(t)||t<startedAtMs||t<=previous)throw new RangeError('Invalid rhythm replay order');
    previous=t;
    if(t<=finishedAtMs&&!stream.push(sample))throw new RangeError('Invalid rhythm replay sample');
  }
  return stream.finishAt(finishedAtMs);
}
