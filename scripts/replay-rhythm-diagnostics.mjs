// Private local diagnostics only. No raw trace, filename, GPS, or identity in output.
import { isRecordedDistance } from '../src/lib/sprintDistance.ts';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { replayRhythmPrefix } from '../src/lib/rhythmStream.ts';
import { stoppedGhostGapCount } from '../src/lib/rhythmRaceDiagnostic.ts';
import { MAX_RACE_MOTION_SAMPLES, motionWindowGapCount } from '../src/lib/motionGap.ts';
import { validateNativeOrientationTrace } from './summarize-gps-field-trials.mjs';
import { referenceMotion } from './rhythm-reference-orientation.mjs';
import { rhythmGpsContext } from './rhythm-gps-context.mjs';
import { nativeMotionContext } from './rhythm-native-motion-context.mjs';

const requireThat=(ok)=>{if(!ok)throw new RangeError('Invalid rhythm diagnostic export');};
const count=n=>Number.isSafeInteger(n)&&n>=0;
const vector=m=>({timestampMs:m.t_ms,ax:m.ax,ay:m.ay,az:m.az,accelerationMagnitudeMps2:m.magnitude});
const unavailable=(timeOrigin,reason)=>({timeOrigin,status:'unavailable',reason});
// Retain bounded, derived evidence only. A window edge can be caused by
// the moving buffer, not a physical movement start/end.
const MAX_EDGE_RECORDS=128;
const MAX_ACTIVITY_RECORDS=128;
const MAX_DISPOSITION_RECORDS=128;
function localReplay(motion,cutoff,timeOrigin,reportedGapCount=0,mode='v8'){
  if(motion.length===0)return unavailable(timeOrigin,'no-samples');
  const edgeRejections=[],activityRecords=[];
  const activityCounts={'short-segment':0,inactive:0,'short-bout':0,'spectral-rejection':0,accepted:0};
  let maxBoutGridSamples=0,maxMergedGapSamples=0,omittedActivityRecords=0,adaptiveGroups=0,adaptiveAccepted=0;
  let distanceRejected=0,prominenceRejected=0,omittedEdgeRecords=0;
  const dispositionCounts={'at-or-before-watermark':0,'after-commit-limit':0,deduplicated:0};
  const adaptiveDispositionCounts={...dispositionCounts},dispositionRecords=[];
  let omittedDispositionRecords=0;
  const result=replayRhythmPrefix(motion.map(vector),0,cutoff,r=>{
    if(r.reason==='distance')distanceRejected++;else prominenceRejected++;
    const period=1000/r.frequencyHz;
    const fromStart=Math.max(0,r.offsetMs-r.boutStartMs),fromEnd=Math.max(0,r.boutEndMs-r.offsetMs);
    if(Math.min(fromStart,fromEnd)>period)return;
    if(edgeRejections.length>=MAX_EDGE_RECORDS){omittedEdgeRecords++;return;}
    edgeRejections.push({...r,edge:fromStart<=fromEnd?'leading-window':'trailing-window',
      prominenceRatio:r.prominence!==null&&r.minimumProminence>0?r.prominence/r.minimumProminence:null});
  },decision=>{
    activityCounts[decision.reason]++;
    if(decision.adaptive){adaptiveGroups++;if(decision.reason==='accepted')adaptiveAccepted++;}
    if(decision.reason!=='inactive'&&decision.reason!=='short-segment'){
      maxBoutGridSamples=Math.max(maxBoutGridSamples,decision.gridSamples);
      maxMergedGapSamples=Math.max(maxMergedGapSamples,decision.maxMergedGapSamples);
    }
    if(activityRecords.length>=MAX_ACTIVITY_RECORDS)omittedActivityRecords++;
    else activityRecords.push(decision);
  },mode,mode!=='v8'?decision=>{
    dispositionCounts[decision.reason]++;
    if(decision.candidate.recurrence)adaptiveDispositionCounts[decision.reason]++;
    // Keep detail of recovered-bout peaks and actual deduplication only.
    // Other dispositions still contribute to the aggregate counters.
    if(!decision.candidate.recurrence&&decision.reason!=='deduplicated')return;
    if(dispositionRecords.length>=MAX_DISPOSITION_RECORDS)omittedDispositionRecords++;
    else dispositionRecords.push(decision);
  }:undefined);
  return {timeOrigin,status:reportedGapCount>0||result.gapCount>0?'partial':'observed-prefix',
    candidateCount:result.candidateEvents.length,
    harmonicCandidateCount:result.candidateEvents.filter(e=>e.harmonicSelected).length,
    ...(mode!=='v8'?{adaptiveCandidateCount:result.candidateEvents.filter(e=>e.recurrence).length}:{}),
    ...(mode==='adaptive-transition-v1'?{transitionCandidateCount:result.candidateEvents.filter(e=>e.transitionEvidence).length}:{}),
    ...result,activityAudit:{scope:'overlapping-evaluations',counts:activityCounts,
      maxBoutGridSamples,maxMergedGapSamples,omittedActivityRecords,records:activityRecords,
      ...(mode!=='v8'?{adaptiveGroups,adaptiveAccepted}:{})},
    ...(mode!=='v8'?{commitAudit:{scope:'overlapping-evaluations',
      counts:dispositionCounts,adaptiveCounts:adaptiveDispositionCounts,
      omittedRecords:omittedDispositionRecords,records:dispositionRecords}}:{}),
    peakAudit:{distanceRejected,prominenceRejected,omittedEdgeRecords,
      edgeRejections:edgeRejections.sort((a,b)=>a.offsetMs-b.offsetMs)}};
}

/** Compare on the native arm clock alone. A stopped probe ends at stop.
 * A completed probe can end its trace at an earlier native crossing, even
 * when ghostNativeDiagnostic hides that finish for a stopped Web run. */
export function matchesNativeWindow(report,trace){
  const d=report.native_diagnostic,s=d?.sprint,target=report.target_distance_m;
  if(!isRecordedDistance(target)||d?.diagnostic_only!==true||
    !['completed','stopped'].includes(d.status)||!s||s.targetM!==target||s.invalid!==false)return false;
  const elapsed=d.elapsedMs,arm=s.startOffsetMs;
  const duration=trace.duration_ms,epsilonMs=0.001;
  if(!Number.isFinite(elapsed)||!Number.isFinite(arm)||arm<0||arm>elapsed||elapsed>30000||
     !Number.isFinite(duration)||duration<0||duration>elapsed-arm+epsilonMs)return false;
  if(s.finishMs==null&&Math.abs(duration-(elapsed-arm))<=epsilonMs)return true;
  // A shorter snapshot requires a possible crossing. Older diagnostics
  // may omit distance or fix counts. Never manufacture either value.
  if(d.status!=='completed'||
     (Object.hasOwn(s,'distanceM')&&(!Number.isFinite(s.distanceM)||s.distanceM<target))||
     (Object.hasOwn(s,'accepted')&&(!count(s.accepted)||s.accepted<2)))return false;
  return s.finishMs==null||(Number.isFinite(s.finishMs)&&s.finishMs>0&&Math.abs(duration-s.finishMs)<=epsilonMs);
}

// The whole probe includes preparation. Only the optional sprint summary
// covers the exact same retained samples as the orientation snapshot.
function matchesNativeCapture(d,trace){
  if(Object.hasOwn(d,'motionAvailable')&&d.motionAvailable!==true)return false;
  if(Object.hasOwn(d,'motionSamples')&&(!count(d.motionSamples)||d.motionSamples<trace.retained_samples))return false;
  if(!Object.hasOwn(d,'motionAnalysis'))return true;
  const m=d.motionAnalysis;
  return m?.window==='sprint'&&m.samples===trace.retained_samples&&count(m.gaps)&&m.gaps<=m.samples;
}

/** This is an analysis of retained samples, not a race validation or independent
 * footfall reference. Web GO and native arm have separate time origins; no
 * offset is inferred from sample cadence or GPS. Native raw and V11-corrected
 * replay use exactly the same retained observations; no acceptance implied. */
export function replayGhostRhythm(report,mode='v8',includeNativeMotionContext=false){
  requireThat(mode==='v8'||mode==='adaptive-activity-v1'||mode==='adaptive-transition-v1');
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
    localReplay(report.motion,report.elapsed_ms??report.motion.at(-1)?.t_ms??0,webOrigin,report.motion_gaps,mode);
  if(report.run_state==='stopped'&&web.status!=='unavailable'){
    web.gapCount=stoppedGhostGapCount(report.motion[0].t_ms,web.finishedAtOffsetMs,
      web.sampleCount,web.gapCount,report.motion_gaps);
    if(web.gapCount>0)web.status='partial';
  }
  const trace=report.native_orientation_trace;
  const nativeOrigin='native_arm';
  let native=unavailable(nativeOrigin,report.native_diagnostic_pending===true?'pending':'not-exported');
  let nativeCorrected=native;
  let attitudeStatus='unavailable';
  let nativePreflight={status:'unavailable'};
  if(trace!=null){
    requireThat(report.native_diagnostic_pending===false);
    validateNativeOrientationTrace(trace);
    if(!matchesNativeWindow(report,trace)){
      native=unavailable(nativeOrigin,'invalid-native-window');
      nativeCorrected=native;
      nativePreflight={status:'invalid-native-window'};
    }else if(!matchesNativeCapture(report.native_diagnostic,trace)){
      native=unavailable(nativeOrigin,'inconsistent-native-capture');
      nativeCorrected=native;
      nativePreflight={status:'inconsistent-native-capture'};
    }else if(trace.truncated||trace.missing_orientation_samples>0||trace.motion.length<2){
      const reason=trace.truncated?'truncated-trace':trace.missing_orientation_samples>0?'missing-native-samples':'insufficient-native-samples';
      native=unavailable(nativeOrigin,reason);
      nativeCorrected=native;
      nativePreflight={status:'incomplete-trace'};
    }else{
      const first=trace.motion[0].t_ms,last=trace.motion[trace.motion.length-1].t_ms;
      const edgeGapCount=motionWindowGapCount(0,trace.duration_ms,first,last,trace.motion.length,0);
      // A reported sprint gap is evidence of missing coverage. It can
      // overlap a gap already visible in the trace, so never sum the two.
      const sprintGaps=report.native_diagnostic.motionAnalysis?.gaps??0;
      const reportedGaps=Math.max(edgeGapCount,sprintGaps);
      try{
        native=localReplay(trace.motion,trace.duration_ms,nativeOrigin,reportedGaps,mode);
        nativePreflight={status:native.status==='partial'?'diagnostic-with-gaps':'diagnostic-only',
          durationMs:trace.duration_ms,sampleCount:trace.motion.length,
          leadingUnobservedMs:first,trailingUnobservedMs:trace.duration_ms-last,
          edgeGapCount,internalGapCount:native.gapCount,...(sprintGaps?{reportedSprintGaps:sprintGaps}:{})};
      }catch{
        native=unavailable(nativeOrigin,'invalid-native-motion');
        nativePreflight={status:'invalid-motion'};
      }
      nativeCorrected=native.status==='unavailable'?native:unavailable(nativeOrigin,'invalid-attitude');
      if(native.status!=='unavailable'){
        const corrected=referenceMotion(trace);
        attitudeStatus='invalid-attitude';
        if(corrected!==null){
          try {
            nativeCorrected=localReplay(corrected,trace.duration_ms,nativeOrigin,reportedGaps,mode);
            attitudeStatus='diagnostic-only';
          } catch {
            nativeCorrected=unavailable(nativeOrigin,'invalid-corrected-motion');
            attitudeStatus='invalid-corrected-motion';
          }
        }
      }
    }
  }
  return {schema:'runnit-rhythm-private-replay-v1',diagnosticOnly:true,
    ...(mode!=='v8'?{activityMode:mode}:{}),
    runState:report.run_state,legacyWebCount:report.steps_count,web,native,nativeCorrected,attitudeStatus,nativePreflight,
    gpsRhythmContext:rhythmGpsContext(report,web),
    ...(includeNativeMotionContext?{nativeMotionContext:nativeMotionContext(trace,nativeCorrected)}:{})};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const compare=process.argv.length===4&&['--compare-adaptive','--compare-transition'].includes(process.argv[2]);
    const context=process.argv.length===4&&process.argv[2]==='--native-motion-context';
    requireThat(process.argv.length===3||compare||context);
    const report=JSON.parse(readFileSync(process.argv[compare||context?3:2],'utf8'));
    const transition=compare&&process.argv[2]==='--compare-transition';
    const baseline=replayGhostRhythm(report,context?'adaptive-transition-v1':transition?'adaptive-activity-v1':'v8',context);
    console.log(JSON.stringify(compare?{diagnosticOnly:true,baseline,
      candidate:replayGhostRhythm(report,transition?'adaptive-transition-v1':'adaptive-activity-v1')}:baseline,null,2));
  }catch{
    console.error('Rhythm diagnostic invalid or unreadable; use a local Ghost JSON export.');
    process.exitCode=1;
  }
}
