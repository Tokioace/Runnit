import test from 'node:test';
import assert from 'node:assert/strict';
import {createShortRhythmPlan,summarizeShortRhythmTrials} from '../scripts/summarize-rhythm-short-trials.mjs';
const capture=()=>({schema:'runnit-ghost-diagnostic-v1',target_distance_m:50,raw_location_included:false,
 run_state:'stopped',elapsed_ms:null,motion_samples:241,motion_gaps:0,steps_count:0,interrupted:false,
 diagnostics:{motionTraceTruncated:false},native_diagnostic_pending:false,native_orientation_trace:null,
 motion:Array.from({length:241},(_,i)=>({t_ms:Math.round(i*1000/60),ax:0,ay:0,az:0,magnitude:0}))});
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
