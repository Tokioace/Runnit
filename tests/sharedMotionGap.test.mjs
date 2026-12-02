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

test('race motion summaries count missing GO and finish edges identically',()=>{
 for(const [first,last,expected] of [[250,5750,0],[251,5750,1],[250,5749,1],[251,5749,2]]){
  const times=[first];
  for(let t=first+20;t<last;t+=20)times.push(t);
  times.push(last);
  const capture=new DuelMotionCapture(0);
  times.forEach(timestampMs=>capture.push({timestampMs,accelerationMagnitudeMps2:1}));
  const duel=capture.summarize(6000,50);
  const ghost=ghostFinishMotion(times.map(t_ms=>({t_ms,steps:0})),[],0,6000);
  assert.equal(duel.motionGapCount,expected);
  assert.equal(ghost.gaps,expected);
  assert.ok(duel.motionCoverage>0.9);
  if(expected)assert.equal(duel.motionEvidence,'incomplete');
  else assert.notEqual(duel.motionEvidence,'incomplete');
 }
 const sparse=new DuelMotionCapture(0);
 sparse.push({timestampMs:1000,accelerationMagnitudeMps2:1});
 assert.equal(sparse.summarize(2000,50).motionGapCount,1);
 assert.equal(ghostFinishMotion([{t_ms:1000,steps:0}],[],0,2000).gaps,1);
 assert.equal(new DuelMotionCapture(0).summarize(2000,50).motionGapCount,0);
 assert.equal(ghostFinishMotion([],[],0,2000).gaps,0);
});
