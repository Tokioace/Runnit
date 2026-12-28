import test from 'node:test';
import assert from 'node:assert/strict';
import { compareDuelTrials } from '../scripts/compare-duel-trials.mjs';
import { summarizeFieldTrials, createFieldTrialPlan } from '../scripts/summarize-gps-field-trials.mjs';
import {readFileSync} from 'node:fs';
import {createExperimentalRunReport,compareWithReferenceSeconds,gpsFieldObservationMs} from '../src/lib/gpsField.ts';
import {syntheticPoint,gpsGapDiagnostics,observedGpsAcceleration,peakSpeedPositionContext} from '../src/lib/sprintGps.ts';
import {createDuelGpsMeasurement,advanceDuelGpsMeasurement,duelReferenceReport} from '../src/lib/duelGpsMeasurement.ts';
import {ghostFinishMotion,ghostSummary,ghostTraceDiagnostics} from '../src/lib/ghostRunSummary.ts';
import {ghostRhythmDiagnostic} from '../src/lib/rhythmRaceDiagnostic.ts';
import {ghostNativeDiagnostic} from '../src/lib/ghostNativeDiagnostic.ts';


function plan() {
 return Array.from({length:30},(_,i)=>({id:'T'+String(i+1).padStart(2,'0'),distanceMeters:[50,60,100][Math.floor(i/10)],outcome:'not-run',report:null}));
}
function finished(distance,duration=10,reference=9) {
 return {schema:'runnit-gps-field-v1',source:'device-gps',eligibility:'not-eligible',
 targetMeters:distance,finished:true,stopReason:'finish',durationSeconds:duration,
 observedDistanceMeters:distance+3,maxSpeedMps:8,acceptedSamples:12,rejectedSamples:0,staleFixesIgnored:0,
 observationMs:duration*1000+1000,crossingIntervalMs:1000,gpsObservationGapCount:0,gpsLongestObservationGapMs:null,finishTimingMethod:'interpolated',
 disclaimer:'Experimental device GPS data. Not valid for leaderboards or verified races.',
 referenceSeconds:reference,differenceSeconds:reference===null?null:duration-reference};
}
function attach(trial,report) { trial.outcome='report';trial.report=report; }
test('planned but unrun trials are not treated as successes or failures',()=>{
 const r=summarizeFieldTrials(plan());
 assert.equal(r.acceptance,'not-assessed');
 assert.ok(r.distances.every(g=>g.planned===10&&g.notRun===10&&g.attempted===0&&g.unevaluableRate===null));
});
test('includes aborted and missing-export attempts in denominator and distinguishes missing reference',()=>{
 const trials=plan();
 attach(trials[0],finished(50,10,9));
 attach(trials[1],finished(50,8,9));
 attach(trials[2],{...finished(50,10,null),acceptedSamples:13});
 attach(trials[3],{...finished(50),finished:false,stopReason:'background',durationSeconds:null,referenceSeconds:null,differenceSeconds:null,finishTimingMethod:null,crossingIntervalMs:null});
 trials[4].outcome='failed-no-export';
 const g=summarizeFieldTrials(trials).distances[0];
 assert.equal(g.attempted,5);assert.equal(g.finished,3);assert.equal(g.compared,2);
 assert.equal(g.withoutReference,1);assert.equal(g.unconfirmedFinishRate,.4);
 assert.equal(g.unevaluableRate,.6);assert.equal(g.meanSignedErrorSeconds,0);
 assert.equal(g.meanAbsoluteErrorSeconds,1);assert.equal(g.maxAbsoluteErrorSeconds,1);
});
test('rejects duplicate IDs and unbalanced or incomplete plans',()=>{
 const trials=plan();trials[1].id=trials[0].id;
 assert.throws(()=>summarizeFieldTrials(trials),/repeated trial/);
 assert.throws(()=>summarizeFieldTrials(plan().slice(1)),/30–50/);
 const other=plan();other[0].distanceMeters=60;
 const mixed=plan();mixed[10].distanceMeters=75;
 assert.throws(()=>summarizeFieldTrials(mixed),/Invalid trial distance/);
 assert.throws(()=>summarizeFieldTrials(other),/ten slots/);
});
test('three browser finishes cannot fill 30 slots, even after changing the external timing references',()=>{
 const trials=createFieldTrialPlan('browser');
 for(const t of trials){
  const seconds=t.distanceMeters/5;
  attach(t,finished(t.distanceMeters,seconds,seconds));
 }
 const summary=summarizeFieldTrials(trials);
 assert.equal(summary.acceptance,'not-assessed');
 assert.deepEqual(summary.coverage,{planned:30,attempted:30,timedWithReference:0,withoutTimingComparison:30,notRun:0});
 for(const g of summary.distances){
  assert.deepEqual([g.identicalReports,g.referencesWithoutReport,g.attempted],[10,10,10]);
  assert.deepEqual([g.finished,g.compared,g.unevaluableRate,g.meanAbsoluteErrorSeconds],[0,0,1,null]);
 }
 // Each adjacent pair has its own measured sample count. The second copy
 // differs only by the reference and object order, including nested keys.
 for(const [i,t] of trials.entries()){
  const seconds=t.distanceMeters/5;
  const interval={startOffsetMs:1000,endOffsetMs:2000,durationMs:1000,startAccuracyM:3,endAccuracyM:4};
  const reverse=obj=>Object.fromEntries(Object.entries(obj).reverse());
  const report={...finished(t.distanceMeters,seconds,seconds+(i%2)/4),acceptedSamples:12+Math.floor(i/2),
    peakSpeedInterval:i%2?reverse(interval):interval};
  attach(t,i%2?reverse(report):report);
 }
 assert.deepEqual(summarizeFieldTrials(trials.toReversed()),summary);
 // A missing reference does not turn the copy into a second device run.
 Object.assign(trials[1].report,{referenceSeconds:null,differenceSeconds:null});
 const ambiguous=summarizeFieldTrials(trials).distances[0];
 assert.deepEqual([ambiguous.identicalReports,ambiguous.referencesWithoutReport,ambiguous.compared],[10,9,0]);
 // A real tie with distinct measured data is still evaluable.
 trials[1].report.peakSpeedInterval.endAccuracyM++;
 const distinct=summarizeFieldTrials(trials).distances[0];
 assert.deepEqual([distinct.identicalReports,distinct.finished,distinct.withoutReference,distinct.compared],[8,2,1,1]);
 // Ambiguous copies still require complete and consistent references.
 trials[3].report.differenceSeconds=99;
 assert.throws(()=>summarizeFieldTrials(trials),/Inconsistent reference difference/);
});
test('rejects simulated, mismatched, contradictory or coordinate-containing reports',()=>{
 for(const changes of [{source:'simulation'},{targetMeters:100},{eligibility:'verified'},{differenceSeconds:8},{latitude:50},{durationSeconds:-1},{stopReason:'manual'}]){
  const trials=plan();attach(trials[0],{...finished(50),...changes});
  assert.throws(()=>summarizeFieldTrials(trials));
 }
});


test('requires complete consistent aggregate evidence from real export shape',()=>{
 for(const changes of [{observedDistanceMeters:49},{acceptedSamples:2},{rejectedSamples:-1},
  {observationMs:undefined},{observationMs:null},{observationMs:9999},{crossingIntervalMs:4000},{gpsObservationGapCount:1},
  {finishTimingMethod:'observed-after-gap',crossingIntervalMs:null},{disclaimer:'verified'}]){
  const trials=plan();attach(trials[0],{...finished(50),...changes});
  assert.throws(()=>summarizeFieldTrials(trials));
 }
 const trials=plan();const missing=finished(50);delete missing.observationMs;
 attach(trials[0],missing);assert.throws(()=>summarizeFieldTrials(trials),/report fields/);
 const afterGap=plan();attach(afterGap[0],{...finished(50),finishTimingMethod:'observed-after-gap',
  crossingIntervalMs:null,gpsObservationGapCount:1,gpsLongestObservationGapMs:4000});
 assert.equal(summarizeFieldTrials(afterGap).distances[0].compared,1);
});
test('rejects IDs outside documented trial slots',()=>{
 for(const id of ['T00','T51','T99']){
  const trials=plan();trials[0].id=id;
  assert.throws(()=>summarizeFieldTrials(trials),/trial slot/);
 }
});


test('observation gaps and stop reasons remain visible without excluding any attempted trial',()=>{
 const trials=plan();
 attach(trials[0],finished(50,10,9));
 attach(trials[1],{...finished(50,12,9),finishTimingMethod:'observed-after-gap',crossingIntervalMs:null,gpsObservationGapCount:1,gpsLongestObservationGapMs:4000});
 attach(trials[2],{...finished(50,11,9),gpsObservationGapCount:1,gpsLongestObservationGapMs:3500});
 attach(trials[3],{...finished(50),finished:false,stopReason:'timeout',durationSeconds:null,referenceSeconds:null,differenceSeconds:null,finishTimingMethod:null,crossingIntervalMs:null,gpsObservationGapCount:1,gpsLongestObservationGapMs:5000});
 trials[4].outcome='failed-no-export';
 const group=summarizeFieldTrials(trials).distances[0];
 assert.equal(group.attempted,5);
 assert.equal(group.withObservationGap,3);
 assert.equal(group.interpolated,2);
 assert.equal(group.observedAfterGap,1);
 assert.deepEqual(group.stopReasons,{finish:3,timeout:1});
 assert.equal(group.withObservationGapErrors.compared,2);
 assert.equal(group.withObservationGapErrors.meanAbsoluteErrorSeconds,2.5);
 assert.equal(group.withoutObservationGapErrors.compared,1);
 assert.equal(group.withoutObservationGapErrors.meanAbsoluteErrorSeconds,1);
 assert.equal(group.meanAbsoluteErrorSeconds,2);
 assert.equal(group.unconfirmedFinishRate,.4);
});


test('clock-interrupted trials remain unsuccessful attempted runs',()=>{
 const trials=plan();
 attach(trials[0],{...finished(50),finished:false,stopReason:'clock-change',durationSeconds:null,referenceSeconds:null,differenceSeconds:null,finishTimingMethod:null,crossingIntervalMs:null});
 const group=summarizeFieldTrials(trials).distances[0];
 assert.equal(group.attempted,1);
 assert.equal(group.unfinished,1);
 assert.equal(group.stopReasons['clock-change'],1);
 assert.equal(group.unconfirmedFinishRate,1);
 assert.equal(group.compared,0);
});

test('absolute time error median and nearest-rank p95 preserve signs only in the signed mean',()=>{
 const trials=plan();
 for(const [i,error] of [3,-1,0,-2].entries())attach(trials[i],finished(50,10+error,10));
 attach(trials[4],{...finished(50,10,null),acceptedSamples:13});
 trials[5].outcome='failed-no-export';
 const g=summarizeFieldTrials(trials).distances[0];
 assert.equal(g.compared,4);
 assert.equal(g.meanSignedErrorSeconds,0);
 assert.equal(g.medianAbsoluteErrorSeconds,1.5);
 assert.equal(g.p95AbsoluteErrorSeconds,3);
 assert.equal(g.unevaluableRate,2/6);
 assert.equal(g.withoutObservationGapErrors.medianAbsoluteErrorSeconds,1.5);
 assert.equal(g.withObservationGapErrors.medianAbsoluteErrorSeconds,null);
 assert.equal(g.withObservationGapErrors.p95AbsoluteErrorSeconds,null);
});
test('p95 nearest rank differs from maximum for a twenty-sample group; median handles odd and singleton groups',()=>{
 const trials=Array.from({length:40},(_,i)=>({id:'T'+String(i+1).padStart(2,'0'),distanceMeters:i<20?50:i<30?75:100,outcome:'not-run',report:null}));
 for(let i=0;i<20;i++)attach(trials[i],finished(50,10+19-i,10));
 attach(trials[20],finished(75,12,10));
 attach(trials[21],finished(75,6,10));
 attach(trials[22],{...finished(75,10,10),gpsObservationGapCount:1,gpsLongestObservationGapMs:3500});
 const [a,b,c]=summarizeFieldTrials(trials).distances;
 assert.equal(a.medianAbsoluteErrorSeconds,9.5);
 assert.equal(a.p95AbsoluteErrorSeconds,18);
 assert.equal(a.maxAbsoluteErrorSeconds,19);
 assert.equal(b.medianAbsoluteErrorSeconds,2);
 assert.equal(b.p95AbsoluteErrorSeconds,4);
 assert.equal(b.withObservationGapErrors.medianAbsoluteErrorSeconds,0);
 assert.equal(b.withObservationGapErrors.p95AbsoluteErrorSeconds,0);
 assert.equal(c.medianAbsoluteErrorSeconds,null);
 assert.equal(c.p95AbsoluteErrorSeconds,null);
});

function ghostPlan() { return plan().map(t=>({...t,referenceSeconds:null})); }
function ghostReport(distance,elapsed=10000) {
 return {
  schema:'runnit-ghost-diagnostic-v1',note:'Experimentelle Messung, weder offizieller Rekord noch Anti-Cheat-Nachweis.',
  raw_location_included:false,target_distance_m:distance,run_state:'finished',elapsed_ms:elapsed,
  observed_distance_m:distance+3,steps_count:30,gps_accepted:12,gps_rejected:0,motion_samples:100,motion_gaps:0,
  max_speed_mps:8,motion_permission:'granted',interrupted:false,recorded_at:'local-only',
  diagnostics:{observationMs:elapsed+1000,crossingIntervalMs:1000,gpsObservationGapCount:0,gpsLongestObservationGapMs:null,finishTimingMethod:'interpolated'},
  native_diagnostic_pending:false,native_diagnostic:{sprint:{finishMs:1}},gps:[],motion:[]
 };
}
test('one Ghost cannot fill two trial slots by exporting before and after the native reply',()=>{
 for(const distance of [50,60,75,100]){
  const trials=ghostPlan();
  if(distance===75)for(const slot of trials)if(slot.distanceMeters===60)slot.distanceMeters=75;
  const [first,second]=trials.filter(t=>t.distanceMeters===distance);
  const early={...ghostReport(distance),recorded_at:'2026-01-03T11:15:17.431Z',
   native_diagnostic_pending:true,native_diagnostic:null,native_orientation_trace:null,
   gps:[{t_ms:1000,east_m:1.04,north_m:2.81}],motion:[{t_ms:23,magnitude:4.05}]};
  attach(first,early);first.referenceSeconds=10;
  attach(second,structuredClone(early));second.referenceSeconds=11;
  const reject=()=>assert.throws(()=>summarizeFieldTrials(trials,'ghost'),{message:'Repeated Ghost capture'});
  reject();
  const late=Object.fromEntries(Object.entries(structuredClone(early)).reverse());
  late.gps=[{north_m:2.81,east_m:1.04,t_ms:1000}];
  late.native_diagnostic_pending=false;
  late.native_diagnostic={status:'completed',sprint:{targetM:distance}};
  late.native_orientation_trace=nativeOrientationTrace();
  attach(second,late);
  reject();
  // A failed attempt still belongs in the plan after removing the wrong file.
  second.outcome='failed-invalid-export';second.report=null;
  const result=summarizeFieldTrials(trials,'ghost');
  assert.equal(result.coverage.attempted,2);
  assert.equal(result.coverage.timedWithReference,1);
  assert.equal(result.distances.find(g=>g.distance===distance).invalidExport,1);
  assert.doesNotMatch(JSON.stringify(result),/recorded_at|2026-01-03|east_m|north_m|magnitude/);
 }
});

test('parallel Ghost captures, adjacent timestamps and older unlabelled exports stay independent',()=>{
 const trials=ghostPlan();
 const capture={...ghostReport(50),recorded_at:'2026-01-03T11:15:17.431Z',
  gps:[{t_ms:1000,east_m:1.04}],motion:[{t_ms:23,magnitude:4.05}]};
 const older=ghostReport(50);
 delete older.recorded_at;
 const reports=[capture,
  {...capture,gps:[{t_ms:1000,east_m:1.05}]},
  {...capture,motion:[{t_ms:24,magnitude:4.05}]},
  {...capture,recorded_at:'2026-01-03T11:15:17.432Z'},
  older,structuredClone(older)];
 for(const [index,report] of reports.entries()){
  attach(trials[index],report);
  trials[index].referenceSeconds=10;
 }
 const result=summarizeFieldTrials(trials,'ghost');
 assert.equal(result.coverage.timedWithReference,reports.length);
 assert.doesNotMatch(JSON.stringify(result),/recorded_at|2026-01-03|east_m|magnitude/);
 attach(trials[6],structuredClone(reports[1]));
 assert.throws(()=>summarizeFieldTrials(trials,'ghost'),{message:'Repeated Ghost capture'});
});

test('Ghost uses the same error distribution in seconds without mixing native measurements or browser trials',()=>{
 const trials=ghostPlan(),browser=plan();
 for(const [i,t] of trials.entries()){
  if(i%10>=3)continue;
  const error=[-1,0,3][i%10];
  attach(t,ghostReport(t.distanceMeters,(10+error)*1000));t.referenceSeconds=10;
  attach(browser[i],finished(t.distanceMeters,10+error,10));
 }
 const result=summarizeFieldTrials(trials,'ghost');
 assert.equal(result.scope,'experimental-ghost-web-gps-only');
 assert.equal(result.acceptance,'not-assessed');
 assert.deepEqual(result.distances,summarizeFieldTrials(browser).distances);
 assert.ok(!JSON.stringify(result).includes('local-only'));
 assert.throws(()=>summarizeFieldTrials(trials));
 assert.throws(()=>summarizeFieldTrials(browser,'ghost'));
});
test('Ghost stopped, missing reference, missing export and GPS gaps retain the attempted denominator',()=>{
 const trials=ghostPlan();
 attach(trials[0],ghostReport(50));trials[0].referenceSeconds=9;
 const gap=ghostReport(50,12000);
 Object.assign(gap.diagnostics,{gpsObservationGapCount:1,gpsLongestObservationGapMs:4000,finishTimingMethod:'observed-after-gap',crossingIntervalMs:null});
 attach(trials[1],gap);trials[1].referenceSeconds=9;
 attach(trials[2],ghostReport(50));
 const stopped={...ghostReport(50),run_state:'stopped',elapsed_ms:null,interrupted:true};
 Object.assign(stopped.diagnostics,{crossingIntervalMs:null,finishTimingMethod:null});
 attach(trials[3],stopped);trials[3].referenceSeconds=9;
 trials[4].outcome='failed-no-export';
 const g=summarizeFieldTrials(trials,'ghost').distances[0];
 assert.equal(g.attempted,5);assert.equal(g.compared,2);assert.equal(g.unfinished,1);
 assert.equal(g.withoutReference,1);assert.equal(g.unconfirmedFinishRate,.4);assert.equal(g.unevaluableRate,.6);
 assert.deepEqual(g.stopReasons,{finish:3,'stopped-unspecified':1});
 assert.equal(g.withObservationGapErrors.meanAbsoluteErrorSeconds,3);
 assert.equal(g.withoutObservationGapErrors.meanAbsoluteErrorSeconds,1);
});
test('Ghost rejects mismatched or insufficient timing evidence rather than treating missing diagnostics as zero',()=>{
 for(const patch of [
  {raw_location_included:true},{target_distance_m:75},{elapsed_ms:0},{elapsed_ms:10000.5},
  {gps_accepted:2},{run_state:'stopped'},{observed_distance_m:49},{diagnostics:null},
  {diagnostics:{observationMs:11000,crossingIntervalMs:1000,finishTimingMethod:'interpolated'}},
  {schema:'runnit-gps-field-v1'},{user_id:'private'}
 ]){
  const trials=ghostPlan();attach(trials[0],{...ghostReport(50),...patch});
  assert.throws(()=>summarizeFieldTrials(trials,'ghost'));
 }
 for(const ref of [undefined,0,-1,181,'10']){
  const trials=ghostPlan();attach(trials[0],ghostReport(50));trials[0].referenceSeconds=ref;
  assert.throws(()=>summarizeFieldTrials(trials,'ghost'));
 }
 assert.equal(summarizeFieldTrials(ghostPlan(),'duel').scope,'experimental-duel-web-gps-only');
 const mixed=ghostPlan();attach(mixed[0],ghostReport(50));assert.throws(()=>summarizeFieldTrials(mixed,'duel'));
});

function duelReport(distance,duration=10) {
 return {schema:'runnit-duel-diagnostic-v1',raw_location_included:false,source:'device-gps',eligibility:'not-eligible',
  targetMeters:distance,observedDistanceMeters:distance+3,durationSeconds:duration,acceptedSamples:12,rejectedSamples:0,
  maxSpeedMps:8,finished:true,observationMs:duration*1000+1000,crossingIntervalMs:1000,gpsObservationGapCount:0,
  gpsLongestObservationGapMs:null,finishTimingMethod:'interpolated',recoveryEpisodes:0};
}
for(const mode of ['browser','ghost','duel']){
 test(mode+' only accepts GPS crossing brackets and speeds in the live evaluator range',()=>{
  const rows=createFieldTrialPlan(mode);
  const report=mode==='browser'?finished(60):mode==='ghost'?ghostReport(60):duelReport(60);
  attach(rows[10],report);
  const timing=mode==='ghost'?report.diagnostics:report;
  const speed=mode==='ghost'?'max_speed_mps':'maxSpeedMps';
  report[speed]=12;
  for(const ms of [200,200.125,3000]){
   timing.crossingIntervalMs=ms;
   assert.equal(summarizeFieldTrials(rows,mode).distances[1].finished,1);
  }
  for(const ms of [1,199.999,3000.001,'200']){
   timing.crossingIntervalMs=ms;
   assert.throws(()=>summarizeFieldTrials(rows,mode),/Inconsistent finish timing/);
  }
  timing.crossingIntervalMs=1000;
  report[speed]=12.0001;
  assert.throws(()=>summarizeFieldTrials(rows,mode),/Invalid measurement aggregates/);
 });
}

test('a copied 60 m recording with an impossible crossing interval cannot count as a measured tie',()=>{
 const start=1700000000000;
 let duel=createDuelGpsMeasurement(60,start,syntheticPoint(0,start));
 for(let i=1;i<=11;i++){
  const stamp=start+i*1000;
  duel=advanceDuelGpsMeasurement(duel,syntheticPoint(i*6.1,stamp),stamp);
 }
 const a=createFieldTrialPlan('duel');
 attach(a[10],duelReferenceReport(duel));
 a[10].referenceSeconds=10;
 const b=structuredClone(a);
 assert.equal(compareDuelTrials(a,b).distances[1].identicalReports,1);
 b[10].report.crossingIntervalMs=1;
 assert.throws(()=>compareDuelTrials(a,b),/Inconsistent finish timing/);
 assert.throws(()=>compareDuelTrials(b,a),/Inconsistent finish timing/);
});

test('duel reference mode keeps explicit recovery separate from silent GPS gaps and shares all attempt accounting',()=>{
 const trials=ghostPlan();
 attach(trials[0],duelReport(50,9));trials[0].referenceSeconds=10;
 attach(trials[1],{...duelReport(50,13),recoveryEpisodes:1,finishTimingMethod:'observed-after-gap',crossingIntervalMs:null});trials[1].referenceSeconds=10;
 attach(trials[2],{...duelReport(50,12),gpsObservationGapCount:1,gpsLongestObservationGapMs:4000,finishTimingMethod:'observed-after-gap',crossingIntervalMs:null});trials[2].referenceSeconds=10;
 attach(trials[3],duelReport(50));
 trials[4].outcome='failed-no-export';
 const result=summarizeFieldTrials(trials,'duel');
 const g=result.distances[0];
 assert.equal(result.scope,'experimental-duel-web-gps-only');
 assert.equal(result.acceptance,'not-assessed');
 assert.equal(g.attempted,5);assert.equal(g.compared,3);assert.equal(g.withoutReference,1);
 assert.equal(g.withObservationGap,1);assert.equal(g.withExplicitRecovery,1);
 assert.equal(g.observedAfterGap,2);assert.equal(g.medianAbsoluteErrorSeconds,2);
 assert.equal(g.withExplicitRecoveryErrors.meanAbsoluteErrorSeconds,3);
 assert.equal(g.withoutExplicitRecoveryErrors.meanAbsoluteErrorSeconds,1.5);
 assert.equal(g.withoutObservationGapErrors.compared,2);
 assert.equal(g.unconfirmedFinishRate,.2);assert.equal(g.unevaluableRate,.4);
 assert.throws(()=>summarizeFieldTrials(trials,'ghost'));
});
test('duel reference mode rejects absent recovery evidence, wrong mode, unfinished or private fields',()=>{
 for(const patch of [
  {finishTimingMethod:'observed-after-gap',crossingIntervalMs:null},{recoveryEpisodes:-1},
  {recoveryEpisodes:undefined},{finished:false},{durationSeconds:null},{targetMeters:75},
  {user_id:'private'},{raw_location_included:true},{schema:'runnit-ghost-diagnostic-v1'},
  {eligibility:'verified'}
 ]){
  const trials=ghostPlan();attach(trials[0],{...duelReport(50),...patch});
  assert.throws(()=>summarizeFieldTrials(trials,'duel'));
 }
});

const referencePerformance=(steps=30)=>({steps,
 speedInterval:{startOffsetMs:1000,endOffsetMs:2000,valueMps:7},
 accelerationInterval:{startOffsetMs:1000,middleOffsetMs:2000,endOffsetMs:3000,valueMps2:2}});
function webMotion(samples=100,duration=10000,steps=30){
 return Array.from({length:samples},(_,i)=>{
  const t_ms=(i+1)*duration/samples;
  const az=Number((5+4*Math.sin(2*Math.PI*3*t_ms/1000)).toFixed(2));
  return {t_ms,ax:0,ay:0,az,magnitude:az,steps:Math.floor(steps*t_ms/duration)};
 });
}
function performanceReport(mode,patch={}){
 const evidence={stepCounterVersion:'live-peak-sprint-v1',peakSpeedInterval:{startOffsetMs:1000,endOffsetMs:2000},
  peakAccelerationInterval:{startOffsetMs:1000,middleOffsetMs:2000,endOffsetMs:3000},maxAccelMps2:0};
 if(mode==='ghost'){
  const r=ghostReport(50);
  r.motion=webMotion();
  Object.assign(r.diagnostics,evidence,{motionTraceTruncated:false},patch);
  return r;
 }
 return {...duelReport(50),performance:{...evidence,stepsCount:30,motionSamples:100,motionGapCount:0,motionEvidence:'uncertain',...patch}};
}
test('both race modes compare independent step counts and exactly matched GPS support windows, including observed zero',()=>{
 for(const mode of ['ghost','duel']){
  const trials=ghostPlan();
  attach(trials[0],performanceReport(mode));trials[0].referencePerformance=referencePerformance(32);
  const zero=performanceReport(mode);
  if(mode==='ghost'){zero.steps_count=0;zero.motion=webMotion(100,10000,0);}else zero.performance.stepsCount=0;
  attach(trials[1],zero);trials[1].referencePerformance=referencePerformance(0);
  trials[2].outcome='failed-no-export';trials[2].referencePerformance=referencePerformance();
  const p=summarizeFieldTrials(trials,mode).distances[0].performance;
  assert.equal(p.steps.providedReferences,3);assert.equal(p.steps.compared,2);
  assert.equal(p.steps.meanSignedErrorSteps,-1);assert.equal(p.steps.medianAbsoluteErrorSteps,1);
  assert.equal(p.steps.unevaluableRate,1/3);
  assert.equal(p.speedInterval.meanAbsoluteErrorMps,1);
  assert.equal(p.accelerationInterval.meanSignedErrorMps2,-2);
 }
});
test('legacy, missing motion, absent acceleration and unmatched or out-of-race support windows are not zero errors',()=>{
 for(const mode of ['ghost','duel']){
  const trials=ghostPlan(),r=performanceReport(mode,{maxAccelMps2:null});
  if(mode==='ghost')r.motion_samples=0;else {r.performance.motionSamples=0;r.performance.motionEvidence='incomplete';}
  attach(trials[0],r);trials[0].referencePerformance=referencePerformance();
  const outside=performanceReport(mode,{peakSpeedInterval:{startOffsetMs:9000,endOffsetMs:11000}});
  attach(trials[1],outside);trials[1].referencePerformance={...referencePerformance(),speedInterval:{startOffsetMs:9000,endOffsetMs:11000,valueMps:8}};
  // The legacy report must represent a separate GPS observation.
  attach(trials[2],mode==='ghost'?ghostReport(50):{...duelReport(50),acceptedSamples:13});trials[2].referencePerformance=referencePerformance();
  const g=summarizeFieldTrials(trials,mode).distances[0].performance;
  assert.equal(g.steps.compared,1);assert.equal(g.speedInterval.compared,1);assert.equal(g.accelerationInterval.compared,1);
  const mismatch=ghostPlan();attach(mismatch[0],performanceReport(mode));
  mismatch[0].referencePerformance={...referencePerformance(),speedInterval:{startOffsetMs:1000,endOffsetMs:2100,valueMps:8}};
  assert.equal(summarizeFieldTrials(mismatch,mode).distances[0].performance.speedInterval.compared,0);
 }
});
test('performance reference input is opt-in, rejects malformed intervals and does not change legacy statistics',()=>{
 for(const mode of ['ghost','duel']){
  assert.equal('performance' in summarizeFieldTrials(ghostPlan(),mode).distances[0],false);
  for(const patch of [{steps:-1},{steps:2.5},{speedInterval:{startOffsetMs:1000,endOffsetMs:1000,valueMps:7}},{accelerationInterval:{startOffsetMs:1,middleOffsetMs:2,endOffsetMs:3,valueMps2:-1}},{steps:null,private:'x'}]){
   const trials=ghostPlan();attach(trials[0],performanceReport(mode));trials[0].referencePerformance={...referencePerformance(),...patch};
   assert.throws(()=>summarizeFieldTrials(trials,mode));
  }
  const trials=ghostPlan();trials[0].referencePerformance=referencePerformance();
  assert.throws(()=>summarizeFieldTrials(trials,mode));
 }
});

test('duel reference support ending at the reported millisecond finish is not lost to binary rounding',()=>{
 const trials=ghostPlan(),ms=4004;
 const report=performanceReport('duel',{peakSpeedInterval:{startOffsetMs:1000,endOffsetMs:ms}});
 report.durationSeconds=ms/1000;
 attach(trials[0],report);
 trials[0].referencePerformance={steps:null,speedInterval:{startOffsetMs:1000,endOffsetMs:ms,valueMps:7},accelerationInterval:null};
 assert.equal(summarizeFieldTrials(trials,'duel').distances[0].performance.speedInterval.compared,1);
});

test('duel timing accepts exported milliseconds and preserves finer external references in both readers',()=>{
 const a=createFieldTrialPlan('duel'),b=createFieldTrialPlan('duel');
 const start=1700000000000;
 let duel=createDuelGpsMeasurement(60,start,syntheticPoint(0,start));
 for(let i=1;i<=10;i++){
  const stamp=start+1001*i;
  duel=advanceDuelGpsMeasurement(duel,syntheticPoint(i*7.5,stamp),stamp);
 }
 const exported=JSON.parse(JSON.stringify(duelReferenceReport(duel)));
 assert.equal(exported.durationSeconds,8.008);
 assert.ok(!Number.isInteger(exported.durationSeconds*1000));
 attach(a[10],exported);a[10].referenceSeconds=8.0081;
 attach(b[10],duelReport(60,8.008));b[10].referenceSeconds=8.0084;
 assert.equal(summarizeFieldTrials(a,'duel').distances[1].meanSignedErrorSeconds,8.008-8.0081);
 const pair=compareDuelTrials(a,b).distances[1].continuous;
 assert.equal(pair.deviceTieOnly,1);
 assert.equal(pair.maxAbsoluteGapErrorMs,0.3);
 for(const durationSeconds of [8.0081,8.0079,0.0004]){
  a[10].report.durationSeconds=durationSeconds;
  assert.throws(()=>summarizeFieldTrials(a,'duel'),/millisecond precision/);
  assert.throws(()=>compareDuelTrials(b,a),/millisecond precision/);
 }
});

test('current browser peak diagnostic additions remain compatible with historical minimal reports',()=>{
 const trials=plan();
 const basic=finished(50);
 const current={...basic,
  peakSpeedInterval:{startOffsetMs:1000,endOffsetMs:2000,durationMs:1000,startAccuracyM:3,endAccuracyM:4},
  peakSpeedPositionContext:{segmentDistanceM:8,combinedReportedAccuracyM:7,reportedAccuracyRateMps:7,
    nominalAccuracyRegionsOverlap:false,neighboringIntervals:{before:null,after:{durationMs:1000,speedMps:5}}},
  maxAccelMps2:0,
  peakAccelerationInterval:{startOffsetMs:1000,middleOffsetMs:2000,endOffsetMs:3000,previousSpeedMps:8,currentSpeedMps:8}};
 attach(trials[0],basic);attach(trials[1],current);
 // Each projection remains valid by itself. Shared evidence alone is ambiguous.
 for(const report of [basic,current]){
  const single=plan();attach(single[0],report);
  assert.equal(summarizeFieldTrials(single).distances[0].compared,1);
 }
 assert.equal(summarizeFieldTrials(trials).distances[0].identicalReports,2);
 for(const patch of [
  {peakSpeedInterval:{...current.peakSpeedInterval,latitude:0}},
  {peakSpeedPositionContext:{...current.peakSpeedPositionContext,neighboringIntervals:{before:{durationMs:1000,speedMps:5,longitude:0},after:null}}},
  {maxAccelMps2:-1},{peakAccelerationInterval:{...current.peakAccelerationInterval,middleOffsetMs:3000}},
  {unknownDiagnostic:0}
 ]){
  attach(trials[1],{...current,...patch});
  assert.throws(()=>summarizeFieldTrials(trials));
 }
 attach(trials[1],{...basic,peakSpeedInterval:null,peakSpeedPositionContext:null,maxAccelMps2:null,peakAccelerationInterval:null});
 assert.equal(summarizeFieldTrials(trials).distances[0].identicalReports,2);
 trials[1].report.acceptedSamples++;
 assert.equal(summarizeFieldTrials(trials).distances[0].compared,2);
});
test('a short browser export cannot add a second sprint or resolve two different peak measurements',()=>{
 const trials=createFieldTrialPlan('browser');
 for(const i of [0,10,20]){
  const m=trials[i].distanceMeters, seconds=m/5;
  attach(trials[i],{...finished(m,seconds,seconds),maxAccelMps2:2});
  attach(trials[i+1],finished(m,seconds,seconds));
 }
 const result=summarizeFieldTrials(trials);
 assert.deepEqual(result.coverage,{planned:30,attempted:6,timedWithReference:0,withoutTimingComparison:6,notRun:24});
 for(const g of result.distances){
  assert.deepEqual([g.identicalReports,g.referencesWithoutReport,g.meanAbsoluteErrorSeconds],[2,2,null]);
 }
 assert.deepEqual(summarizeFieldTrials(trials.toReversed()),result);
 // Independent observations with the same time remain comparable.
 for(const i of [1,11,21])trials[i].report.maxAccelMps2=3;
 assert.equal(summarizeFieldTrials(trials).coverage.timedWithReference,6);
 // A third, shorter report with a corrected reference matches either 60 m finish.
 attach(trials[12],finished(60,12,12.25));
 const g=summarizeFieldTrials(trials).distances[1];
 assert.deepEqual([g.identicalReports,g.attempted,g.compared,g.referencesWithoutReport],[3,3,0,3]);
 assert.deepEqual(summarizeFieldTrials(trials.toReversed()).distances[1],g);
 trials[12].report.differenceSeconds=0;
 assert.throws(()=>summarizeFieldTrials(trials),/Inconsistent reference difference/);
});
test('all modes reject missing or earlier GPS observation at a claimed finish',()=>{
 for(const mode of ['browser','ghost','duel']){
  for(const observationMs of [null,9999]){
   const trials=mode==='browser'?plan():ghostPlan();
   const report=mode==='browser'?finished(50):mode==='ghost'?ghostReport(50):duelReport(50);
   if(mode==='ghost')report.diagnostics.observationMs=observationMs;else report.observationMs=observationMs;
   attach(trials[0],report);
   assert.throws(()=>summarizeFieldTrials(trials,mode),/Finish exceeds observed GPS time/);
  }
  const trials=mode==='browser'?plan():ghostPlan();
  const report=mode==='browser'?finished(50):mode==='ghost'?ghostReport(50):duelReport(50);
  if(mode==='ghost')report.diagnostics.observationMs=10000;else report.observationMs=10000;
  attach(trials[0],report);
  assert.equal(summarizeFieldTrials(trials,mode).distances[0].finished,1);
 }
});

function exportedObject(path,anchor,marker,bindings) {
 const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const start=source.indexOf(anchor);
 const from=source.indexOf(marker,start);
 const indent=source.slice(source.lastIndexOf('\n',from)+1,from);
 assert.match(indent,/^[ \t]*$/);
 const end=source.indexOf('\n'+indent+'};',from);
 assert.ok(start>=0&&from>start&&end>from);
 const expression=source.slice(from+marker.length-1,end)+'\n}';
 // Evaluate the actual screen's data projection, not a copied fixture or UI.
 return JSON.parse(JSON.stringify(new Function(...Object.keys(bindings),'return ('+expression+');')(...Object.values(bindings))));
}
function browserExport(state,referenceValue){
 const report=createExperimentalRunReport('device-gps',state);
 return exportedObject('src/screens/GpsFieldTestScreen.tsx','const downloadReport =','const exported = {',{
  report,skippedStale:0,stopReasonRef:{current:report.finished?'finish':'manual'},measurement:state,
  gpsFieldObservationMs,gpsGapDiagnostics,peakSpeedPositionContext,observedGpsAcceleration,
  comparison:compareWithReferenceSeconds(report,referenceValue),referenceValue,
 });
}
function ghostExport(state,native=null,recordedAt='local-test',motion,omitted=null){
 const finished=state.finishTimestampMs!==null;
 const trace=motion?.trace??[];
 const summary=ghostSummary(state,motion?.steps??0,trace.length,motion?.gaps??0,motion?'granted':'unavailable',false,finished);
 return exportedObject('src/screens/GhostRunScreen.tsx','const exportJson =','const report = {',{
  summary,state,terminal:{recordedAt},ghostTraceDiagnostics,ghostNativeDiagnostic,ghostRhythmDiagnostic,
  gpsTraceOmittedRef:{current:0},firstMotionOmittedMsRef:{current:omitted},motionTraceRef:{current:trace},
  nativeTerminal:{current:native},phaseRef:{current:finished?'finished':'stopped'},gpsTraceRef:{current:[]},
 });
}
test('the same screen capture exported before and after the native reply fills only one trial',()=>{
 const start=1700000000000;
 let duel=createDuelGpsMeasurement(50,start,syntheticPoint(0,start));
 for(let step=1;step<=11;step++){
   const stamp=start+step*1000;
   duel=advanceDuelGpsMeasurement(duel,syntheticPoint(step*5,stamp),stamp);
 }
 const state=duel.sprint;
 assert.notEqual(state.finishTimestampMs,null);
 const recordedAt=new Date(state.finishTimestampMs).toISOString();
 const first=ghostExport(state,{pending:true},recordedAt);
 const last=ghostExport(state,{pending:false,report:{status:'completed',elapsedMs:11000,
   sprint:{targetM:50,startOffsetMs:0,finishMs:10000,distanceM:50,accepted:10}}},recordedAt);
 assert.equal(first.native_diagnostic_pending,true);
 assert.equal(first.native_diagnostic,null);
 assert.equal(last.native_diagnostic_pending,false);
 assert.equal(last.native_diagnostic.sprint.finishMs,10000);
 const trials=ghostPlan();
 attach(trials[0],first);trials[0].referenceSeconds=10;
 attach(trials[1],last);trials[1].referenceSeconds=10;
 assert.throws(()=>summarizeFieldTrials(trials,'ghost'),{message:'Repeated Ghost capture'});
});
test('real screen export projections and duel helper are accepted for all distances, including silent GPS gaps',()=>{
 const start=1700000000000;
 const manifests={browser:plan(),ghost:ghostPlan(),duel:ghostPlan()};
 for(const [index,target] of [50,60,100].entries()){
  for(const [offset,gap] of [false,true].entries()){
   let duel=createDuelGpsMeasurement(target,start,syntheticPoint(0,start));
   let time=0;
   const add=(m,dt=1000)=>{
    time+=dt;
    duel=advanceDuelGpsMeasurement(duel,syntheticPoint(m,start+time),start+time);
   };
   add(5);add(14);add(20);
   for(let m=25;m<target-1;m+=5)add(m);
   add(target-1);add(target+1,gap?4000:1000);add(target+5);
   const state=duel.sprint;
   assert.notEqual(state.finishTimestampMs,null);
   const reference=(state.finishTimestampMs-start)/1000+1;
   const slot=index*10+offset;
   attach(manifests.browser[slot],browserExport(state,reference));
   attach(manifests.ghost[slot],ghostExport(state));
   attach(manifests.duel[slot],JSON.parse(JSON.stringify(duelReferenceReport(duel))));
   for(const mode of ['ghost','duel'])manifests[mode][slot].referenceSeconds=reference;
  }
 }
 for(const mode of ['browser','ghost','duel']){
  const result=summarizeFieldTrials(manifests[mode],mode);
  for(const group of result.distances){
   assert.equal(group.compared,2);assert.equal(group.finished,2);
   assert.equal(group.interpolated,1);assert.equal(group.observedAfterGap,1);
   assert.equal(group.withObservationGap,1);assert.equal(group.meanAbsoluteErrorSeconds,1);
  }
  assert.equal(result.acceptance,'not-assessed');
 }
});
test('real stopped browser and Ghost export projections retain missing observations without a false finish',()=>{
 const state=createDuelGpsMeasurement(50,1700000000000,null).sprint;
 for(const mode of ['browser','ghost']){
  const trials=mode==='browser'?plan():ghostPlan();
  attach(trials[0],mode==='browser'?browserExport(state,null):ghostExport(state));
  const result=summarizeFieldTrials(trials,mode).distances[0];
  assert.equal(result.attempted,1);assert.equal(result.unfinished,1);
  assert.equal(result.compared,0);assert.equal(result.unconfirmedFinishRate,1);
 }
});

test('plan generator produces empty valid independent slots for every mode and supported series size',()=>{
 for(const mode of ['browser','ghost','duel']){
  for(const counts of [[10,10,10],[11,12,13],[10,10,30]]){
   const trials=createFieldTrialPlan(mode,counts);
   assert.equal(trials.length,counts.reduce((a,b)=>a+b,0));
   assert.deepEqual(trials.map(t=>t.id),Array.from({length:trials.length},(_,i)=>'T'+String(i+1).padStart(2,'0')));
   assert.ok(trials.every(t=>t.outcome==='not-run'&&t.report===null));
   const summary=summarizeFieldTrials(trials,mode);
   assert.deepEqual(summary.distances.map(g=>g.planned),counts);
   assert.ok(summary.distances.every(g=>g.attempted===0&&g.notRun===g.planned&&g.unevaluableRate===null));
   assert.equal(summary.acceptance,'not-assessed');
   if(mode!=='browser'){
    assert.ok(trials.every(t=>t.referenceSeconds===null&&t.referencePerformance===null));
    trials[0].referencePerformance={steps:1};
    assert.equal(trials[1].referencePerformance,null);
   }
  }
 }
 assert.equal(createFieldTrialPlan().length,30);
 for(const counts of [[9,11,10],[10,10,31],[10,10],[10,10,10.5],[10,10,'10'],[10,10,,],null]){
  assert.throws(()=>createFieldTrialPlan('ghost',counts));
 }
 assert.throws(()=>createFieldTrialPlan('native'));
});
test('invalid exports and missing exports remain distinct unsuccessful comparisons in every mode',()=>{
 for(const mode of ['browser','ghost','duel']){
  const trials=createFieldTrialPlan(mode);
  const report=mode==='browser'?finished(50):mode==='ghost'?ghostReport(50):duelReport(50);
  attach(trials[0],report);
  trials[1].outcome='failed-invalid-export';
  trials[2].outcome='failed-no-export';
  if(mode!=='browser'){
   trials[0].referenceSeconds=9;
   trials[1].referenceSeconds=8;
   trials[2].referenceSeconds=9;
   trials[1].referencePerformance=referencePerformance(40);
  }
  const g=summarizeFieldTrials(trials,mode).distances[0];
  assert.equal(g.planned,10);assert.equal(g.attempted,3);assert.equal(g.notRun,7);
  assert.equal(g.finished,1);assert.equal(g.noExport,1);assert.equal(g.invalidExport,1);
  assert.equal(g.referencesWithoutReport,mode==='browser'?0:2);
  assert.equal(g.compared,1);assert.equal(g.unconfirmedFinishRate,2/3);
  assert.equal(g.unevaluableRate,2/3);assert.deepEqual(g.stopReasons,{finish:1});
  if(mode!=='browser'){
   assert.equal(g.performance.steps.providedReferences,1);
   assert.equal(g.performance.steps.compared,0);
  }
  for(const outcome of ['failed-invalid-export','failed-no-export']){
   trials[1].outcome=outcome;trials[1].report={...report,latitude:42};
   assert.throws(()=>summarizeFieldTrials(trials,mode));
  }
 }
});
test('invalid exports are never auto-downgraded and unrun slots cannot carry external observations',()=>{
 for(const mode of ['ghost','duel']){
  const trials=createFieldTrialPlan(mode);
  trials[0].referenceSeconds=9;
  assert.throws(()=>summarizeFieldTrials(trials,mode),/reference for unrun trial/);
  trials[0].referenceSeconds=null;
  trials[0].referencePerformance=referencePerformance();
  assert.throws(()=>summarizeFieldTrials(trials,mode),/performance reference for unrun trial/);
  trials[0].referencePerformance=null;
  trials[0].outcome='failed-invalid-export';
  for(const ref of [0,-1,'9',181,undefined]){
   trials[0].referenceSeconds=ref;
   assert.throws(()=>summarizeFieldTrials(trials,mode));
  }
  trials[0].referenceSeconds=null;
  attach(trials[0],{schema:'wrong'});
  assert.throws(()=>summarizeFieldTrials(trials,mode));
 }
});

test('duel field reader accepts optional peak context and retains old exports',()=>{
 const context={segmentDistanceM:8,combinedReportedAccuracyM:7,reportedAccuracyRateMps:7,
  nominalAccuracyRegionsOverlap:false,neighboringIntervals:{before:null,after:{durationMs:1000,speedMps:5}}};
 for(const value of [undefined,null,context]){
  const trials=ghostPlan();
  const report=performanceReport('duel');
  if(value!==undefined)report.performance.peakSpeedPositionContext=value;
  attach(trials[0],report);
  assert.equal(summarizeFieldTrials(trials,'duel').distances[0].finished,1);
 }
 for(const value of [{...context,latitude:0},{...context,reportedAccuracyRateMps:-1},
  {...context,neighboringIntervals:{before:null,after:{durationMs:1000,speedMps:5,longitude:0}}},
  {...context,neighboringIntervals:{before:null,after:{durationMs:0,speedMps:5}}}]){
  const trials=ghostPlan();
  attach(trials[0],performanceReport('duel',{peakSpeedPositionContext:value}));
  assert.throws(()=>summarizeFieldTrials(trials,'duel'),/Invalid duel performance evidence/);
 }
});

function nativeOrientationTrace(){
 const row={t_ms:0,ax:3,ay:4,az:0,magnitude:5,gravity_mps2:[0,0,-9.80665],
  rotation_rate_rad_s:[0.1,0.2,0.3],attitude_matrix:[1,0,0,0,1,0,0,0,1],attitude_t_ms:0};
 return {schema:'runnit-native-orientation-v1',attitude_frame:'reference-to-device-v1',time_origin:'native_arm',
  diagnostic_only:true,reference_frame:'xArbitraryZVertical',duration_ms:12000,retained_samples:3,
  missing_orientation_samples:1,truncated:false,motion:[row,{...row,t_ms:12000,attitude_t_ms:12000}]};
}
test('Ghost orientation is optional and cannot change Web timing or performance comparisons',()=>{
 for(const distance of [50,60,100]){
  const slot=[50,60,100].indexOf(distance)*10;
  const trials=ghostPlan(),report=performanceReport('ghost');
  report.target_distance_m=distance;report.observed_distance_m=distance+3;
  attach(trials[slot],report);trials[slot].referenceSeconds=9;
  trials[slot].referencePerformance=referencePerformance(32);
  const baseline=summarizeFieldTrials(trials,'ghost');
  const trace=nativeOrientationTrace();
  for(const value of [null,trace,{...trace,reference_frame:'xTrueNorthZVertical',truncated:true},
    {...trace,duration_ms:0,retained_samples:0,missing_orientation_samples:0,motion:[]},
    {...trace,retained_samples:3000,missing_orientation_samples:3000,motion:[]}]){
   report.native_orientation_trace=value;
   const result=summarizeFieldTrials(trials,'ghost');
   assert.deepEqual(result,baseline);
   assert.doesNotMatch(JSON.stringify(result),/attitude_matrix|native_orientation_trace|native_arm/);
  }
  report.native_orientation_trace=null;report.native_diagnostic_pending=true;
  assert.deepEqual(summarizeFieldTrials(trials,'ghost'),baseline);
  delete report.native_orientation_trace;
  assert.deepEqual(summarizeFieldTrials(trials,'ghost'),baseline);
 }
});
test('Ghost orientation rejects unknown/private fields and malformed producer schema',()=>{
 const trace=nativeOrientationTrace(),row=trace.motion[0];
 const trials=ghostPlan(),report=ghostReport(50);attach(trials[0],report);
 for(const value of [undefined,[],false,{}, {...trace,latitude:0},{...trace,runId:'private'},
  {...trace,schema:'future'},{...trace,time_origin:'web_go'},{...trace,attitude_frame:'device-to-reference'},
  {...trace,diagnostic_only:false},{...trace,reference_frame:'unknown'},{...trace,duration_ms:30001},
  {...trace,duration_ms:-1},{...trace,retained_samples:3001,missing_orientation_samples:2999},
  {...trace,missing_orientation_samples:0},{...trace,truncated:0},
  {...trace,motion:[row,row]},{...trace,motion:[trace.motion[1],row]},
  ...[{latitude:0},{device_id:'private'},{t_ms:-1},{attitude_t_ms:1},{ax:Infinity},{magnitude:200},
    {gravity_mps2:[0,0]},{rotation_rate_rad_s:[0,0,NaN]},{attitude_matrix:[1,0,0,0,1,0,0,0,'1']},
    {attitude_matrix:[1,0,0,0,1,0,0,0,1,0]}].map(patch=>({...trace,motion:[{...row,...patch},trace.motion[1]]})),
  {...trace,motion:[row,{...trace.motion[1],t_ms:12001,attitude_t_ms:12001}]}]){
   report.native_orientation_trace=value;
   assert.throws(()=>summarizeFieldTrials(trials,'ghost'),/Invalid native orientation trace/);
 }
 report.native_orientation_trace=trace;report.native_diagnostic_pending=true;
 assert.throws(()=>summarizeFieldTrials(trials,'ghost'),/Invalid native orientation trace/);
 report.native_diagnostic_pending=false;report.latitude=0;
 assert.throws(()=>summarizeFieldTrials(trials,'ghost'),/Incompatible Ghost report/);
 for(const mode of ['browser','duel']){
  const other=mode==='browser'?plan():ghostPlan();
  attach(other[0],{...(mode==='browser'?finished(50):duelReport(50)),native_orientation_trace:trace});
  assert.throws(()=>summarizeFieldTrials(other,mode));
 }
});
test('stopped Ghost trace stays diagnostic and does not create a finish',()=>{
 const trials=ghostPlan(),report=ghostReport(50);
 Object.assign(report,{run_state:'stopped',elapsed_ms:null});
 Object.assign(report.diagnostics,{finishTimingMethod:null,crossingIntervalMs:null});
 attach(trials[0],report);
 const baseline=summarizeFieldTrials(trials,'ghost');
 report.native_orientation_trace=nativeOrientationTrace();
 assert.deepEqual(summarizeFieldTrials(trials,'ghost'),baseline);
 assert.equal(baseline.distances[0].unfinished,1);
});

test('optional rhythm aggregate is validated but never enters acceptance statistics',()=>{
 for(const mode of ['ghost','duel']){
  const trials=ghostPlan(),report=mode==='ghost'?ghostReport(50):duelReport(50);
  attach(trials[0],report);
  const baseline=summarizeFieldTrials(trials,mode);
  const r=ghostRhythmDiagnostic([],null,null,false,0);
  report.rhythm_diagnostic=r;
  assert.deepEqual(summarizeFieldTrials(trials,mode),baseline);
  for(const bad of [{...r,userId:'private'},{...r,diagnosticOnly:false},{...r,timeOrigin:'native_arm'},{...r,candidateCount:0},null]){
    report.rhythm_diagnostic=bad;
    assert.throws(()=>summarizeFieldTrials(trials,mode),/Invalid rhythm diagnostic/);
  }
 }
});

test('opt-in rhythm comparison pairs only matched reference counts on the same captured finish prefix',()=>{
 for(const mode of ['ghost','duel']){
  const trials=ghostPlan();
  const make=(c,patch={})=>({...performanceReport(mode),rhythm_diagnostic:{
    version:'v8-rhythm-diagnostic-v1',diagnosticOnly:true,timeOrigin:'web_go',
    status:'observed-prefix',reason:null,candidateCount:c,harmonicCandidateCount:0,
    sampleCount:100,gapCount:0,minFrequencyHz:c?1.5:null,maxFrequencyHz:c?1.5:null,...patch}});
  const ref=(i,steps)=>{trials[i].referencePerformance={steps,speedInterval:null,accelerationInterval:null};};
  attach(trials[0],make(31));ref(0,32); // legacy -2, rhythm -1
  attach(trials[1],make(33));ref(1,30); // legacy 0, rhythm +3
  attach(trials[2],make(34));ref(2,32); // absolute tie, opposite sign
  const legacy=performanceReport(mode);
  if(mode==='duel')legacy.acceptedSamples=13; // distinct from the rhythm-enabled captures
  attach(trials[3],legacy);ref(3,30); // legacy only
  attach(trials[4],make(29,{sampleCount:99}));ref(4,30); // mismatched capture
  attach(trials[5],make(29,{status:'partial',gapCount:1}));ref(5,30);
  const old=make(29);
  if(mode==='ghost')old.diagnostics.stepCounterVersion='older';else old.performance.stepCounterVersion='older';
  attach(trials[6],old);ref(6,30); // rhythm only, not a paired improvement
  trials[7].outcome='failed-no-export';ref(7,30);
  trials[8].outcome='failed-invalid-export';ref(8,30);
  attach(trials[9],make(20)); // no independent reference
  const baseline=summarizeFieldTrials(trials,mode);
  const result=summarizeFieldTrials(trials,mode,true);
  const {rhythmComparison:r,...same}=result.distances[0];
  assert.deepEqual(same,baseline.distances[0]);assert.equal(result.acceptance,'not-assessed');
  assert.equal(r.diagnosticOnly,true);assert.equal(r.providedReferences,9);
  assert.equal(r.paired,3);assert.equal(r.legacyOnly,3);assert.equal(r.rhythmOnly,1);assert.equal(r.neither,2);
  assert.equal(r.withoutStepReference,1);assert.equal(r.better,1);assert.equal(r.equal,1);assert.equal(r.worse,1);
  assert.equal(r.legacy.meanAbsoluteErrorSteps,4/3);
  assert.equal(r.rhythm.meanAbsoluteErrorSteps,2);
  assert.equal(r.legacy.meanSignedErrorSteps,-4/3);
  assert.equal(r.rhythm.meanSignedErrorSteps,4/3);
  assert.equal(r.pairedUnevaluableRate,.7);
  assert.equal(result.distances[1].rhythmComparison.pairedUnevaluableRate,null);
  assert.equal(result.distances[1].rhythmComparison.legacy.meanAbsoluteErrorSteps,null);
  assert.equal(Object.hasOwn(baseline.distances[0],'rhythmComparison'),false);
 }
});
test('paired comparison treats observed zero as data and unfinished or missing captures as unavailable',()=>{
 const trials=ghostPlan(),r=performanceReport('ghost');
 r.motion=webMotion(100,10000,0);
 r.steps_count=0;r.rhythm_diagnostic={version:'v8-rhythm-diagnostic-v1',diagnosticOnly:true,timeOrigin:'web_go',
  status:'observed-prefix',reason:null,candidateCount:0,harmonicCandidateCount:0,sampleCount:100,
  gapCount:0,minFrequencyHz:null,maxFrequencyHz:null};
 attach(trials[0],r);trials[0].referencePerformance={steps:0,speedInterval:null,accelerationInterval:null};
 const stopped={...r,run_state:'stopped',elapsed_ms:null,diagnostics:{...r.diagnostics,
  crossingIntervalMs:null,finishTimingMethod:null}};
 attach(trials[1],stopped);trials[1].referencePerformance={steps:0,speedInterval:null,accelerationInterval:null};
 const out=summarizeFieldTrials(trials,'ghost',true).distances[0].rhythmComparison;
 assert.equal(out.paired,1);assert.equal(out.equal,1);assert.equal(out.neither,1);
 assert.equal(out.legacy.meanAbsoluteErrorSteps,0);assert.equal(out.rhythm.meanAbsoluteErrorSteps,0);
 assert.throws(()=>summarizeFieldTrials(plan(),'browser',true),/Rhythm comparison requires/);
 assert.throws(()=>summarizeFieldTrials(trials,'ghost','true'),/Rhythm comparison requires/);
});

test('current trial plans and archived records stay distinct in every measurement mode',()=>{
 for(const mode of ['browser','ghost','duel']){
  for(const middle of [60,75]){
   const trials=createFieldTrialPlan(mode)
   assert.deepEqual([...new Set(trials.map(t=>t.distanceMeters))],[50,60,100])
   for(const t of trials)if(t.distanceMeters===60)t.distanceMeters=middle
   attach(trials[10],mode==='browser'?finished(middle,12,11):mode==='ghost'?ghostReport(middle,12000):duelReport(middle,12))
   if(mode!=='browser')trials[10].referenceSeconds=11
   trials[11].outcome='failed-no-export'
   const result=summarizeFieldTrials(trials,mode)
   assert.equal(result.distanceSet,middle===60?'active-50-60-100':'archive-50-75-100')
   assert.equal(result.acceptance,'not-assessed')
   assert.deepEqual(result.coverage,{planned:30,attempted:2,timedWithReference:1,withoutTimingComparison:1,notRun:28})
   assert.equal(result.distances[1].distance,middle)
   assert.equal(result.distances[1].compared,1)
   trials[11].distanceMeters=middle===60?75:60
   assert.throws(()=>summarizeFieldTrials(trials,mode),/Invalid trial distance/)
  }
 }
});

test('interrupted Ghost finishes cannot contribute timing or performance references',()=>{
 const trials=ghostPlan(),first=trials[0];
 attach(first,{...performanceReport('ghost'),interrupted:true});
 for(const rhythm of [false,true]){
  first.referenceSeconds=null;
  delete first.referencePerformance;
  assert.throws(()=>summarizeFieldTrials(trials,'ghost',rhythm),/Invalid Ghost finish status/);
  first.referenceSeconds=10;
  first.referencePerformance=referencePerformance(30);
  assert.throws(()=>summarizeFieldTrials(trials,'ghost',rhythm),/Invalid Ghost finish status/);
 }
 first.outcome='failed-invalid-export';
 first.report=null;
 for(const [i,interrupted] of [true,false].entries()){
  const stopped={...ghostReport(50),run_state:'stopped',interrupted,elapsed_ms:null};
  Object.assign(stopped.diagnostics,{crossingIntervalMs:null,finishTimingMethod:null});
  attach(trials[i+1],stopped);
 }
 const g=summarizeFieldTrials(trials,'ghost',true).distances[0];
 assert.equal(g.attempted,3);
 assert.equal(g.unfinished,2);
 assert.equal(g.invalidExport,1);
 assert.equal(g.compared,0);
 assert.equal(g.performance.steps.compared,0);
 assert.equal(g.rhythmComparison.neither,1);
});

test('rhythm cannot restore missing motion evidence from a contradictory aggregate',()=>{
 for(const mode of ['ghost','duel']){
  const trials=ghostPlan();
  const cases=mode==='ghost'?[r=>r.motion_gaps=1,r=>r.motion_permission='denied',
     r=>r.diagnostics.motionTraceTruncated=true]:
    [r=>r.performance.motionGapCount=1,r=>r.performance.motionEvidence='incomplete'];
  for(const [i,alter] of cases.entries()){
   const report=performanceReport(mode);
   report.rhythm_diagnostic={version:'v8-rhythm-diagnostic-v1',diagnosticOnly:true,timeOrigin:'web_go',
    status:'observed-prefix',reason:null,candidateCount:30,harmonicCandidateCount:0,
    sampleCount:100,gapCount:0,minFrequencyHz:1.5,maxFrequencyHz:1.5};
   alter(report);
   attach(trials[i],report);
   trials[i].referenceSeconds=10;
   trials[i].referencePerformance=referencePerformance(30);
  }
  const g=summarizeFieldTrials(trials,mode,true).distances[0];
  assert.equal(g.compared,cases.length);
  assert.equal(g.rhythmComparison.neither,cases.length);
  assert.equal(g.rhythmComparison.rhythmOnly,0);
  assert.equal(g.performance.speedInterval.compared,cases.length);
 }
});

test('screen export pairs the retained Web finish prefix and ignores only omissions after the finish',()=>{
 const start=1700000000000;
 let duel=createDuelGpsMeasurement(50,start,syntheticPoint(0,start));
 for(let i=1;i<=11;i++){
  const stamp=start+i*1000;
  duel=advanceDuelGpsMeasurement(duel,syntheticPoint(i*5,stamp),stamp);
 }
 const state=duel.sprint,cutoff=state.finishTimestampMs-start;
 const samples=webMotion(550,11000,33);
 const peaks=Array.from({length:33},(_,i)=>start+(i+1)*1000/3);
 for(const omitted of [null,cutoff+1,cutoff]){
  const capture=ghostFinishMotion(samples,peaks,start,state.finishTimestampMs,omitted);
  const report=ghostExport(state,null,new Date(start+11000).toISOString(),capture,omitted);
  assert.ok(report.motion_samples>0&&report.motion_samples<samples.length);
  assert.equal(report.motion_samples,report.motion.length);
  assert.ok(report.motion.at(-1).t_ms<=cutoff);
  const truncated=omitted===cutoff;
  assert.equal(report.diagnostics.motionTraceTruncated,truncated);
  const trials=ghostPlan();
  attach(trials[0],report);
  trials[0].referenceSeconds=10;
  trials[0].referencePerformance=referencePerformance(30);
  const g=summarizeFieldTrials(trials,'ghost',true).distances[0];
  assert.equal(g.compared,1);
  assert.equal(g.performance.steps.compared,truncated?0:1);
  assert.equal(g.rhythmComparison.paired,truncated?0:1);
 }
});

test('inconsistent Web motion excludes both step counts without losing references or GPS comparisons',()=>{
 const report=performanceReport('ghost');
 report.rhythm_diagnostic=ghostRhythmDiagnostic(report.motion,report.elapsed_ms,null,false,0);
 function check(change,expected){
  const trials=ghostPlan(),r=structuredClone(report);
  change(r);
  attach(trials[0],r);
  trials[0].referenceSeconds=10;
  trials[0].referencePerformance=referencePerformance(30);
  for(const rhythm of [false,true]){
   const g=summarizeFieldTrials(trials,'ghost',rhythm).distances[0];
   assert.equal(g.compared,1);
   assert.equal(g.performance.speedInterval.compared,1);
   assert.equal(g.performance.accelerationInterval.compared,1);
   assert.equal(g.performance.steps.providedReferences,1);
   assert.equal(g.performance.steps.compared,expected,String(change));
   if(rhythm){
    const c=g.rhythmComparison;
    assert.deepEqual([c.paired,c.neither,c.legacyOnly,c.rhythmOnly],[expected,1-expected,0,0],String(change));
   }
  }
 }
 for(const change of [
  r=>{delete r.motion;}, // legacy aggregate only
  r=>r.motion.forEach((s,i)=>s.t_ms=i===0?250:500+(i-1)*96),
  r=>r.motion=webMotion(100,9750),
  r=>r.motion.at(-1).t_ms=10000.49, // rounded finish, retained fractional sample
  r=>r.motion=webMotion(100,9749.5),
 ])check(change,1);
 for(const change of [
  r=>r.motion=null,r=>r.motion=[],r=>r.motion={length:100},r=>r.motion.pop(),
  r=>r.motion.push({...r.motion.at(-1)}),r=>r.motion[1]=null,
  r=>r.motion[0].t_ms=-1,r=>r.motion[1].t_ms='200',r=>r.motion[1].t_ms=100,
  r=>r.motion[1].t_ms=99,r=>r.motion.at(-1).t_ms=10000.5,
  r=>r.motion.forEach((s,i)=>s.t_ms=251+i*97),
  r=>r.motion.forEach((s,i)=>s.t_ms=(i+1)*95+(i>=50?500:0)),
  r=>r.motion=webMotion(100,9749.49),
  r=>r.diagnostics.motionTraceFirstOmittedMs=9999,
 ])check(change,0);
});

test('step comparisons respect the capture limits without dropping independent GPS results',()=>{
 for(const mode of ['ghost','duel']){
  const trials=ghostPlan();
  const minimum=mode==='duel'?10:1;
  for(const [i,n] of [minimum-1,minimum,30000,30001].entries()){
   const report=performanceReport(mode);
   // Exercise the aggregate bounds independently of the trace window.
   if(mode==='ghost'){delete report.motion;report.motion_samples=n;}
   else report.performance.motionSamples=n;
   attach(trials[i],report);
   trials[i].referencePerformance=referencePerformance(30);
   trials[i].referenceSeconds=10;
  }
  const g=summarizeFieldTrials(trials,mode).distances[0];
  assert.equal(g.performance.steps.compared,2);
  assert.equal(g.compared,4);
  assert.equal(g.performance.speedInterval.compared,4);
 }
});

test('two-device timing pairs match by slot and separate gaps, reversals and ties',()=>{
 const a=createFieldTrialPlan('duel'),b=createFieldTrialPlan('duel');
 function pair(i,x,y,r,s,extra={}){
  attach(a[i],{...duelReport(50,x),acceptedSamples:12+2*i}); a[i].referenceSeconds=r;
  attach(b[i],{...duelReport(50,y),acceptedSamples:13+2*i,...extra}); b[i].referenceSeconds=s;
 }
 pair(0,8.12,8.123,8.120,8.121);
 pair(1,8.123,8.12,8.120,8.121);
 pair(2,8,8,8,8);
 pair(3,8,8,8,8.001);
 pair(4,8.001,8,8,8);
 pair(5,8,9,10,9,{recoveryEpisodes:1});
 pair(6,9,10,9,10,{gpsObservationGapCount:1,gpsLongestObservationGapMs:4100});
 pair(7,8,9,null,9);
 a[8].outcome='failed-no-export';
 a[9].outcome='failed-invalid-export'; b[9].outcome='failed-no-export';
 const report=compareDuelTrials(a,b.reverse());
 assert.equal(report.acceptance,'not-assessed');
 const [group,empty]=report.distances;
 assert.deepEqual(group.continuous,{compared:5,sameOrder:1,reversed:1,bothTied:1,deviceTieOnly:1,referenceTieOnly:1,
  meanAbsoluteGapErrorMs:1.6,maxAbsoluteGapErrorMs:4});
 assert.equal(group.gapOrRecovery.compared,2);
 assert.equal(group.gapOrRecovery.reversed,1);
 assert.equal(group.gapOrRecovery.maxAbsoluteGapErrorMs,2000);
 assert.deepEqual([group.missingReference,group.oneSideOnly,group.incompleteReports],[1,1,1]);
 assert.equal(empty.notRun,10);
 assert.equal(empty.continuous.meanAbsoluteGapErrorMs,null);
 assert.deepEqual(report,compareDuelTrials(b,a));
 assert.doesNotMatch(JSON.stringify(report),/T01|durationSeconds|acceptedSamples|referenceSeconds|8\.123/);
});

test('two-device diagnostics reject mismatched or invalid plans and never score a duplicate export',()=>{
 const a=createFieldTrialPlan('duel');
 attach(a[0],duelReport(50,9)); a[0].referenceSeconds=9;
 const b=structuredClone(a);
 assert.equal(compareDuelTrials(a,b).distances[0].identicalReports,1);
 assert.equal(compareDuelTrials(a,b).distances[0].continuous.compared,0);
 b[0].report.privateData='must never be included';
 assert.throws(()=>compareDuelTrials(a,b));
 assert.throws(()=>compareDuelTrials(b,a));
 const wrong=createFieldTrialPlan('duel');
 ;[wrong[0].id,wrong[10].id]=[wrong[10].id,wrong[0].id];
 assert.throws(()=>compareDuelTrials(a,wrong),/Incompatible slots/);
 assert.throws(()=>compareDuelTrials(a,createFieldTrialPlan('duel',[11,10,10])),/Incompatible plans/);
 for(const slot of wrong)if(slot.distanceMeters===60)slot.distanceMeters=75;
 assert.throws(()=>compareDuelTrials(a,wrong),/Incompatible plans/);
});

test('copying a duel to another slot cannot inflate the number of timing comparisons',()=>{
 const a=createFieldTrialPlan('duel'),b=createFieldTrialPlan('duel');
 for(const i of [0,1]){
  attach(a[i],duelReport(50,9)); a[i].referenceSeconds=11;
  attach(b[i],duelReport(50,10)); b[i].referenceSeconds=10;
 }
 const result=compareDuelTrials(a,b).distances[0];
 assert.equal(result.identicalReports,2);
 assert.equal(result.continuous.compared,0);
 b[1].report.acceptedSamples++;
 assert.equal(compareDuelTrials(a,b).distances[0].identicalReports,2);
 a[1].report.acceptedSamples++;
 assert.equal(compareDuelTrials(a,b).distances[0].continuous.reversed,2);
 b[0].report=structuredClone(a[1].report);
 assert.equal(compareDuelTrials(a,b).distances[0].identicalReports,2);
});

test('reordered copies are ambiguous in single and paired duel plans, even with separate references',()=>{
 const a=createFieldTrialPlan('duel'),b=createFieldTrialPlan('duel');
 const report={...performanceReport('duel'),rhythm_diagnostic:{
  version:'v8-rhythm-diagnostic-v1',diagnosticOnly:true,timeOrigin:'web_go',
  status:'observed-prefix',reason:null,candidateCount:30,harmonicCandidateCount:0,
  sampleCount:100,gapCount:0,minFrequencyHz:1.5,maxFrequencyHz:1.5}};
 const reverse=object=>Object.fromEntries(Object.entries(object).reverse());
 const copy=reverse(report);
 copy.performance=reverse(report.performance);
 attach(a[0],report);
 attach(a[1],copy);
 attach(a[2],{...report,acceptedSamples:13}); // same time, distinct evidence
 for(const i of [0,1,2]){
  a[i].referenceSeconds=8+i;
  a[i].referencePerformance=referencePerformance(28+i);
  attach(b[i],duelReport(50,11+i));b[i].referenceSeconds=11+i;
 }
 const result=summarizeFieldTrials(a,'duel',true);
 assert.deepEqual(result.coverage,{planned:30,attempted:3,timedWithReference:1,withoutTimingComparison:2,notRun:27});
 const g=result.distances[0];
 assert.deepEqual([g.identicalReports,g.invalidExport,g.referencesWithoutReport],[2,0,2]);
 assert.deepEqual([g.finished,g.interpolated,g.stopReasons.finish,g.meanAbsoluteErrorSeconds],[1,1,1,0]);
 assert.equal(g.unconfirmedFinishRate,2/3);
 assert.equal(g.unevaluableRate,2/3);
 for(const metric of Object.values(g.performance)){
  assert.equal(metric.providedReferences,3);
  assert.equal(metric.compared,1);
 }
 assert.equal(g.rhythmComparison.paired,1);
 assert.equal(g.rhythmComparison.neither,2);
 const pairs=compareDuelTrials(a,b).distances[0];
 assert.equal(pairs.identicalReports,2);
 assert.equal(pairs.continuous.compared,1);
 assert.deepEqual(summarizeFieldTrials(a.reverse(),'duel',true),result);
 // A duplicate must still pass every validation check.
 report.unexpected=copy.unexpected=true;
 assert.throws(()=>summarizeFieldTrials(a,'duel'),/Incompatible duel/);
 assert.throws(()=>compareDuelTrials(a,b),/Incompatible duel/);
});

test('an optional diagnostic or an older export projection cannot certify a second 60 m lane',()=>{
 const start=1700000000000;
 let duel=createDuelGpsMeasurement(60,start,syntheticPoint(0,start));
 for(let i=1;i<=11;i++){
  const stamp=start+1000*i;
  duel=advanceDuelGpsMeasurement(duel,syntheticPoint(i*6,stamp),stamp);
 }
 const full=JSON.parse(JSON.stringify(duelReferenceReport(duel)));
 full.rhythm_diagnostic=ghostRhythmDiagnostic([],null,null,false,0);
 const a=createFieldTrialPlan('duel');
 attach(a[10],full);a[10].referenceSeconds=10;
 for(const omit of [
  row=>delete row.rhythm_diagnostic,
  row=>delete row.performance,
  row=>delete row.performance.peakSpeedPositionContext,
  row=>{
   const {startOffsetMs,endOffsetMs}=row.performance.peakSpeedInterval;
   row.performance.peakSpeedInterval={startOffsetMs,endOffsetMs};
  },
  row=>{
   const {startOffsetMs,middleOffsetMs,endOffsetMs}=row.performance.peakAccelerationInterval;
   row.performance.peakAccelerationInterval={startOffsetMs,middleOffsetMs,endOffsetMs};
  },
 ]){
  const b=structuredClone(a);
  omit(b[10].report);
  assert.notDeepEqual(a,b);
  assert.equal(summarizeFieldTrials(b,'duel').distances[1].finished,1);
  const pair=compareDuelTrials(a,b).distances[1];
  assert.equal(pair.identicalReports,1);
  assert.equal(pair.continuous.bothTied,0);
  assert.equal(pair.continuous.meanAbsoluteGapErrorMs,null);
  assert.deepEqual(pair,compareDuelTrials(b,a).distances[1]);
  const single=structuredClone(a);
  attach(single[11],b[10].report);single[11].referenceSeconds=11;
  const group=summarizeFieldTrials(single,'duel').distances[1];
  assert.deepEqual([group.identicalReports,group.compared,group.referencesWithoutReport],[2,0,2]);
 }
});

test('distinct measured details preserve a real tie unless a third ambiguous projection overlaps',()=>{
 const a=createFieldTrialPlan('duel'),b=createFieldTrialPlan('duel');
 for(const [plan,samples] of [[a,100],[b,101]]){
  attach(plan[0],performanceReport('duel',{motionSamples:samples}));
  plan[0].referenceSeconds=10;
 }
 assert.equal(compareDuelTrials(a,b).distances[0].continuous.bothTied,1);
 attach(b[1],duelReport(50));
 attach(a[1],duelReport(50,11));
 const group=compareDuelTrials(a,b).distances[0];
 assert.deepEqual([group.identicalReports,group.continuous.compared],[2,0]);
});

test('both duel readers reject private and malformed nested interval fields, even in ambiguous copies',()=>{
 const a=createFieldTrialPlan('duel');
 const speed={startOffsetMs:1000,endOffsetMs:2000,durationMs:1000,startAccuracyM:3,endAccuracyM:4};
 const accel={startOffsetMs:1000,middleOffsetMs:2000,endOffsetMs:3000,previousSpeedMps:7,currentSpeedMps:8};
 attach(a[0],performanceReport('duel',{peakSpeedInterval:speed,peakAccelerationInterval:accel}));
 a[0].referenceSeconds=10;
 for(const patch of [
  {peakSpeedInterval:{...speed,latitude:0}},
  {peakSpeedInterval:{...speed,startAccuracyM:-1}},
  {peakSpeedInterval:{...speed,durationMs:0}},
  {peakSpeedInterval:{startOffsetMs:1000,endOffsetMs:2000,userId:'synthetic'}},
  {peakAccelerationInterval:{...accel,longitude:0}},
  {peakAccelerationInterval:{...accel,previousSpeedMps:'synthetic'}},
  {peakAccelerationInterval:{...accel,currentSpeedMps:-1}},
  {peakAccelerationInterval:{startOffsetMs:1000,middleOffsetMs:2000,endOffsetMs:3000,raw:[0,0]}},
 ]){
  const b=structuredClone(a);
  Object.assign(b[0].report.performance,patch);
  assert.throws(()=>summarizeFieldTrials(b,'duel'),/Invalid duel performance evidence/);
  assert.throws(()=>compareDuelTrials(a,b),/Invalid duel performance evidence/);
  assert.throws(()=>compareDuelTrials(b,a),/Invalid duel performance evidence/);
 }
});
