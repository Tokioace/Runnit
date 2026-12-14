import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountRouteTraining } from '../src/lib/accountRouteTraining.ts';
import { lengthOf } from '../src/street/geometry.ts';
import { MAX_ACCURACY_M, MAX_LIVE_FIX_AGE_MS } from '../src/lib/sprintGps.ts';

const path = [[0,0],[.001,0]];
const offset = 1_800_000_000_000;
const clock = ms => ({wallMs:offset+ms,monoMs:100+ms,visible:true});
const sample = (ms,m=0) => ({longitude:m/111195,latitude:0,accuracyM:3,timestampMs:offset+ms});
const admission = () => ({...clock(0),sessionSignal:new AbortController().signal,confirmed:true});
const begin = () => createAccountRouteTraining(path,admission());
function started(){
  const run = begin();
  assert.equal(run.fix(sample(0),clock(0)).phase,'running');
  return run;
}

test('training requires a visible, explicitly confirmed live attempt and valid route',()=>{
  for (const bad of [null,[],[[0,0],[0,.0001]],[[0,0],[0,NaN]],[[0,0],[0,1]]])
    assert.throws(()=>createAccountRouteTraining(bad,admission()));
  for (const patch of [{confirmed:false},{confirmed:undefined},{visible:false},{monoMs:-1},{wallMs:NaN},
    {sessionSignal:AbortSignal.abort()},{sessionSignal:undefined}])
    assert.throws(()=>createAccountRouteTraining(path,{...admission(),...patch}));
});

test('pre-admission, future, stale, inaccurate and superseded fixes cannot release the start',()=>{
  const run = begin();
  assert.equal(run.fix(sample(-1),clock(0)).phase,'waiting');
  assert.equal(run.fix(sample(8_000),clock(3_100)).phase,'waiting');
  assert.equal(run.fix(sample(0),clock(3_100)).phase,'waiting');
  for (const [i,accuracyM] of [NaN,-1,0,Infinity,MAX_ACCURACY_M+1].entries())
    assert.equal(run.fix({...sample(3_101+i),accuracyM},clock(3_101+i)).phase,'waiting');
  assert.equal(run.fix(sample(3_104),clock(3_200)).phase,'waiting');
  assert.equal(run.fix({...sample(3_201),latitude:86},clock(3_201)).phase,'waiting');
  assert.equal(run.fix(sample(3_300,20),clock(3_300)).phase,'waiting');
  assert.equal(run.fix(sample(3_400,0),clock(3_400)).phase,'running');
  assert.equal(run.snapshot().elapsedMs,0);
});

test('waiting times out even without callbacks and a stale start cannot release later',()=>{
  const run = begin();
  run.fix(sample(100,50),clock(100));
  const stale = run.tick(clock(4000));
  assert.equal(stale.accuracyM,null);
  assert.equal(stale.fixAgeMs,3900);
  assert.equal(run.tick(clock(44999)).phase,'waiting');
  const stopped = run.fix(sample(45000),clock(45000));
  assert.equal(stopped.phase,'stopped');
  assert.equal(run.fix(sample(45001),clock(45001)),stopped);
});

test('monotonic and wall clocks reject backward steps, invalid values and discontinuity',()=>{
  for (const patch of [{wallMs:offset-1,monoMs:101},{monoMs:99,wallMs:offset+1},
    {wallMs:NaN},{monoMs:Infinity},{wallMs:offset+1251},{wallMs:offset+749}]) {
    const run = started();
    const stopped = run.tick({...clock(1000),...patch});
    assert.equal(stopped.phase,'stopped');
    assert.match(stopped.notice,/Zeitbasis/);
    assert.equal(run.fix(sample(1100,9),clock(1100)),stopped);
  }
  assert.equal(started().tick({...clock(1000),wallMs:offset+1250}).phase,'running');
});

test('watchdog and first callback after a stall both enforce delivery gaps',()=>{
  const run = started();
  const limit = MAX_LIVE_FIX_AGE_MS;
  const edge = run.tick(clock(limit));
  assert.equal(edge.phase,'running');
  assert.equal(edge.elapsedMs,0);
  assert.equal(run.tick(clock(limit+1)).phase,'stopped');
  assert.equal(started().fix(sample(limit,10),clock(limit+1)).phase,'stopped');
  assert.equal(started().fix(sample(limit,10),clock(limit)).phase,'running');
});

test('sensor gaps survive delayed delivery, sub-millisecond rounding and bad fixes',()=>{
  for (const lag of [0.25,1]){
    const run = begin();
    run.fix(sample(0),clock(500));
    run.fix({...sample(2000,9),accuracyM:50},clock(2000));
    const stopped = run.fix(sample(3000+lag,20),clock(3300));
    assert.equal(stopped.phase,'stopped');
    assert.equal(stopped.elapsedMs,null);
  }
  const run = started();
  run.fix({...sample(2000,10),accuracyM:50},clock(2000));
  assert.equal(run.fix(sample(1900,10),clock(2500)).distanceM,0);
  assert.equal(run.tick(clock(3001)).phase,'stopped');
});

test('off-course and implausible fixes terminate, loops cannot finish by standing still',()=>{
  for (const bad of [sample(1000,90),{...sample(1000),latitude:.0001}])
    assert.equal(started().fix(bad,clock(1000)).phase,'stopped');
  const loop = createAccountRouteTraining([...path,path[0]],admission());
  for (let i=0;i<60;i++) assert.equal(loop.fix(sample(i*1000),clock(i*1000)).phase,'running');
  assert.equal(loop.snapshot().distanceM,0);
});

test('background, explicit cancellation and account retirement suppress queued fixes',()=>{
  for (const reason of ['permission','cancelled','session','background','gps']) {
    const run = started();
    assert.equal(run.stop(reason).phase,'stopped');
    assert.equal(run.fix(sample(1000,9),clock(1000)).phase,'stopped');
  }
  assert.equal(started().fix(sample(1000,9),{...clock(1000),visible:false}).phase,'stopped');
  const login = new AbortController();
  const run = createAccountRouteTraining(path,{...admission(),sessionSignal:login.signal});
  run.fix(sample(0),clock(0));
  login.abort();
  const retired = run.snapshot();
  assert.equal(retired.phase,'stopped');
  assert.equal(run.fix(sample(1000,9),clock(1000)),retired);
});

test('course version freezes, terminal GPS estimate has no trace or rank and survives late callbacks until logout',()=>{
  const login = new AbortController();
  const copy = structuredClone(path);
  const run = createAccountRouteTraining(copy,{...admission(),sessionSignal:login.signal});
  copy[1][0] = .002;
  for (let i=0;i<=12;i++) {
    const state = run.fix(sample(1000*i,9.27*i),clock(1000*i+50+i*3));
    assert.ok(Object.isFrozen(state));
    assert.equal(state.elapsedMs,1000*i);
    assert.equal(state.phase,i===12?'finished':'running');
    assert.equal(state.eligibility,'not-eligible');
    assert.doesNotMatch(JSON.stringify(state),/longitude|latitude|points|trace|user_id/i);
  }
  const finished = run.snapshot();
  assert.equal(finished.distanceM,lengthOf(path));
  assert.equal(run.tick(clock(20000)),finished);
  assert.equal(run.fix(sample(21000,200),clock(21000)),finished);
  assert.equal(run.stop(),finished);
  login.abort();
  assert.equal(run.snapshot().phase,'stopped');
  assert.equal(run.snapshot().elapsedMs,null);
});
