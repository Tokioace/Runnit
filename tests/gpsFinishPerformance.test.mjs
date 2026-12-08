import test from 'node:test';
import assert from 'node:assert/strict';
import {createDuelGpsMeasurement,advanceDuelGpsMeasurement,duelGpsMetrics,duelReferenceReport} from '../src/lib/duelGpsMeasurement.ts';
import {ghostSummary,ghostTraceDiagnostics} from '../src/lib/ghostRunSummary.ts';
import {syntheticPoint,createGpsSprint,advanceLiveGpsSprint,peakSpeedPositionContext} from '../src/lib/sprintGps.ts';
const start=1700000000000;
const fix=(m,t)=>syntheticPoint(m,start+t);
const advance=(state,m,t)=>advanceDuelGpsMeasurement(state,fix(m,t),start+t);
function crossing(){
 let s=createDuelGpsMeasurement(50,start,fix(0,0));
 for(let i=1;i<=9;i++)s=advance(s,i*5,i*1000);
 return advance(s,51,10000);
}
test('the final confirmation interval cannot inflate Ghost Run and duel peak speed or acceleration',()=>{
 const before=crossing();
 const finished=advance(before,62,11000);
 assert.ok(finished.sprint.finishTimestampMs!==null);
 assert.equal(finished.sprint.finishTimestampMs,before.sprint.crossingTimestampMs);
 assert.equal(finished.sprint.maxSpeedMps,before.sprint.maxSpeedMps);
 assert.equal(finished.sprint.maxAccelMps2,before.sprint.maxAccelMps2);
 assert.ok(Math.abs(finished.sprint.maxSpeedMps-6)<.001);
 assert.ok(Math.abs(finished.sprint.maxAccelMps2-1)<.001);
 assert.equal(ghostSummary(finished.sprint,20,0,0,'unavailable',false,true).max_speed_mps,finished.sprint.maxSpeedMps);
 assert.equal(duelGpsMetrics(finished,20).maxSpeedMps,before.sprint.maxSpeedMps);
 assert.equal(finished.sprint.acceptedSamples,before.sprint.acceptedSamples+1);
 assert.ok(Math.abs(finished.sprint.distanceM-62)<.001);
});
test('an unconfirmed crossing followed by a return below target remains part of the run',()=>{
 const before=crossing();
 const returned=advance(before,40,11000);
 assert.equal(returned.sprint.finishTimestampMs,null);
 assert.equal(returned.sprint.crossingTimestampMs,null);
 assert.ok(Math.abs(returned.sprint.maxSpeedMps-11)<.001);
 assert.ok(returned.sprint.maxAccelMps2>before.sprint.maxAccelMps2);
 const crossingAgain=advance(returned,51,12000);
 const finished=advance(crossingAgain,60,13000);
 assert.ok(finished.sprint.finishTimestampMs!==null);
 assert.equal(finished.sprint.maxSpeedMps,crossingAgain.sprint.maxSpeedMps);
 assert.equal(finished.sprint.maxAccelMps2,crossingAgain.sprint.maxAccelMps2);
});

test('peak GPS interval metadata follows the actual peak and stays local',()=>{
 let ghost=createGpsSprint(50,start);
 let duel=createDuelGpsMeasurement(50,start,null);
 const apply=(m,t,a)=>{
  const sample=syntheticPoint(m,start+t,a);
  ghost=advanceLiveGpsSprint(ghost,sample,start+t);
  duel=advanceDuelGpsMeasurement(duel,sample,start+t);
  assert.deepEqual(duel.sprint,ghost);
 };
 assert.equal(ghostTraceDiagnostics(ghost,0,null).peakSpeedInterval,null);
 apply(0,0,3);apply(2,1000,4);apply(4,1200,8);
 const peak={durationMs:200,startOffsetMs:1000,endOffsetMs:1200,startAccuracyM:4,endAccuracyM:8};
 assert.deepEqual(ghost.peakSpeedInterval,peak);
 assert.ok(Math.abs(ghost.maxSpeedMps-10)<.001);
 const acceleration=ghost.peakAccelerationInterval;
 assert.ok(acceleration);
 assert.deepEqual([acceleration.startOffsetMs,acceleration.middleOffsetMs,acceleration.endOffsetMs],[0,1000,1200]);
 assert.ok(Math.abs(acceleration.previousSpeedMps-2)<.001);
 assert.ok(Math.abs(acceleration.currentSpeedMps-10)<.001);
 assert.ok(Math.abs(ghost.maxAccelMps2-8/.6)<.001);
 apply(30,1400,3); // rejected jump
 assert.deepEqual(ghost.peakSpeedInterval,peak);
 apply(42,4400,3); // accepted gap, higher interval speed must not replace peak
 assert.deepEqual(ghost.peakSpeedInterval,peak);
 apply(51,5400,2);apply(62,6400,1); // confirmation excluded
 assert.ok(ghost.finishTimestampMs!==null);
 assert.deepEqual(ghostTraceDiagnostics(ghost,0,null).peakSpeedInterval,peak);
 assert.deepEqual(ghostTraceDiagnostics(ghost,0,null).peakAccelerationInterval,acceleration);
 assert.equal('peakAccelerationInterval' in ghostSummary(ghost,0,0,0,'unavailable',false,true),false);
 assert.equal('peakAccelerationInterval' in duelGpsMetrics(duel,0).metricsJson,false);
 assert.equal('peakSpeedInterval' in ghostSummary(ghost,0,0,0,'unavailable',false,true),false);
 assert.equal('peakSpeedInterval' in duelGpsMetrics(duel,0).metricsJson,false);
});

test('peak speed context distinguishes overlapping position radii without suppressing a real sprint',()=>{
 const run=(accuracy)=>{
  let state=createGpsSprint(50,start);
  for(const [m,t] of [[0,0],[9,1000],[15,2000]]){
   state=advanceLiveGpsSprint(state,syntheticPoint(m,start+t,accuracy),start+t);
  }
  return state;
 };
 const ambiguous=run(4.75), clearer=run(1);
 const context=peakSpeedPositionContext(ambiguous);
 assert.ok(Math.abs(context.segmentDistanceM-9)<1e-8);
 assert.equal(context.combinedReportedAccuracyM,9.5);
 assert.equal(context.reportedAccuracyRateMps,9.5);
 assert.equal(context.nominalAccuracyRegionsOverlap,true);
 assert.equal(peakSpeedPositionContext(clearer).nominalAccuracyRegionsOverlap,false);
 assert.equal(ambiguous.maxSpeedMps,clearer.maxSpeedMps);
 assert.deepEqual(ghostTraceDiagnostics(ambiguous,0,null).peakSpeedPositionContext,context);
 assert.equal('peakSpeedPositionContext' in ghostSummary(ambiguous,0,0,0,'unavailable',false,false),false);
 const duel=createDuelGpsMeasurement(50,start,null);
 assert.equal('peakSpeedPositionContext' in duelGpsMetrics({...duel,sprint:ambiguous},0).metricsJson,false);
 assert.equal(peakSpeedPositionContext(createGpsSprint(50,start)),null);
 for(const patch of [{durationMs:0},{startAccuracyM:NaN},{endAccuracyM:-1}]){
  assert.equal(peakSpeedPositionContext({...ambiguous,peakSpeedInterval:{...ambiguous.peakSpeedInterval,...patch}}),null);
 }
});

test('peak neighbor context tracks only directly adjacent eligible intervals',()=>{
 let ghost=createGpsSprint(50,start),duel=createDuelGpsMeasurement(50,start,null);
 const apply=(m,t,a=3)=>{
  const sample=syntheticPoint(m,start+t,a);
  ghost=advanceLiveGpsSprint(ghost,sample,start+t);
  duel=advanceDuelGpsMeasurement(duel,sample,start+t);
  assert.deepEqual(duel.sprint,ghost);
 };
 apply(0,0);apply(2,1000);apply(11,2000);
 let neighbors=peakSpeedPositionContext(ghost).neighboringIntervals;
 assert.ok(Math.abs(neighbors.before.speedMps-2)<1e-8);
 assert.equal(neighbors.before.durationMs,1000);
 assert.equal(neighbors.after,null);
 apply(40,2100); // too frequent
 apply(17,3000,25); // poor accuracy
 assert.deepEqual(peakSpeedPositionContext(ghost).neighboringIntervals,neighbors);
 apply(17,3000);
 neighbors=peakSpeedPositionContext(ghost).neighboringIntervals;
 assert.ok(Math.abs(neighbors.after.speedMps-6)<1e-8);
 assert.equal(neighbors.after.durationMs,1000);
 apply(27,4000); // replacement peak
 neighbors=peakSpeedPositionContext(ghost).neighboringIntervals;
 assert.ok(Math.abs(neighbors.before.speedMps-6)<1e-8);
 assert.equal(neighbors.after,null);
 apply(35,8000); // long gap cannot become a neighbor
 apply(40,9000); // no adjacency to the peak
 assert.deepEqual(peakSpeedPositionContext(ghost).neighboringIntervals,neighbors);
 assert.deepEqual(ghostTraceDiagnostics(ghost,0,null).peakSpeedPositionContext.neighboringIntervals,neighbors);
 assert.equal('peakSpeedNeighbors' in duelGpsMetrics(duel,0).metricsJson,false);
});
test('a peak at the finish crossing cannot use the confirmation interval as its neighbor',()=>{
 const before=crossing();
 const finished=advance(before,62,11000);
 assert.equal(before.sprint.peakSpeedNeighbors.after,null);
 assert.deepEqual(finished.sprint.peakSpeedNeighbors,before.sprint.peakSpeedNeighbors);
});
test('stationary adjacent speed is measured zero, not missing evidence',()=>{
 let state=createGpsSprint(50,start);
 for(const [m,t] of [[0,0],[0,1000],[8,2000],[8,3000]])
  state=advanceLiveGpsSprint(state,fix(m,t),start+t);
 assert.deepEqual(peakSpeedPositionContext(state).neighboringIntervals,{
  before:{durationMs:1000,speedMps:0},after:{durationMs:1000,speedMps:0}
 });
});

test('both race modes share the GPS acceleration support window; IMU context stays local', async()=>{
 const {DuelMotionCapture}=await import('../src/lib/duelMotionEvidence.ts');
 for(const target of [50,75,100]){
  let ghost=createGpsSprint(target,start),duel=createDuelGpsMeasurement(target,start,null);
  for(const [m,t] of [[0,0],[2,1000],[11,2000],[20,3000]]){
   const sample=fix(m,t);
   ghost=advanceLiveGpsSprint(ghost,sample,start+t);
   duel=advanceDuelGpsMeasurement(duel,sample,start+t);
   assert.deepEqual(duel.sprint,ghost);
  }
  const peak=duel.sprint.peakAccelerationInterval;
  assert.deepEqual([peak.startOffsetMs,peak.middleOffsetMs,peak.endOffsetMs],[0,1000,2000]);
  const trace=[0,100,200,600,700,800,900,1000,1100,1200,1300,1400,1500,1600,1700,1800,1900,2000,2100]
   .map(t_ms=>({t_ms,magnitude:t_ms>2000?90:4}));
  const context=ghostTraceDiagnostics(ghost,0,null,trace).peakAccelerationMotionContext;
  const capture=new DuelMotionCapture(start);
  for(const s of trace) capture.push({timestampMs:start+s.t_ms,accelerationMagnitudeMps2:s.magnitude});
  const evidence=capture.summarize(start+peak.endOffsetMs,target);
  assert.equal(context.fullGpsIntervalInRace,true);
  assert.equal(context.motionSamples,evidence.motionSamples);
  assert.equal(context.motionCoverage,evidence.motionCoverage);
  assert.equal(context.motionGapCount,1);
  assert.equal(context.motionGapCount,evidence.motionGapCount);
  assert.equal(context.maxPhoneAccelerationMagnitudeMps2,4);
  assert.equal('peakAccelerationMotionContext' in duelGpsMetrics(duel,0).metricsJson,false);
 }
});

test('Ghost and duel export identical local peak uncertainty and neighbors for all distances',()=>{
 for(const target of [50,75,100]){
  for(const accuracy of [1,6]){
   let ghost=createGpsSprint(target,start), duel=createDuelGpsMeasurement(target,start,null);
   const apply=(m,t)=>{
    const sample=syntheticPoint(m,start+t,accuracy);
    ghost=advanceLiveGpsSprint(ghost,sample,start+t);
    duel=advanceDuelGpsMeasurement(duel,sample,start+t);
   };
   apply(0,0);apply(2,1000);apply(12,2000);apply(18,3000);
   for(let m=24,t=4000;!ghost.finishTimestampMs;m+=6,t+=1000)apply(m,t);
   assert.deepEqual(duel.sprint,ghost);
   const report=duelReferenceReport(duel);
   const context=report.performance.peakSpeedPositionContext;
   assert.deepEqual(context,ghostTraceDiagnostics(ghost,0,null).peakSpeedPositionContext);
   assert.equal(context.nominalAccuracyRegionsOverlap,accuracy===6);
   assert.ok(Math.abs(context.neighboringIntervals.before.speedMps-2)<1e-8);
   assert.ok(Math.abs(context.neighboringIntervals.after.speedMps-6)<1e-8);
   assert.ok(Math.abs(report.maxSpeedMps-10)<1e-8);
   assert.doesNotMatch(JSON.stringify(duelGpsMetrics(duel,0)),/peakSpeedPositionContext|neighboringIntervals/);
   assert.doesNotMatch(JSON.stringify(report),/latitude|longitude|timestamp|user_id|duel_id|runId|startedAt/);
  }
 }
});

test('Ghost terminal summary preserves the shared peak speed without double rounding',async()=>{
 const {profilePerformance}=await import('../src/lib/profilePerformance.ts');
 const {performanceHistory}=await import('../src/lib/performanceHistory.ts');
 const {matchesGhostSave}=await import('../src/lib/ghostSaveResponse.ts');
 const at='2026-11-20T10:00:00Z', now=Date.parse('2026-11-28T00:00:00Z');
 for(const target of [50,75,100]){
  let ghost=createGpsSprint(target,start), duel=createDuelGpsMeasurement(target,start,null);
  const apply=(m,t)=>{
   const sample=fix(m,t);
   ghost=advanceLiveGpsSprint(ghost,sample,start+t);
   duel=advanceDuelGpsMeasurement(duel,sample,start+t);
  };
  apply(0,0);apply(9.249,1000);
  for(let m=15.249,t=2000;!ghost.finishTimestampMs;m+=6,t+=1000)apply(m,t);
  const saved=ghostSummary(ghost,0,0,0,'unavailable',false,true);
  const measured=ghost.maxSpeedMps;
  assert.ok(Math.abs(measured-9.249)<1e-8);
  assert.equal(saved.max_speed_mps,measured);
  assert.equal(saved.max_speed_mps,duelGpsMetrics(duel,0).maxSpeedMps);
  assert.equal(saved.max_speed_mps,duelReferenceReport(duel).maxSpeedMps);
  assert.equal(saved.max_speed_mps.toFixed(1),'9.2');
  assert.equal(Number(measured.toFixed(2)).toFixed(1),'9.3');
  assert.ok(matchesGhostSave(saved,JSON.parse(JSON.stringify(saved))));
  assert.ok(!matchesGhostSave(saved,{...saved,max_speed_mps:Number(measured.toFixed(2))}));
  const row={...saved,id:'g',created_at:at};
  const d={id:'d',occurredAt:at,distanceM:target,timeMs:saved.elapsed_ms,completed:true,maxSpeedMps:duelGpsMetrics(duel,0).maxSpeedMps};
  assert.equal(profilePerformance([],[row]).speed,profilePerformance([{max_speed_mps:d.maxSpeedMps}],[]).speed);
  const points=performanceHistory([d],[row],now);
  assert.equal(points.find(p=>p.mode==='ghost').speed,points.find(p=>p.mode==='duel').speed);
 }
 for(const v of [0,NaN,Infinity]){
  const state={...createGpsSprint(50,start),maxSpeedMps:v};
  assert.equal(ghostSummary(state,0,0,0,'unavailable',false,false).max_speed_mps,0);
 }
});
