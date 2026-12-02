import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { syntheticPoint, createGpsSprint, advanceLiveGpsSprint } from '../src/lib/sprintGps.ts';
import { primeGpsSprint } from '../src/lib/gpsField.ts';
import { createDuelGpsMeasurement, advanceDuelGpsMeasurement, duelGpsMetrics, resumeDuelGpsMeasurement } from '../src/lib/duelGpsMeasurement.ts';

const start = 1700000000000;
const fix = (m, ms, accuracy = 3) => syntheticPoint(m, start + ms, accuracy);
const apply = (s, m, ms, delay = 0) => advanceDuelGpsMeasurement(s, fix(m, ms), start + ms + delay);

test('fresh start anchor is used; stale and post-start anchors are not', () => {
  assert.equal(createDuelGpsMeasurement(50,start,fix(0,-1000)).usedPrestartFix,true);
  for (const anchor of [fix(0,-3001),fix(0,1),fix(0,-1,16)]) {
    const state = createDuelGpsMeasurement(50,start,anchor);
    assert.equal(state.usedPrestartFix,false);
    assert.equal(state.sprint.origin,null);
  }
});

test('out of order, stale, future, poor accuracy and impossible jumps cannot advance distance', () => {
  let state = createDuelGpsMeasurement(50,start,fix(0,0));
  state = apply(state, 5,1000);
  const distance = state.sprint.distanceM;
  for (const [sample,received] of [[fix(10,900),start+1200],[fix(10,2000),start+5001],
    [fix(10,3000),start+2999],[fix(10,2000,30),start+2000],[fix(100,2000),start+2000],
    [{...fix(10,2000),latitude:NaN},start+2000]]) {
    state = advanceDuelGpsMeasurement(state,sample,received);
    assert.equal(state.sprint.distanceM,distance);
    assert.equal(state.sprint.lastAccepted.timestampMs,start+1000);
  }
  assert.equal(state.sprint.rejectedSamples,6);
  assert.equal(state.staleFixes,2);
});

test('back-and-forth displacement cannot accumulate a false 50 m finish', () => {
  let s = createDuelGpsMeasurement(50,start,fix(0,0));
  for(let i=1;i<=30;i++) s=apply(s,i%2?5:0,i*1000);
  assert.equal(s.sprint.finishTimestampMs,null);
  assert.ok(s.sprint.distanceM < 0.001);
});

test('confirmed finish uses interpolated fix timestamps, not arrival or confirmation time', () => {
  let s=createDuelGpsMeasurement(50,start,fix(0,0));
  for(let i=1;i<=4;i++) s=apply(s,i*10,i*1000,500);
  s=apply(s,49,5000,500);
  s=apply(s,51,6000,500);
  assert.equal(s.sprint.finishTimestampMs,null);
  s=apply(s,60,7000,900);
  assert.ok(Math.abs(s.sprint.finishTimestampMs-(start+5500))<=1);
  const metrics=duelGpsMetrics(s,25);
  assert.equal(metrics.metricsJson.verification,'unverified');
  assert.equal(metrics.metricsJson.stepCounterVersion,'live-peak-sprint-v1');
  assert.equal(metrics.metricsJson.samplesUsed,8);
  assert.equal(metrics.metricsJson.avgAccuracyM,3);
  assert.ok(metrics.maxSpeedMps>=9.9);
  assert.doesNotMatch(JSON.stringify(metrics),/latitude|longitude|timestampMs/);
  const after=apply(s,70,8000);
  assert.equal(after.sprint.finishTimestampMs,s.sprint.finishTimestampMs);
  assert.equal(after.sprint.lastDecision,'already-finished');
});

test('live overlay uses the shared measurement and completes outside the state updater', () => {
  const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
  const overlay=source.slice(source.indexOf('function RaceOverlay('));
  assert.match(overlay,/timestampMs: pos\.timestamp/);
  assert.match(overlay,/finishCallbackRef\.current\(next\.sprint\.finishTimestampMs/);
  assert.doesNotMatch(overlay,/onFinish\(Date\.now\(\)/);
  assert.doesNotMatch(overlay,/setAcceptedDistanceM/);
});

for (const target of [50, 75, 100]) {
  test('Ghost and duel share identical live GPS decisions over ' + target + ' m', () => {
    const anchor = fix(0,0);
    let ghost = primeGpsSprint(createGpsSprint(target,start),anchor);
    let duel = createDuelGpsMeasurement(target,start,anchor);
    const observations = [
      [fix(5,1000),start+1000],
      [fix(8,1500),start+4501], // stale callback
      [fix(8,2000),start+1999], // future fix
      [fix(8,2000,30),start+2000],
      [{...fix(8,2000),latitude:NaN},start+2000],
      [fix(10,2000),start+2300],
      [fix(8,1500),start+2500], // out of order
      [fix(30,6000),start+6500], // accepted observation gap
      ...Array.from({length: 12}, (_,i) => [fix(35+i*8,7000+i*1000),start+7500+i*1000]),
    ];
    for (const [sample,received] of observations) {
      ghost = advanceLiveGpsSprint(ghost,sample,received);
      duel = advanceDuelGpsMeasurement(duel,sample,received);
      assert.deepEqual(duel.sprint,ghost);
    }
    assert.equal(duel.staleFixes,2);
    assert.equal(ghost.observationGapCount,1);
    assert.equal(ghost.longestObservationGapMs,4000);
    assert.notEqual(ghost.finishTimestampMs,null);
  });
}

test('explicit duel interruption keeps its own boundary and resets acceleration without double-counting gaps', () => {
  for (const nextMs of [7000,10000]) {
    let duel = createDuelGpsMeasurement(50,start,fix(0,0));
    for (let i=1;i<=4;i++) duel=apply(duel,i*10,i*1000);
    duel=apply(duel,49,5000);
    duel=apply(duel,51,6000);
    assert.equal(duel.sprint.beyondTargetCount,1);
    const maxSpeed = duel.sprint.maxSpeedMps;
    const maxAccel = duel.sprint.maxAccelMps2;
    duel=resumeDuelGpsMeasurement(duel,start+6500);
    duel=apply(duel,52,6500);
    assert.equal(duel.staleFixes,1);
    assert.equal(duel.resumeAfterMs,start+6500);
    duel=apply(duel,55,nextMs);
    assert.equal(duel.sprint.finishTimestampMs,null);
    assert.equal(duel.sprint.crossingTimestampMs,start+nextMs);
    assert.equal(duel.sprint.crossingIntervalMs,null);
    assert.equal(duel.sprint.observationGapCount ?? 0,nextMs===10000 ? 1 : 0);
    assert.equal(duel.sprint.maxSpeedMps,maxSpeed);
    assert.equal(duel.sprint.maxAccelMps2,maxAccel);
    assert.equal(duel.sprint.previousSpeedMps,null);
    assert.equal(duel.resumeAfterMs,undefined);
    duel=apply(duel,60,nextMs+1000);
    assert.equal(duel.sprint.finishTimestampMs,start+nextMs);
    assert.equal(duel.sprint.maxAccelMps2,maxAccel);
  }
});
