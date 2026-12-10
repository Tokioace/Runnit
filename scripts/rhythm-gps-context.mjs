// Offline comparison only: both GPS intervals and rhythm replay use Web GO.
import { summarizeMotionWindow } from '../src/lib/motionGap.ts';
import { isValidAccelerationMagnitude } from '../src/lib/motionMagnitude.ts';

const unavailable=reason=>({status:'unavailable',reason});
const finite=Number.isFinite;
const nonnegative=x=>finite(x)&&x>=0;

/** Sum the union, not the sum of overlapping analysis windows. No extrapolation
 * before GO, after the replay cutoff or through missing observations. */
function overlapDuration(windows,start,end){
  const spans=windows.map(w=>[Math.max(start,w.startOffsetMs),Math.min(end,w.endOffsetMs)])
    .filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
  let total=0,right=start;
  for(const [a,b] of spans){
    total+=Math.max(0,b-Math.max(a,right));
    right=Math.max(right,b);
  }
  return total;
}

/** Context, not a velocity estimate, proof of running or FairPlay decision.
 * Even full IMU coverage without a selected V8 bout does not establish rest:
 * a short bout, weak motion or spectral rejection can all yield no window. */
export function rhythmGpsIntervalContext(peak,motion,replay){
  if(peak==null)return unavailable('no-gps-interval');
  const start=peak.startOffsetMs,end=peak.endOffsetMs;
  if(!finite(start)||!finite(end)||end<=start)return unavailable('missing-or-invalid-offsets');
  if(replay?.timeOrigin!=='web_go'||!['observed-prefix','partial'].includes(replay.status)||
    !nonnegative(replay.finishedAtOffsetMs)||!Array.isArray(replay.motionWindows)||
    !Array.isArray(replay.candidateEvents))return unavailable('no-comparable-web-motion');
  const lo=Math.max(0,start),hi=Math.min(end,replay.finishedAtOffsetMs);
  if(hi<=lo)return unavailable('outside-replay-window');
  const rows=motion.filter(s=>finite(s.t_ms)&&s.t_ms>=lo&&s.t_ms<=hi&&
    isValidAccelerationMagnitude(s.magnitude));
  const {coverage,gaps}=summarizeMotionWindow(rows,s=>s.t_ms,lo,hi);
  const clipped=lo!==start||hi!==end;
  const usableWindows=replay.motionWindows.filter(w=>nonnegative(w.startOffsetMs)&&
    finite(w.endOffsetMs)&&w.endOffsetMs>w.startOffsetMs);
  // Distinguish a missing measurement from zero overlap in an observed interval.
  const overlap=rows.length>=2?overlapDuration(usableWindows,lo,hi):null;
  const candidateCount=rows.length>=2?replay.candidateEvents.filter(e=>finite(e.offsetMs)&&
    e.offsetMs>=lo&&e.offsetMs<=hi).length:null;
  let maxMagnitude=null;
  for(const s of rows)maxMagnitude=Math.max(maxMagnitude??0,s.magnitude);
  return {status:rows.length<2?'insufficient-motion':clipped||gaps>0||coverage<0.7||
    replay.status==='partial'?'partial':'observed-prefix',
    gpsStartOffsetMs:start,gpsEndOffsetMs:end,windowStartOffsetMs:lo,windowEndOffsetMs:hi,
    fullGpsIntervalInReplay:!clipped,motionSamples:rows.length,motionCoverage:coverage,
    motionGapCount:gaps,maxPhoneAccelerationMagnitudeMps2:maxMagnitude,
    rhythmOverlapMs:overlap,rhythmOverlapFraction:overlap===null?null:overlap/(hi-lo),
    candidateCount};
}

/** Compare the existing GPS peak-support intervals; never rebuild GPS speed
 * from relative coordinates or use native-arm offsets as Web GO. */
export function rhythmGpsContext(report,web){
  const d=report.diagnostics??{},motion=report.motion;
  const speed=rhythmGpsIntervalContext(d.peakSpeedInterval,motion,web);
  const a=d.peakAccelerationInterval;
  const acceleration=a==null?unavailable('no-gps-interval'):
    !finite(a.startOffsetMs)||!finite(a.middleOffsetMs)||!finite(a.endOffsetMs)||
      !(a.startOffsetMs<a.middleOffsetMs&&a.middleOffsetMs<a.endOffsetMs)?
      unavailable('missing-or-invalid-offsets'):{
      whole:rhythmGpsIntervalContext(a,motion,web),
      previous:rhythmGpsIntervalContext({startOffsetMs:a.startOffsetMs,endOffsetMs:a.middleOffsetMs},motion,web),
      current:rhythmGpsIntervalContext({startOffsetMs:a.middleOffsetMs,endOffsetMs:a.endOffsetMs},motion,web),
    };
  const position=d.peakSpeedPositionContext;
  // Copy only the existing derived accuracy context, no positions or identifiers.
  const accuracy=position&&nonnegative(position.segmentDistanceM)&&nonnegative(position.combinedReportedAccuracyM)&&
    typeof position.nominalAccuracyRegionsOverlap==='boolean'?{
      segmentDistanceM:position.segmentDistanceM,
      combinedReportedAccuracyM:position.combinedReportedAccuracyM,
      nominalAccuracyRegionsOverlap:position.nominalAccuracyRegionsOverlap,
    }:null;
  return {diagnosticOnly:true,timeOrigin:'web_go',speed,acceleration,accuracy};
}
