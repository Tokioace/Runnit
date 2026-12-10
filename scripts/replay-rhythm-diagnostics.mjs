// Private local diagnostics only. No raw trace, filename, GPS, or identity in output.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { replayRhythmPrefix } from '../src/lib/rhythmStream.ts';
import { MAX_RACE_MOTION_SAMPLES } from '../src/lib/motionGap.ts';
import { validateNativeOrientationTrace } from './summarize-gps-field-trials.mjs';

const requireThat=(ok)=>{if(!ok)throw new RangeError('Invalid rhythm diagnostic export');};
const count=n=>Number.isSafeInteger(n)&&n>=0;
const finiteNonnegative=n=>Number.isFinite(n)&&n>=0;
const vector=m=>({timestampMs:m.t_ms,ax:m.ax,ay:m.ay,az:m.az,accelerationMagnitudeMps2:m.magnitude});
const unavailable=(timeOrigin,reason)=>({timeOrigin,status:'unavailable',reason});
function localReplay(motion,cutoff,timeOrigin,reportedGapCount=0){
  if(motion.length===0)return unavailable(timeOrigin,'no-samples');
  const result=replayRhythmPrefix(motion.map(vector),0,cutoff);
  return {timeOrigin,status:reportedGapCount>0||result.gapCount>0?'partial':'observed-prefix',
    candidateCount:result.candidateEvents.length,
    harmonicCandidateCount:result.candidateEvents.filter(e=>e.harmonicSelected).length,
    ...result};
}

/** This is an analysis of retained samples, not a race validation or independent
 * footfall reference. Web GO and native arm have separate time origins; no
 * offset is inferred from sample cadence or GPS. Native vectors are raw device
 * axes here; orientation-corrected replay is a subsequent diagnostic. */
export function replayGhostRhythm(report){
  requireThat(report&&typeof report==='object'&&report.schema==='runnit-ghost-diagnostic-v1'&&
    report.raw_location_included===false&&['finished','stopped'].includes(report.run_state)&&
    (report.run_state==='finished'?count(report.elapsed_ms)&&report.elapsed_ms>0:report.elapsed_ms===null)&&
    Array.isArray(report.motion)&&report.motion.length<=MAX_RACE_MOTION_SAMPLES&&
    count(report.motion_samples)&&report.motion_samples===report.motion.length&&
    count(report.motion_gaps)&&count(report.steps_count)&&typeof report.interrupted==='boolean'&&
    report.diagnostics&&typeof report.diagnostics.motionTraceTruncated==='boolean');
  const webOrigin='web_go';
  const web=report.interrupted?unavailable(webOrigin,'explicit-interruption-without-boundaries'):
    report.diagnostics.motionTraceTruncated?unavailable(webOrigin,'truncated-trace'):
    localReplay(report.motion,report.elapsed_ms??report.motion.at(-1)?.t_ms??0,webOrigin,report.motion_gaps);
  const trace=report.native_orientation_trace;
  const nativeOrigin='native_arm';
  let native=unavailable(nativeOrigin,report.native_diagnostic_pending===true?'pending':'not-exported');
  if(trace!=null){
    requireThat(report.native_diagnostic_pending===false);
    validateNativeOrientationTrace(trace);
    native=trace.truncated?unavailable(nativeOrigin,'truncated-trace'):
      trace.missing_orientation_samples>0?unavailable(nativeOrigin,'missing-native-samples'):
      localReplay(trace.motion,trace.duration_ms,nativeOrigin);
  }
  return {schema:'runnit-rhythm-private-replay-v1',diagnosticOnly:true,
    runState:report.run_state,legacyWebCount:report.steps_count,web,native};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    requireThat(process.argv.length===3);
    const report=JSON.parse(readFileSync(process.argv[2],'utf8'));
    console.log(JSON.stringify(replayGhostRhythm(report),null,2));
  }catch{
    console.error('Rhythm diagnostic invalid or unreadable; use a local Ghost JSON export.');
    process.exitCode=1;
  }
}
