import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_MOTION_GAP_MS} from '../src/lib/motionGap.ts';
import {analyzeSprintCadence} from '../src/lib/sprintCadence.ts';
import {DuelMotionCapture} from '../src/lib/duelMotionEvidence.ts';
import {ghostFinishMotion} from '../src/lib/ghostRunSummary.ts';
test('motion observation gap starts strictly above 250 ms',()=>{
 assert.equal(MAX_MOTION_GAP_MS,250);
 for(const delta of [249,250,251]){
  const samples=[0,delta].map(timestampMs=>({timestampMs,accelerationMagnitudeMps2:1}));
  const capture=new DuelMotionCapture(0);
  samples.forEach(s=>capture.push(s));
  const expected=delta>250?1:0;
  assert.equal(analyzeSprintCadence(samples).sensorGapCount,expected);
  assert.equal(capture.summarize(delta,50).motionGapCount,expected);
  assert.equal(ghostFinishMotion(samples.map(s=>({t_ms:s.timestampMs,steps:0})),[],0,delta).gaps,expected);
 }
});
