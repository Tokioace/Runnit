import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceLiveGpsSprint, createGpsSprint, syntheticPoint } from '../src/lib/sprintGps.ts';
import { primeGpsSprint } from '../src/lib/gpsField.ts';
import { recordedSprint, replayMeters, sprintDeltaSeconds, keepSprintGhost, getSprintGhost } from '../src/lib/sprintGhost.ts';

function finish(distance) {
  const start = 100000;
  let state = primeGpsSprint(createGpsSprint(distance, start), syntheticPoint(0, start, 3));
  const trace = [];
  for (let m = 5; m <= distance + 15; m += 10) {
    const ms = 1000 + (m - 5) * 100;
    state = advanceLiveGpsSprint(state, syntheticPoint(m, start + ms, 3), start + ms);
    trace.push({ t_ms: ms, distance_m: +state.distanceM.toFixed(2), decision: state.lastDecision });
  }
  return {state, trace};
}

for (const distance of [50,60,100]) test('measured Ghost '+distance+' m ends on confirmed interpolation, not the last fix', () => {
  const {state,trace} = finish(distance);
  const run = recordedSprint(state, [{decision:'out-of-order', t_ms:null},...trace]);
  assert.equal(run.timeMs, 500 + distance * 100);
  assert.deepEqual(run.points.at(-1), {ms:run.timeMs, m:distance});
  assert.equal(replayMeters(run,-5), 0);
  assert.equal(replayMeters(run,500), 2.5);
  assert.equal(replayMeters(run,1500), 10);
  assert.equal(replayMeters(run,105000), distance);
  assert.equal(recordedSprint({...state,finishTimestampMs:null},trace), null);
  assert.equal(recordedSprint({...state,observationGapCount:1},trace), null);
  assert.equal(recordedSprint(state,trace.slice(0,-1)), null);
});

test('compare against the first measured split, hide stale or untrusted deltas', () => {
  const {state,trace} = finish(60);
  const ghost=recordedSprint(state,trace);
  const live={...state,distanceM:10,finishTimestampMs:null,lastAccepted:{timestampMs:state.startedAtMs+2000}};
  assert.equal(sprintDeltaSeconds(ghost,live,2700),0.5);
  assert.equal(sprintDeltaSeconds(ghost,{...live,distanceM:20},2700),-0.5);
  assert.equal(sprintDeltaSeconds(ghost,live,5001),null);
  assert.equal(sprintDeltaSeconds(ghost,{...live,lastDecision:'invalid-sample'},2400),null);
  assert.equal(sprintDeltaSeconds(ghost,{...live,observationGapCount:1},2400),null);
});

test('only fastest complete device ghost per runner and active distance, fail closed on storage errors', t => {
  const local = new Map();
  const prior = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    setItem:(key,v)=>local.set(key,v),getItem:key=>local.get(key)
  }});
  t.after(()=>{ if(prior) Object.defineProperty(globalThis,'localStorage',prior); else delete globalThis.localStorage; });
  const {state,trace}=finish(60);
  const run=recordedSprint(state,trace);
  assert.equal(keepSprintGhost('one',60,{...run,points:run.points.map(p=>({...p,latitude:42}))}),true);
  assert.equal(keepSprintGhost('one',60,{...run,timeMs:0}),false);
  assert.equal(keepSprintGhost('one',75,run),false);
  assert.equal(keepSprintGhost('one',60,{...run,points:[run.points[0],run.points.at(-1)]}),false);
  assert.equal(keepSprintGhost('one',60,{timeMs:run.timeMs*2,points:run.points.map(({ms,m})=>({ms:ms*2,m}))}),true);
  assert.deepEqual(getSprintGhost('one',60),run);
  assert.equal(getSprintGhost('two',60),null);
  assert.equal(getSprintGhost('one',50),null);
  const [key]=local.keys();
  assert.ok(!local.get(key).includes('latitude'));
  local.set(key,'{broken');
  assert.equal(getSprintGhost('one',60),null);
  globalThis.localStorage.setItem=()=>{throw new Error('denied')};
  assert.equal(keepSprintGhost('one',60,run),false);
});
