import test from 'node:test';
import assert from 'node:assert/strict';
import {createShortRhythmPlan,summarizeShortRhythmTrials} from '../scripts/summarize-rhythm-short-trials.mjs';
const capture=()=>({schema:'runnit-ghost-diagnostic-v1',target_distance_m:50,raw_location_included:false,
 run_state:'stopped',elapsed_ms:null,motion_samples:241,motion_gaps:0,steps_count:0,interrupted:false,
 diagnostics:{motionTraceTruncated:false},native_diagnostic_pending:false,native_orientation_trace:null,
 motion:Array.from({length:241},(_,i)=>({t_ms:Math.round(i*1000/60),ax:0,ay:0,az:0,magnitude:0}))});
function withClocks(webMs,nativeMs){
 const samples=duration=>Array.from({length:duration===0?1:151},(_,i)=>({
  t_ms:100+Math.round(i*duration/150),ax:0,ay:0,az:0,magnitude:0}));
 const web=samples(webMs),native=samples(nativeMs);
 return {...capture(),motion_permission:'granted',motion_samples:web.length,motion:web,
  native_diagnostic:{diagnostic_only:true,status:'stopped',elapsedMs:500+native.at(-1).t_ms,
   sprint:{targetM:50,invalid:false,startOffsetMs:500}},
  native_orientation_trace:{schema:'runnit-native-orientation-v1',attitude_frame:'reference-to-device-v1',
   time_origin:'native_arm',diagnostic_only:true,reference_frame:'xArbitraryZVertical',
   duration_ms:native.at(-1).t_ms,retained_samples:native.length,missing_orientation_samples:0,truncated:false,
   motion:native.map(s=>({...s,attitude_t_ms:s.t_ms,gravity_mps2:[0,0,9.81],
    rotation_rate_rad_s:[0,0,0],attitude_matrix:[1,0,0,0,1,0,0,0,1]}))}};
}
function assertUnevaluable(clock){
 assert.equal(clock.paired,false);
 assert.equal(clock.baselineError,null);
 assert.equal(clock.candidateError,null);
 for(const result of [clock.baseline,clock.candidate])
  assert.deepEqual(result,{status:'unavailable',candidates:null});
}
test('a single observation or only short segments cannot prove zero error',()=>{
 const plan=createShortRhythmPlan();
 for(const [i,duration] of [0,2499].entries())
  Object.assign(plan[i],{outcome:'captured',reference:{web:0,native:0},report:withClocks(duration,2500)});
 const {groups,results}=summarizeShortRhythmTrials(plan);
 assert.equal(groups[0].attempted,2);
 assert.equal(groups[0].captured,2);
 assert.deepEqual(groups[0].clocks.web,{paired:0,unevaluable:2,baselineAbsoluteError:null,candidateAbsoluteError:null});
 for(const row of results.slice(0,2)){
  assertUnevaluable(row.web);
  assert.equal(row.native.paired,true);
  assert.equal(row.native.candidateError,0);
 }
});
test('a short native segment leaves a complete Web control at exactly 2500 ms evaluable',()=>{
 const plan=createShortRhythmPlan();
 Object.assign(plan[8],{outcome:'captured',reference:{web:0,native:0},report:withClocks(2500,2499)});
 const {groups,results}=summarizeShortRhythmTrials(plan);
 assertUnevaluable(results[8].native);
 assert.equal(groups[2].clocks.native.unevaluable,1);
 assert.equal(results[8].web.paired,true);
 assert.equal(results[8].web.baselineError,0);
});
test('explicit Web motion denial excludes the Web count but preserves native evidence',()=>{
 const plan=createShortRhythmPlan();
 for(const [i,permission] of ['denied','unavailable'].entries()){
  const report={...withClocks(2500,2500),motion_permission:permission};
  Object.assign(plan[4+i],{outcome:'captured',reference:{web:3,native:3},report});
 }
 const {groups,results}=summarizeShortRhythmTrials(plan);
 assert.equal(groups[1].clocks.web.unevaluable,2);
 assert.equal(groups[1].clocks.native.paired,2);
 for(const row of results.slice(4,6)){
  assertUnevaluable(row.web);
  assert.equal(row.native.candidateError,-3);
 }
});
test('fixed phases and conditions; all unrun slots retained without fabricated zero error',()=>{
 const plan=createShortRhythmPlan(),result=summarizeShortRhythmTrials(plan);
 assert.equal(plan.length,16);assert.equal(result.groups.length,4);
 assert.equal(result.releaseEvidence,false);
 assert.ok(result.groups.every(g=>g.planned===4&&g.attempted===0&&g.clocks.web.baselineAbsoluteError===null));
 assert.throws(()=>summarizeShortRhythmTrials(plan.slice(1)));
 assert.throws(()=>summarizeShortRhythmTrials([...plan.slice(0,-1),plan[0]]));
});
test('observed zero counts separately from absent native and reference data',()=>{
 const plan=createShortRhythmPlan();
 Object.assign(plan[0],{outcome:'captured',reference:{web:0,native:0},report:capture()});
 Object.assign(plan[1],{outcome:'captured',report:capture()});
 Object.assign(plan[2],{outcome:'failed-no-export',reference:{web:0,native:null}});
 Object.assign(plan[3],{outcome:'captured',report:{...capture(),run_state:'finished'}});
 const r=summarizeShortRhythmTrials(plan),g=r.groups[0];
 assert.equal(g.attempted,4);assert.equal(g.captured,2);assert.equal(g.failed,2);
 assert.deepEqual(g.clocks.web,{paired:1,unevaluable:3,baselineAbsoluteError:0,candidateAbsoluteError:0});
 assert.deepEqual(g.clocks.native,{paired:0,unevaluable:4,baselineAbsoluteError:null,candidateAbsoluteError:null});
 assert.equal(r.results[0].native.candidate.candidates,null);
 assert.equal(r.results[1].web.paired,false);
 assert.equal(r.results[3].outcome,'failed-invalid-export');
 assert.equal(r.results[0].nativeMotionContext.status,'unavailable');
 assert.doesNotMatch(JSON.stringify(r),/"(?:ax|ay|az|motion|gps|attitude_matrix|report)"/);
});
test('validation separate, missing or partial observations never score',()=>{
 const plan=createShortRhythmPlan();
 Object.assign(plan[8],{outcome:'captured',reference:{web:0,native:null},report:{...capture(),motion_gaps:1}});
 const r=summarizeShortRhythmTrials(plan);
 assert.equal(r.groups[0].attempted,0);assert.equal(r.groups[2].attempted,1);
 assert.equal(r.groups[2].clocks.web.paired,0);
 assert.equal(r.results[8].web.candidate.status,'partial');
 assert.equal(r.results[8].web.candidateError,null);
 plan[8].reference.web=1;
 assert.throws(()=>summarizeShortRhythmTrials(plan));
});
test('a stopped Ghost capture cannot serve as both calibration and validation',()=>{
 const plan=createShortRhythmPlan();
 const first={...capture(),recorded_at:'2026-12-10T09:30:45.123Z',native_diagnostic_pending:true};
 const again=Object.fromEntries(Object.entries(structuredClone(first)).reverse());
 again.native_diagnostic_pending=false;
 again.native_diagnostic=null;
 Object.assign(plan[0],{outcome:'captured',reference:{web:0,native:null},report:first});
 Object.assign(plan[8],{outcome:'captured',report:again});
 for(const rows of [plan,[...plan].reverse()]){
  assert.throws(()=>summarizeShortRhythmTrials(rows),{message:'Repeated Ghost capture'});
 }
 // Independent devices can stop in the same millisecond.
 again.motion.at(-1).t_ms++;
 const result=summarizeShortRhythmTrials(plan);
 assert.equal(result.groups[0].captured,1);
 assert.equal(result.groups[2].captured,1);
 assert.doesNotMatch(JSON.stringify(result),/recorded_at|2026-12-10|t_ms/);
});
test('invalid exports neither reserve the capture nor hide valid attempts',()=>{
 const plan=createShortRhythmPlan();
 const report={...capture(),recorded_at:'2026-12-10T09:30:45.123Z'};
 Object.assign(plan[0],{outcome:'captured',report:{...report,native_orientation_trace:{}}});
 Object.assign(plan[1],{outcome:'captured',report});
 const result=summarizeShortRhythmTrials(plan);
 assert.equal(result.groups[0].failed,1);
 assert.equal(result.groups[0].captured,1);
 assert.equal(result.results[0].outcome,'failed-invalid-export');
});
test('reuse within one phase is rejected while a later capture with identical readings is allowed',()=>{
 const plan=createShortRhythmPlan();
 const report={...capture(),recorded_at:'2026-12-10T09:30:45.123Z'};
 for(const slot of plan.slice(0,2))Object.assign(slot,{outcome:'captured',report:structuredClone(report)});
 assert.throws(()=>summarizeShortRhythmTrials(plan),{message:'Repeated Ghost capture'});
 plan[1].report.recorded_at='2026-12-10T09:30:45.124Z';
 assert.equal(summarizeShortRhythmTrials(plan).groups[0].captured,2);
});
test('archived stopped Ghosts with a missing Web GO prefix cannot score either phase',()=>{
 // Build 951 reports internal gaps only and has no rhythm_diagnostic block.
 const plan=createShortRhythmPlan();
 for(const [slot,delay] of [[0,250],[1,251],[8,2600],[9,null]]){
  const report=capture();
  for(const s of report.motion)s.t_ms+=delay;
  if(delay===null)report.motion[0].t_ms=null;
  Object.assign(plan[slot],{outcome:'captured',reference:{web:0,native:null},report});
 }
 const {results,groups}=summarizeShortRhythmTrials(plan);
 assert.equal(results[0].web.paired,true);
 for(const i of [1,8]){
  const web=results[i].web;
  assert.equal(web.baseline.status,'partial');assert.equal(web.candidate.status,'partial');
  assert.equal(web.paired,false);assert.equal(web.baselineError,null);assert.equal(web.candidateError,null);
 }
 assert.equal(results[9].outcome,'failed-invalid-export');
 assert.equal(groups[0].clocks.web.paired,1);assert.equal(groups[0].clocks.web.unevaluable,1);
 assert.equal(groups[2].attempted,2);assert.equal(groups[2].clocks.web.unevaluable,2);
 assert.equal(groups[2].clocks.web.candidateAbsoluteError,null);
});

function nativeControl(change){
 const plan=createShortRhythmPlan(),report=withClocks(2500,2500);
 const d=report.native_diagnostic;
 d.motionAvailable=true;
 // Whole probe includes pre-arm observations. Only the sprint window matches the trace.
 d.motionSamples=225;
 d.motionAnalysis={window:'sprint',samples:151,gaps:0};
 change(d,report);
 Object.assign(plan[0],{outcome:'captured',reference:{web:0,native:0},report});
 const {groups,results}=summarizeShortRhythmTrials(plan);
 assert.equal(results[0].web.paired,true);
 assert.equal(results[0].web.candidateError,0);
 return {row:results[0],summary:groups[0].clocks.native};
}

test('contradictory native summaries cannot count as zero-error control trials',()=>{
 for(const patch of [
  {motionAvailable:false},{motionSamples:150},{motionSamples:null},
  {motionAnalysis:{window:'probe',samples:151,gaps:0}},
  {motionAnalysis:{window:'sprint',samples:225,gaps:1}},
  {motionAnalysis:{window:'sprint',samples:150,gaps:0}},
  {motionAnalysis:{window:'sprint',samples:151,gaps:-1}},
  {motionAnalysis:{window:'sprint',samples:151,gaps:152}},
 ]){
  const {row,summary}=nativeControl(d=>Object.assign(d,patch));
  assertUnevaluable(row.native);
  assert.equal(summary.baselineAbsoluteError,null);
  assert.equal(summary.candidateAbsoluteError,null);
  assert.equal(row.nativeMotionContext.status,'unavailable');
 }
});

test('native sprint gaps demote both counts without importing pre-arm probe gaps',()=>{
 const clean=nativeControl(d=>{d.motionGaps=3;});
 assert.equal(clean.row.native.paired,true);
 assert.equal(clean.summary.candidateAbsoluteError,0);
 const {row,summary}=nativeControl(d=>{d.motionAnalysis.gaps=1;});
 assert.equal(row.native.paired,false);
 assert.equal(row.native.baseline.status,'partial');
 assert.equal(row.native.candidate.status,'partial');
 assert.equal(row.nativeMotionContext.status,'partial');
 assert.equal(summary.candidateAbsoluteError,null);
});

test('stopped native clock ends at stop, completed probes may hide an earlier crossing',()=>{
 const {row}=nativeControl(d=>{d.elapsedMs=5000;});
 assertUnevaluable(row.native);
 assert.equal(nativeControl(d=>{d.elapsedMs+=0.0005;}).row.native.paired,true);
 assert.equal(nativeControl(d=>{d.elapsedMs+=0.002;}).row.native.paired,false);
 for(const [distanceM,accepted,paired] of [[51,2,true],[49,2,false],[51,1,false],[0,0,false]]){
  const sample=nativeControl(d=>{
   d.status='completed';
   d.elapsedMs=5000;
   Object.assign(d.sprint,{distanceM,accepted,finishMs:null});
  });
  assert.equal(sample.row.native.paired,paired);
 }
 const full=nativeControl(d=>{
  d.status='completed';
  Object.assign(d.sprint,{distanceM:0,accepted:0,finishMs:null});
 });
 assert.equal(full.row.native.paired,true);
 assert.equal(nativeControl(d=>{d.status='completed';d.elapsedMs=5000;d.sprint.finishMs=2600;}).row.native.paired,true);
 assert.equal(nativeControl(d=>{d.status='completed';d.elapsedMs=5000;d.sprint.finishMs=3000;}).row.native.paired,false);
 assert.equal(nativeControl(d=>{d.sprint.finishMs=2600;}).row.native.paired,false);
});

test('short trials distinguish a pending share and a terminal summary without disclosing its contents',()=>{
 for(const [patch,label] of [
  [{},'terminal-summary-without-trace'],
  [{native_diagnostic_pending:true},'pending'],
  [{native_diagnostic:null},'not-exported']
 ]){
  const {row}=nativeControl((d,report)=>{
   d.status='completed';
   d.runId='private-identifier';
   d.motionAnalysis.extra='private-measurement';
   Object.assign(report,{native_orientation_trace:null,...patch});
  });
  assertUnevaluable(row.native);
  assert.equal(row.nativeTraceStatus,label);
  assert.doesNotMatch(JSON.stringify(row),/private-/);
 }
 assert.equal(nativeControl(d=>{d.motionSamples=0;}).row.nativeTraceStatus,'inconsistent-native-capture');
});
