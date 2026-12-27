import test from 'node:test';
import assert from 'node:assert/strict';
import {createDuelGpsMeasurement,advanceDuelGpsMeasurement,duelGpsMetrics,duelReferenceReport} from '../src/lib/duelGpsMeasurement.ts';
import {syntheticPoint} from '../src/lib/sprintGps.ts';
const start=1700000000000;
const point=(m,t)=>syntheticPoint(m,start+t);
const advance=(s,m,t)=>advanceDuelGpsMeasurement(s,point(m,t),start+t);
function crossing(target){
 let s=createDuelGpsMeasurement(target,start,point(0,0));
 for(let i=1;i<target/5;i++)s=advance(s,i*5,i*1000);
 return advance(s,target+1,target/5*1000);
}
for(const target of [50,60,100]){
 test(target+' m step length uses the finish cutoff regardless of confirmation overshoot',()=>{
  const before=crossing(target);
  assert.equal(before.sprint.finishTimestampMs,null);
  const near=advance(before,target+2,(target/5+1)*1000);
  const far=advance(before,target+11,(target/5+1)*1000);
  assert.ok(near.sprint.finishTimestampMs!==null);
  assert.equal(near.sprint.finishTimestampMs,far.sprint.finishTimestampMs);
  assert.equal(duelGpsMetrics(near,40).stepLengthAvgM,target/40);
  assert.equal(duelGpsMetrics(far,40).stepLengthAvgM,target/40);
  assert.ok(Math.abs(duelGpsMetrics(far,40).distanceM-(target+11))<.001);
  assert.equal(duelGpsMetrics(far,0).stepLengthAvgM,undefined);
 });
}
test('unfinished measurement retains observed displacement rather than target distance',()=>{
 let s=createDuelGpsMeasurement(50,start,point(0,0));
 s=advance(s,10,1000);
 const metrics=duelGpsMetrics(s,5);
 assert.ok(Math.abs(metrics.stepLengthAvgM-2)<.001);
 assert.ok(Math.abs(metrics.distanceM-10)<.001);
});

test('all distances distinguish partial counts and absent observations from full-race step length',()=>{
 for(const target of [50,60,100]){
  const finished=advance(crossing(target),target+2,(target/5+1)*1000);
  assert.notEqual(finished.sprint.finishTimestampMs,null);
  const complete={motionEvidence:'uncertain',motionSamples:100,motionCoverage:.95,motionGapCount:0,sprintCadenceSpm:null};
  const partial={...complete,motionEvidence:'incomplete',motionGapCount:1};
  const absent={...partial,motionSamples:0,motionCoverage:0,motionGapCount:0};
  const good=duelGpsMetrics(finished,40,complete);
  const incomplete=duelGpsMetrics(finished,40,partial);
  assert.equal(good.stepLengthAvgM,target/40);
  assert.equal(incomplete.stepsCount,40);
  assert.equal(incomplete.stepLengthAvgM,undefined);
  assert.equal(duelReferenceReport(finished,40,partial).performance.stepsCount,40);
  for(const count of [0,40]){
   const missing=duelGpsMetrics(finished,count,absent);
   assert.equal(missing.stepsCount,undefined);
   assert.equal(missing.stepLengthAvgM,undefined);
   assert.equal(duelReferenceReport(finished,count,absent).performance.stepsCount,null);
   assert.equal(missing.maxSpeedMps,good.maxSpeedMps);
   assert.equal(missing.maxAccelMps2,good.maxAccelMps2);
   assert.equal(missing.distanceM,good.distanceM);
  }
  assert.equal(duelGpsMetrics(finished,0,complete).stepsCount,0);
  assert.equal(duelReferenceReport(finished,0,complete).performance.stepsCount,0);
  assert.equal(duelGpsMetrics(finished,40).stepLengthAvgM,target/40);
 }
});

test('RPC applies the same evidence rule to recovered older pending results',async()=>{
 const {submitDuelResult}=await import('../src/db/submitDuelResult.ts');
 const {parsePendingFinish}=await import('../src/lib/pendingDuelFinish.ts');
 const userId='00000000-0000-4000-8000-000000000001',duelId='00000000-0000-4000-8000-000000000002';
 const now=1700000010000;
 const calls=[];
 const client={rpc:(name,args)=>({abortSignal:async signal=>{assert.ok(signal instanceof AbortSignal);calls.push({name,args});return {data:null,error:null};}})};
 for(const [evidence,samples,expectedCount,expectedStride] of [
  ['incomplete',100,25,null],['incomplete',0,null,null],['uncertain',100,25,2],[undefined,undefined,25,2]
 ]){
  const legacy={userId,duelId,startedAt:now-10000,timeMs:9000,targetDistanceM:50,
   metrics:{stepsCount:25,stepLengthAvgM:2,maxSpeedMps:8,maxAccelMps2:4,distanceM:51,
    metricsJson:{motionEvidence:evidence,motionSamples:samples}}};
  const recovered=parsePendingFinish(legacy,userId,duelId,now);
  assert.ok(recovered);
  await submitDuelResult(client,duelId,recovered.timeMs,recovered.metrics,{signal:new AbortController().signal,preview:true});
  const {name,args}=calls.at(-1);
  assert.equal(name,'submit_duel_result');
  assert.equal(args.p_steps_count,expectedCount);
  assert.equal(args.p_step_length_m_avg,expectedStride);
  assert.equal(args.p_time_ms,9000);
  assert.equal(args.p_max_speed_mps,8);
  assert.equal(args.p_max_accel_mps2,4);
  assert.equal(args.p_distance_m,51);
 }
});


test('malformed optional steps cannot poison live or recovered integer RPC arguments',async()=>{
 const {submitDuelResult}=await import('../src/db/submitDuelResult.ts');
 const {duelObservedStepMetrics}=await import('../src/lib/duelMotionEvidence.ts');
 const calls=[];
 const supabase={rpc:(name,args)=>({abortSignal:async()=>{calls.push(args);return {data:null,error:null};}})};
 for(const count of [NaN,Infinity,-1,1.5,10001,2147483648,'25',null,undefined]){
  assert.deepEqual(duelObservedStepMetrics(count,2,{}),{stepsCount:undefined,stepLengthAvgM:undefined});
  await submitDuelResult(supabase,'duel',6000,{stepsCount:count,stepLengthAvgM:2,maxSpeedMps:8},{signal:new AbortController().signal,preview:true});
  assert.equal(calls.at(-1).p_time_ms,6000);
  assert.equal(calls.at(-1).p_steps_count,null);
  assert.equal(calls.at(-1).p_step_length_m_avg,null);
  assert.equal(calls.at(-1).p_max_speed_mps,8);
 }
 for(const stride of [NaN,Infinity,-1,11,'2',null,undefined])
  assert.deepEqual(duelObservedStepMetrics(25,stride,{}),{stepsCount:25,stepLengthAvgM:undefined});
 assert.deepEqual(duelObservedStepMetrics(0,2,{}),{stepsCount:0,stepLengthAvgM:undefined});
 assert.deepEqual(duelObservedStepMetrics(10000,10,{}),{stepsCount:10000,stepLengthAvgM:10});
});

test('contradictory allowlisted motion aggregates retain partial counts but never full-race stride', async () => {
 const {submitDuelResult}=await import('../src/db/submitDuelResult.ts');
 const {parsePendingFinish}=await import('../src/lib/pendingDuelFinish.ts');
 const {duelObservedStepMetrics}=await import('../src/lib/duelMotionEvidence.ts');
 const userId='00000000-0000-4000-8000-000000000001',duelId='00000000-0000-4000-8000-000000000002';
 const now=1700000010000;
 const calls=[];
 const client={rpc:(name,args)=>({abortSignal:async()=>{calls.push(args);return {data:null,error:null};}})};
 for(const target of [50,60,100]){
  const finished=advance(crossing(target),target+2,(target/5+1)*1000);
  for(const patch of [{motionSamples:9},{motionCoverage:.699},{motionGapCount:1}]){
   const evidence={motionEvidence:'consistent',motionSamples:10,motionCoverage:.7,motionGapCount:0,sprintCadenceSpm:null,...patch};
   assert.equal(duelGpsMetrics(finished,25,evidence).stepLengthAvgM,undefined);
   assert.deepEqual(duelObservedStepMetrics(25,2,evidence),{stepsCount:25,stepLengthAvgM:undefined});
   const pending=parsePendingFinish({userId,duelId,startedAt:now-10000,timeMs:9000,targetDistanceM:target,metrics:{stepsCount:25,stepLengthAvgM:2,maxSpeedMps:8,metricsJson:evidence}},userId,duelId,now);
   assert.equal(pending.metrics.stepLengthAvgM,undefined);
   assert.equal(pending.metrics.stepsCount,25);
   await submitDuelResult(client,duelId,9000,{stepsCount:25,stepLengthAvgM:2,maxSpeedMps:8,metricsJson:evidence},{signal:new AbortController().signal,preview:true});
   assert.equal(calls.at(-1).p_step_length_m_avg,null);
   assert.equal(calls.at(-1).p_steps_count,25);
   assert.equal(calls.at(-1).p_time_ms,9000);
   assert.equal(calls.at(-1).p_max_speed_mps,8);
  }
 }
 for(const evidence of [{},{motionSamples:10,motionCoverage:.7,motionGapCount:0},{motionSamples:9.5,motionCoverage:-1,motionGapCount:30001}]){
  assert.deepEqual(duelObservedStepMetrics(25,2,evidence),{stepsCount:25,stepLengthAvgM:2});
 }
});
