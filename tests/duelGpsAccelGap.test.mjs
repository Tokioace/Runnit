import test from 'node:test';
import assert from 'node:assert/strict';
import {createDuelGpsMeasurement,advanceDuelGpsMeasurement,duelGpsMetrics} from '../src/lib/duelGpsMeasurement.ts';
import {observedGpsAcceleration,syntheticPoint,createGpsSprint,advanceLiveGpsSprint} from '../src/lib/sprintGps.ts';
import {primeGpsSprint} from '../src/lib/gpsField.ts';
const start=1700000000000;
const fix=(m,t)=>syntheticPoint(m,start+t);
const advance=(s,m,t)=>advanceDuelGpsMeasurement(s,fix(m,t),start+t);
function initial(){
 let s=createDuelGpsMeasurement(50,start,fix(0,0));
 s=advance(s,4,1000);
 return advance(s,10,2000);
}
test('a gap resets the acceleration baseline but preserves distance and prior peak',()=>{
 const before=initial();
 const gap=advance(before,14,6000);
 assert.equal(gap.sprint.lastDecision,'accepted');
 assert.ok(Math.abs(gap.sprint.distanceM-14)<.001);
 assert.equal(gap.sprint.previousSpeedMps,null);
 assert.equal(gap.sprint.maxAccelMps2,before.sprint.maxAccelMps2);
 const first=advance(gap,16,6200);
 assert.ok(Math.abs(first.sprint.previousSpeedMps-10)<.001);
 assert.equal(first.sprint.maxAccelMps2,before.sprint.maxAccelMps2);
 const second=advance(first,18.2,6400);
 assert.ok(Math.abs(second.sprint.maxAccelMps2-5)<.001);
 assert.equal(duelGpsMetrics(second,10).maxAccelMps2,second.sprint.maxAccelMps2);
});
test('the three second boundary remains eligible for acceleration comparison',()=>{
 const before=initial();
 const exact=advance(before,10,5000);
 assert.equal(exact.sprint.previousSpeedMps,0);
 assert.ok(exact.sprint.maxAccelMps2>=before.sprint.maxAccelMps2);
 const longer=advance(before,10,5001);
 assert.equal(longer.sprint.previousSpeedMps,null);
 assert.equal(longer.sprint.maxAccelMps2,before.sprint.maxAccelMps2);
});
test('a rejected GPS fix does not reset the last accepted baseline',()=>{
 const before=initial();
 const rejected=advanceDuelGpsMeasurement(before,fix(15,3000),start+7000);
 assert.equal(rejected.sprint.lastDecision,'invalid-sample');
 assert.equal(rejected.sprint.previousSpeedMps,before.sprint.previousSpeedMps);
 assert.equal(rejected.sprint.maxAccelMps2,before.sprint.maxAccelMps2);
 const next=advance(rejected,18,3000);
 assert.ok(Math.abs(next.sprint.previousSpeedMps-8)<.001);
 assert.ok(Math.abs(next.sprint.maxAccelMps2-2)<.001);
});

test('Ghost and duel calculate the same speed and acceleration from one evaluator',()=>{
 for(const target of [50,75,100]){
  const anchor=fix(0,0);
  let ghost=primeGpsSprint(createGpsSprint(target,start),anchor);
  let duel=createDuelGpsMeasurement(target,start,anchor);
  const points=[[4,1000],[10,2000],[14,6000],[16,6200],[18.2,6400]];
  for(const [m,t] of points){
   const sample=fix(m,t);
   ghost=advanceLiveGpsSprint(ghost,sample,start+t);
   duel=advanceDuelGpsMeasurement(duel,sample,start+t);
   assert.deepEqual(duel.sprint,ghost);
  }
  assert.ok(Math.abs(ghost.previousSpeedMps-11)<.001);
  assert.ok(Math.abs(ghost.maxAccelMps2-5)<.001);
  assert.equal(duelGpsMetrics(duel,10).maxAccelMps2,ghost.maxAccelMps2);
 }
});

 test('Ghost and duel distinguish missing acceleration evidence from measured zero',()=>{
 for(const target of [50,75,100]){
  const anchor=fix(0,0);
  let duel=createDuelGpsMeasurement(target,start,anchor);
  let ghost=primeGpsSprint(createGpsSprint(target,start),anchor);
  const update=(m,t)=>{
   duel=advance(duel,m,t);
   ghost=advanceLiveGpsSprint(ghost,fix(m,t),start+t);
   assert.deepEqual(duel.sprint,ghost);
  };
  update(0,1000);
  assert.equal(duelGpsMetrics(duel,0).maxAccelMps2,undefined);
  assert.equal(ghost.hasAccelerationObservation,undefined);
  update(0,2000);
  assert.equal(duelGpsMetrics(duel,0).maxAccelMps2,0);
  update(5,3000);
  assert.equal(duelGpsMetrics(duel,0).maxAccelMps2,ghost.maxAccelMps2);
  update(25,7000);
  assert.equal(duelGpsMetrics(duel,0).maxAccelMps2,ghost.maxAccelMps2);
 }
});

 test('shared acceleration validation preserves raw duel precision and rounded Ghost export', async()=>{
 const {ghostTraceDiagnostics}=await import('../src/lib/ghostRunSummary.ts');
 const duel=createDuelGpsMeasurement(50,start,fix(0,0));
 for(const [observed,value,expected] of [[false,0,null],[true,NaN,null],[true,Infinity,null],[true,0,0],[true,4.123456,4.123456]]){
  const sprint={...duel.sprint,hasAccelerationObservation:observed,maxAccelMps2:value};
  assert.equal(observedGpsAcceleration(sprint),expected);
  assert.equal(duelGpsMetrics({...duel,sprint},0).maxAccelMps2,expected??undefined);
  assert.equal(ghostTraceDiagnostics(sprint,0,null).maxAccelMps2,expected===null?null:Number(expected.toFixed(2)));
 }
});

test('unequal GPS intervals recover constant acceleration using interval midpoint separation',()=>{
 for(const target of [50,75,100]){
  for(const [firstMs,secondMs] of [[1000,200],[200,1000],[600,600],[700,1300]]){
   for(const signedAccel of [2,-2]){
    // Exact straight-line quadratic displacement: v0=5 m/s, constant a.
    const distance=t=>5*t+0.5*signedAccel*t*t;
    const anchor=fix(0,0);
    let ghost=primeGpsSprint(createGpsSprint(target,start),anchor);
    let duel=createDuelGpsMeasurement(target,start,anchor);
    for(const t of [firstMs,firstMs+secondMs]){
     const sample=fix(distance(t/1000),t);
     ghost=advanceLiveGpsSprint(ghost,sample,start+t);
     duel=advanceDuelGpsMeasurement(duel,sample,start+t);
     assert.deepEqual(duel.sprint,ghost);
    }
    assert.ok(Math.abs(ghost.maxAccelMps2-2)<1e-8);
    assert.ok(Math.abs(duelGpsMetrics(duel,0).maxAccelMps2-2)<1e-8);
    assert.deepEqual([ghost.peakAccelerationInterval.startOffsetMs,ghost.peakAccelerationInterval.middleOffsetMs,ghost.peakAccelerationInterval.endOffsetMs],[0,firstMs,firstMs+secondMs]);
   }
  }
 }
});
test('a speed baseline without its acquisition interval cannot fabricate acceleration',()=>{
 const state=advanceLiveGpsSprint(primeGpsSprint(createGpsSprint(50,start),fix(0,0)),fix(4,1000),start+1000);
 for(const offset of [undefined,NaN,Infinity,1000,2000]){
  const missing={...state,previousSpeedStartOffsetMs:offset};
  const next=advanceLiveGpsSprint(missing,fix(10,2000),start+2000);
  assert.equal(observedGpsAcceleration(next),null);
  assert.equal(next.peakAccelerationInterval,undefined);
  assert.equal(next.previousSpeedStartOffsetMs,1000);
 }
});
