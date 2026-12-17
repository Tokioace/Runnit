import type { RaceMotionSample } from './duelMotionEvidence.ts';
import type { SprintMotionSample } from './sprintCadence.ts';
import { motionCaptureTruncatedAt, motionWindowGapCount, MAX_RACE_MOTION_SAMPLES } from './motionGap.ts';
import { replayRhythmPrefix, RHYTHM_STREAM_VERSION } from './rhythmStream.ts';

type UnavailableReason = 'no-samples' | 'interrupted' | 'truncated' | 'invalid-or-capacity';
export type LocalRhythmDiagnostic = Readonly<{
  version: typeof RHYTHM_STREAM_VERSION;
  diagnosticOnly: true;
  timeOrigin: 'web_go';
  status: 'unavailable' | 'partial' | 'observed-prefix';
  reason: UnavailableReason | null;
  candidateCount: number | null;
  harmonicCandidateCount: number | null;
  sampleCount: number | null;
  gapCount: number | null;
  minFrequencyHz: number | null;
  maxFrequencyHz: number | null;
}>;
export type RhythmDiagnosticReader = () => LocalRhythmDiagnostic;

function unavailable(reason: UnavailableReason): LocalRhythmDiagnostic {
  return {version:RHYTHM_STREAM_VERSION,diagnosticOnly:true,timeOrigin:'web_go',
    status:'unavailable',reason,candidateCount:null,harmonicCandidateCount:null,
    sampleCount:null,gapCount:null,minFrequencyHz:null,maxFrequencyHz:null};
}

/** A stopped Ghost has a known Web GO but no measured stop timestamp.
 * Build 951 reports only intersample gaps. Derive the leading edge from
 * the validated prefix and keep any higher reported total, without adding
 * the same gap twice or inferring silence after the last sample. */
export function stoppedGhostGapCount(firstMs: number, lastMs: number, samples: number,
  internal: number, reported: number): number {
  return Math.max(reported,motionWindowGapCount(0,lastMs,firstMs,lastMs,samples,internal));
}

/** Aggregate-only local research evidence. Missing axes fail closed in the
 * canonical replay. A diagnostic failure must not block the original export. */
export function summarizeCapturedRhythm(samples: readonly SprintMotionSample[], startMs: number,
  finishMs: number, interrupted: boolean, truncated: boolean, reportedGaps: number, stoppedGhost=false): LocalRhythmDiagnostic {
  if(interrupted)return unavailable('interrupted');
  if(truncated)return unavailable('truncated');
  if(samples.length===0)return unavailable('no-samples');
  try {
    if(!Number.isSafeInteger(reportedGaps)||reportedGaps<0||reportedGaps>MAX_RACE_MOTION_SAMPLES)
      return unavailable('invalid-or-capacity');
    const r=replayRhythmPrefix(samples as readonly RaceMotionSample[],startMs,finishMs);
    if(r.sampleCount===0)return unavailable('no-samples');
    let min:number|null=null,max:number|null=null,harmonics=0;
    for(const e of r.candidateEvents){
      min=min===null?e.frequencyHz:Math.min(min,e.frequencyHz);
      max=max===null?e.frequencyHz:Math.max(max,e.frequencyHz);
      harmonics+=Number(e.harmonicSelected);
    }
    const gaps=stoppedGhost?
      stoppedGhostGapCount(samples[0].timestampMs-startMs,finishMs-startMs,r.sampleCount,r.gapCount,reportedGaps):
      Math.max(reportedGaps,r.gapCount);
    return {version:RHYTHM_STREAM_VERSION,diagnosticOnly:true,timeOrigin:'web_go',
      status:gaps>0?'partial':'observed-prefix',reason:null,candidateCount:r.candidateEvents.length,
      harmonicCandidateCount:harmonics,sampleCount:r.sampleCount,gapCount:gaps,
      minFrequencyHz:min,maxFrequencyHz:max};
  } catch {
    return unavailable('invalid-or-capacity');
  }
}

/** Ghost/Solo already retain rounded vectors for manual export. Stopped
 * traces have no asserted finish beyond the last observed sample. */
export function ghostRhythmDiagnostic(trace: readonly {t_ms:number;ax:number;ay:number;az:number;magnitude:number}[],
  finishOffsetMs: number | null, firstOmittedMs: number | null,
  interrupted: boolean, gaps: number): LocalRhythmDiagnostic {
  const cutoff=finishOffsetMs??trace[trace.length-1]?.t_ms??0;
  return summarizeCapturedRhythm(trace.map(s=>({timestampMs:s.t_ms,ax:s.ax,ay:s.ay,az:s.az,
    accelerationMagnitudeMps2:s.magnitude})),0,cutoff,interrupted,
    motionCaptureTruncatedAt(firstOmittedMs,finishOffsetMs??Infinity),gaps,finishOffsetMs===null);
}

/** Strict allowlist for the optional local export field. Not ground truth. */
export function isLocalRhythmDiagnostic(value: unknown): boolean {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const r=value as Record<string,unknown>;
  const keys=['version','diagnosticOnly','timeOrigin','status','reason','candidateCount',
    'harmonicCandidateCount','sampleCount','gapCount','minFrequencyHz','maxFrequencyHz'];
  if(Object.keys(r).length!==keys.length||!keys.every(k=>Object.prototype.hasOwnProperty.call(r,k))||
    r.version!==RHYTHM_STREAM_VERSION||r.diagnosticOnly!==true||r.timeOrigin!=='web_go')return false;
  const metrics=[r.candidateCount,r.harmonicCandidateCount,r.sampleCount,r.gapCount,r.minFrequencyHz,r.maxFrequencyHz];
  if(r.status==='unavailable')return ['no-samples','interrupted','truncated','invalid-or-capacity'].includes(r.reason as string)&&metrics.every(v=>v===null);
  const count=(n: unknown): n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=MAX_RACE_MOTION_SAMPLES;
  const freq=(n: unknown): n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0.8&&n<=4.8;
  const c=r.candidateCount,h=r.harmonicCandidateCount,s=r.sampleCount,g=r.gapCount,lo=r.minFrequencyHz,hi=r.maxFrequencyHz;
  return r.reason===null&&count(c)&&count(h)&&count(s)&&s>0&&count(g)&&c<=s&&h<=c&&
    r.status===(g>0?'partial':'observed-prefix')&&
    (c===0?lo===null&&hi===null:freq(lo)&&freq(hi)&&lo<=hi);
}
