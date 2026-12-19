import test from 'node:test';
import assert from 'node:assert/strict';
import { profilePerformance, isMissingGhostAccelerationRead } from '../src/lib/profilePerformance.ts';

const ghost = { max_speed_mps: 2.86, steps_count: 60, elapsed_ms: 30230, observed_distance_m: 50.8, target_distance_m: 50, motion_permission: 'granted', motion_samples: 900, motion_gaps: 0, interrupted: false };
test('persisted Ghost run supplies stride and cadence without fabricating acceleration', () => {
  const p = profilePerformance([], [ghost]);
  assert.equal(p.speed, 2.86);
  assert.equal(p.acceleration, null);
  assert.equal(p.stride, 50 / 60);
  assert.equal(p.cadence, 60 * 60000 / 30230);
});
test('mixed runs preserve duel measurements and select largest valid values', () => {
  const p = profilePerformance([{ max_speed_mps: 8, max_accel_mps2: 4, step_length_m_avg: 1.2, steps_count: 30, time_ms: 10000 }], [ghost]);
  assert.deepEqual(p, {speed:8, acceleration:4, stride:1.2, cadence:180});
});
test('unavailable or invalid Ghost motion does not create step metrics', () => {
  for (const row of [{...ghost,motion_permission:'denied'}, {...ghost,steps_count:0}, {...ghost,steps_count:NaN}, {...ghost,elapsed_ms:0}]) {
    const p = profilePerformance([], [row]);
    assert.equal(p.stride,null);
    assert.equal(p.cadence,null);
  }
  assert.deepEqual(profilePerformance([],[]), {speed:null,acceleration:null,stride:null,cadence:null});
});

test('Ghost and duel acceleration share the existing profile quality limits', () => {
  const measured = {...ghost, max_accel_mps2: 5.25, motion_permission: 'denied'};
  assert.equal(profilePerformance([], [measured]).acceleration, 5.25);
  assert.equal(profilePerformance([{max_accel_mps2: 6}], [measured]).acceleration, 6);
  assert.equal(profilePerformance([{max_accel_mps2: 4}], [measured]).acceleration, 5.25);
  for (const value of [null, undefined, 0, .1, -1, 16, NaN, Infinity])
    assert.equal(profilePerformance([], [{...ghost, max_accel_mps2:value}]).acceleration, null);
});
test('only the exact missing Ghost acceleration column authorizes a legacy read', () => {
  const missing = {code:'42703', message:'column ghost_run_sessions.max_accel_mps2 does not exist'};
  assert.equal(isMissingGhostAccelerationRead(400,missing),true);
  for (const status of [0,401,403,404,500]) assert.equal(isMissingGhostAccelerationRead(status,missing),false);
  for (const error of [null,{...missing,code:'42501'},{...missing,message:'column ghost_run_sessions.max_speed_mps does not exist'},{...missing,message:'column duel_results.max_accel_mps2 does not exist'}])
    assert.equal(isMissingGhostAccelerationRead(400,error),false);
});

test('Ghost stride uses the same finish distance as duel, not confirmation overshoot', () => {
 for (const target of [50,60,100]) {
  const steps=Math.ceil(target/2);
  const row={...ghost,target_distance_m:target,observed_distance_m:target+12,steps_count:steps,elapsed_ms:target*200};
  assert.equal(profilePerformance([], [row]).stride,target/steps);
  assert.equal(profilePerformance([{step_length_m_avg:target/steps}], []).stride,target/steps);
 }
 for (const row of [{...ghost,target_distance_m:undefined},{...ghost,target_distance_m:65},{...ghost,observed_distance_m:49},{...ghost,observed_distance_m:NaN}])
  assert.equal(profilePerformance([], [row]).stride,null);
 assert.equal(profilePerformance([], [{...ghost,steps_count:37.5}]).stride,null);
 // Correcting stride does not change cadence or GPS speed.
 assert.equal(profilePerformance([], [ghost]).cadence,60*60000/30230);
});

test('incomplete Ghost motion cannot contribute stride or cadence but preserves GPS metrics', () => {
 for (const patch of [{motion_samples:0},{motion_samples:9},{motion_samples:undefined},{motion_samples:10.5},{motion_samples:Infinity},{motion_gaps:1},{motion_gaps:undefined},{interrupted:true},{interrupted:undefined}]) {
  const p=profilePerformance([], [{...ghost,max_accel_mps2:4,...patch}]);
  assert.equal(p.stride,null);
  assert.equal(p.cadence,null);
  assert.equal(p.speed,ghost.max_speed_mps);
  assert.equal(p.acceleration,4);
 }
 assert.equal(profilePerformance([], [{...ghost,motion_samples:10}]).cadence,ghost.steps_count*60000/ghost.elapsed_ms);
 const duel={steps_count:30,time_ms:10000,step_length_m_avg:1.2};
 assert.equal(profilePerformance([duel],[{...ghost,motion_gaps:1}]).cadence,180);
});

test('explicitly incomplete duel motion cannot inflate profile stride or cadence', () => {
 const row={max_speed_mps:8,max_accel_mps2:4,steps_count:30,time_ms:10000,step_length_m_avg:2.5};
 const incomplete={...row,metrics_json:{motionEvidence:'incomplete',motionGapCount:1}};
 assert.deepEqual(profilePerformance([incomplete],[]),{speed:8,acceleration:4,stride:null,cadence:null});
 assert.equal(profilePerformance([incomplete],[ghost]).stride,50/60);
 for (const metrics_json of [undefined,null,{}, {motionEvidence:'uncertain'}, {motionEvidence:'consistent'}]) {
  const result=profilePerformance([{...row,metrics_json}],[]);
  assert.equal(result.stride,2.5);
  assert.equal(result.cadence,180);
 }
});

test('explicitly empty duel motion cannot contribute profile stride or cadence, even in legacy inconsistent rows', () => {
 for (const target of [50,60,100]) {
  const count=target/2, duration=target*200;
  const row={max_speed_mps:8,max_accel_mps2:4,steps_count:Math.ceil(count),time_ms:duration,step_length_m_avg:target/Math.ceil(count)};
  for(const evidence of [undefined,'consistent','uncertain','incomplete']){
   const absent={...row,metrics_json:{motionSamples:0,motionEvidence:evidence}};
   assert.deepEqual(profilePerformance([absent],[]),{speed:8,acceleration:4,stride:null,cadence:null});
   assert.deepEqual(profilePerformance([absent],[ghost]),{speed:8,acceleration:4,stride:50/60,cadence:60*60000/30230});
  }
  for(const metrics_json of [undefined,null,{}, {motionSamples:120,motionEvidence:'consistent'},{motionSamples:120,motionEvidence:'uncertain'}]){
   assert.deepEqual(profilePerformance([{...row,metrics_json}],[]),{speed:8,acceleration:4,stride:row.step_length_m_avg,cadence:row.steps_count*60000/duration});
  }
  const emptyGhost={...ghost,motion_samples:0};
  assert.deepEqual(profilePerformance([{...row,metrics_json:{motionSamples:0}}],[emptyGhost]),{speed:8,acceleration:4,stride:null,cadence:null});
 }
});


test('historical standalone stride remains readable but cannot become a new finish metric', async () => {
 const {duelObservedStepMetrics}=await import('../src/lib/duelMotionEvidence.ts');
 const row={step_length_m_avg:2};
 for(const steps_count of [undefined,null]){
  assert.equal(profilePerformance([{...row,steps_count}],[]).stride,2);
  assert.equal(profilePerformance([{...row,steps_count}],[]).cadence,null);
 }
 for(const steps_count of [0,-1,1.5,NaN,Infinity,10001])
  assert.equal(profilePerformance([{...row,steps_count}],[]).stride,null);
 for(const metrics_json of [{motionSamples:0},{motionEvidence:'incomplete'}])
  assert.equal(profilePerformance([{...row,metrics_json}],[]).stride,null);
 assert.equal(duelObservedStepMetrics(undefined,2,{}).stepLengthAvgM,undefined);
 assert.equal(duelObservedStepMetrics(undefined,2,{},true).stepLengthAvgM,2);
});

test('legacy contradictory duel aggregates cannot inflate profile stride or cadence',()=>{
 const row={max_speed_mps:8,max_accel_mps2:4,steps_count:30,time_ms:10000,step_length_m_avg:2.5};
 for(const patch of [{motionSamples:9},{motionCoverage:.699},{motionGapCount:1}]){
  const metrics_json={motionEvidence:'consistent',motionSamples:10,motionCoverage:.7,motionGapCount:0,...patch};
  assert.deepEqual(profilePerformance([{...row,metrics_json}],[]),{speed:8,acceleration:4,stride:null,cadence:null});
  const combined=profilePerformance([{...row,metrics_json}],[ghost]);
  assert.equal(combined.stride,50/60);
  assert.equal(combined.cadence,60*60000/30230);
 }
 assert.deepEqual(profilePerformance([{...row,metrics_json:{motionSamples:10,motionCoverage:.7,motionGapCount:0}}],[]),{speed:8,acceleration:4,stride:2.5,cadence:180});
});

test('retired targets cannot set any profile maximum in either mode',()=>{
 const retired={...ghost,target_distance_m:75,observed_distance_m:77,steps_count:30,
   step_length_m_avg:2.5,elapsed_ms:9000,time_ms:9000,max_speed_mps:11,max_accel_mps2:8};
 assert.deepEqual(profilePerformance([retired],[ghost,retired]),profilePerformance([],[ghost]));
});
