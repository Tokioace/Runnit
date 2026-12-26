// Private stopped-run screening; separate from the 30–50 race release slots.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {replayGhostRhythm} from './replay-rhythm-diagnostics.mjs';
import {checkGhostCapture} from './summarize-gps-field-trials.mjs';
const conditions=['still','hand-rotation','rhythmic-hand','pocket-still','slow-walk','normal-walk','tempo-change','walk-stop-restart'];
const phases=['calibration','validation'];
const clocks=['web','native'];
const count=n=>Number.isSafeInteger(n)&&n>=0;
const requireThat=ok=>{if(!ok)throw new RangeError('Invalid private short-trial plan');};
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
export function createShortRhythmPlan(){
 return phases.flatMap((phase,i)=>conditions.map((condition,j)=>({
  id:'S'+String(i*conditions.length+j+1).padStart(2,'0'),phase,condition,
  outcome:'not-run',reference:{web:null,native:null},report:null})));
}
// An independently observed zero is evidence, an absent reference is not.
// For positive contacts the observer must cover that exact clock's full
// observed prefix; the native window may end before the Web capture.
function countContext(replay,permitted){
 // A gap-free prefix can end before the detector evaluates any segment.
 // Use its own decisions so an evaluated, inactive segment still counts.
 const evaluated=replay.status==='observed-prefix'&&
  Object.entries(replay.activityAudit.counts).some(([reason,n])=>reason!=='short-segment'&&n>0);
 if(permitted&&(replay.status==='partial'||evaluated))
  return {status:replay.status,candidates:replay.candidateCount};
 return {status:'unavailable',candidates:null};
}
function pair(base,next,reference,permitted=true){
 const a=countContext(base,permitted),b=countContext(next,permitted);
 const complete=a.status==='observed-prefix'&&b.status==='observed-prefix'&&reference!==null;
 return {reference,baseline:a,candidate:b,paired:complete,
  baselineError:complete?a.candidates-reference:null,candidateError:complete?b.candidates-reference:null};
}
// Describe only what the export contains. A terminal aggregate cannot
// explain why a local orientation trace was not attached.
function nativeTraceStatus(report,replay){
 const d=report.native_diagnostic;
 if(report.native_orientation_trace==null&&report.native_diagnostic_pending===false&&
    d?.diagnostic_only===true&&d.sprint?.targetM===report.target_distance_m&&
    (d.status==='completed'||d.status==='stopped')&&d.motionAnalysis?.window==='sprint')
  return 'terminal-summary-without-trace';
 return replay.nativeCorrected.reason??replay.nativePreflight.status;
}
export function summarizeShortRhythmTrials(trials){
 const plan=createShortRhythmPlan();
 requireThat(Array.isArray(trials)&&trials.length===plan.length);
 const seen=new Set(),captures=new Map(),results=[];
 for(const slot of trials){
  requireThat(keys(slot,['id','phase','condition','outcome','reference','report'])&&!seen.has(slot.id));
  const spec=plan.find(p=>p.id===slot.id);
  requireThat(spec&&spec.phase===slot.phase&&spec.condition===slot.condition&&
    ['not-run','failed-no-export','failed-invalid-export','captured'].includes(slot.outcome)&&
    keys(slot.reference,clocks)&&clocks.every(k=>slot.reference[k]===null||count(slot.reference[k])));
  seen.add(slot.id);
  const control=conditions.indexOf(slot.condition)<4;
  if(control)requireThat(clocks.every(k=>slot.reference[k]===null||slot.reference[k]===0));
  const info={id:spec.id,phase:spec.phase,condition:spec.condition,control,outcome:slot.outcome};
  if(slot.outcome!=='captured'){
   requireThat(slot.report===null);
   if(slot.outcome==='not-run')requireThat(clocks.every(k=>slot.reference[k]===null));
   results.push({...info,reference:slot.reference,web:null,native:null,nativeMotionContext:null});
   continue;
  }
  // Reject wrong target or a finished race: screening uses a stopped 50m
  // Ghost capture, never counts toward the independent distance field plan.
  let baseline,candidate;
  try{
   requireThat(slot.report?.run_state==='stopped'&&slot.report.target_distance_m===50);
   baseline=replayGhostRhythm(slot.report);
   candidate=replayGhostRhythm(slot.report,'adaptive-transition-v1',true);
  }catch{
   results.push({...info,outcome:'failed-invalid-export',reference:slot.reference,web:null,native:null,nativeMotionContext:null});
   continue;
  }
  // Reject the whole plan on reuse. Input order must never decide
  // whether the shared capture counts as calibration or validation.
  checkGhostCapture(captures,slot.report);
  // Older exports can omit Web permission. An explicit denial applies
  // only to the Web capture, independently of native Core Motion.
  const webPermitted=!Object.hasOwn(slot.report,'motion_permission')||slot.report.motion_permission==='granted';
  results.push({...info,reference:slot.reference,web:pair(baseline.web,candidate.web,slot.reference.web,webPermitted),
   native:pair(baseline.nativeCorrected,candidate.nativeCorrected,slot.reference.native),
   nativeTraceStatus:nativeTraceStatus(slot.report,candidate),
   nativeMotionContext:candidate.nativeMotionContext});
 }
 results.sort((a,b)=>a.id.localeCompare(b.id));
 const groups=phases.flatMap(phase=>[true,false].map(control=>{
  const rows=results.filter(r=>r.phase===phase&&r.control===control);
  const attempted=rows.filter(r=>r.outcome!=='not-run').length;
  return {phase,kind:control?'zero-footfall-control':'walking',planned:rows.length,attempted,
   captured:rows.filter(r=>r.outcome==='captured').length,
   failed:rows.filter(r=>r.outcome.startsWith('failed-')).length,
   clocks:Object.fromEntries(clocks.map(clock=>{
    const paired=rows.map(r=>r[clock]).filter(p=>p?.paired);
    return [clock,{paired:paired.length,unevaluable:attempted-paired.length,
     baselineAbsoluteError:paired.length?paired.reduce((s,p)=>s+Math.abs(p.baselineError),0):null,
     candidateAbsoluteError:paired.length?paired.reduce((s,p)=>s+Math.abs(p.candidateError),0):null}];
   }))};
 }));
 return {diagnosticOnly:true,releaseEvidence:false,groups,results};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  requireThat(process.argv.length===3);
  const result=process.argv[2]==='--plan'?createShortRhythmPlan():
    summarizeShortRhythmTrials(JSON.parse(readFileSync(process.argv[2],'utf8')));
  console.log(JSON.stringify(result,null,2));
 }catch{
  console.error('Invalid private short-trial plan or unreadable local file.');
  process.exitCode=1;
 }
}
