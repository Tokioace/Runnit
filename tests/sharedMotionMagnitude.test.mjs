import test from 'node:test';
import assert from 'node:assert/strict';
import {isValidAccelerationMagnitude} from '../src/lib/motionMagnitude.ts';
import {DuelMotionCapture,motionEventSample} from '../src/lib/duelMotionEvidence.ts';
import {analyzeSprintCadence} from '../src/lib/sprintCadence.ts';
test('shared magnitude boundaries preserve capture and cadence validation',()=>{
 for(const value of [-Infinity,-1,-0,0,199.999,200,201,Infinity,NaN]){
  const expected=Number.isFinite(value)&&value>=0&&value<200;
  const sample={timestampMs:100,accelerationMagnitudeMps2:value};
  assert.equal(isValidAccelerationMagnitude(value),expected);
  assert.equal(new DuelMotionCapture(0).push(sample),expected);
  assert.equal(analyzeSprintCadence([sample]).rejectedSamples,expected?0:1);
 }
 assert.equal(motionEventSample({timeStamp:100,acceleration:{x:200,y:0,z:0}},1000,100),null);
 assert.equal(motionEventSample({timeStamp:100,acceleration:{x:0,y:0,z:0}},1000,100)?.accelerationMagnitudeMps2,0);
});
