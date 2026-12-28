import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountRouteTraining } from '../src/lib/accountRouteTraining.ts';
import { lengthOf, routeTracker } from '../src/street/geometry.ts';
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

test('a missed turn pauses comparisons without adding distance, losing time or changing the trace',()=>{
  const points=[0,50,100,0].map(m=>[m/111195,0]);
  const training=createAccountRouteTraining(points,admission());
  const follow=routeTracker(points);
  for(let ms=0;ms<=40500;ms=ms===0?500:ms+1000){
    const m=ms/200;
    const observation={...sample(ms,100-Math.abs(100-m)),accuracyM:15};
    const state=training.fix(observation,clock(ms));
    const result=follow({point:[observation.longitude,0],ms,accuracy:15});
    const pending=ms>=20500&&ms<=23500;
    assert.equal(state.turnPending,pending,`training at ${ms} ms`);
    assert.equal(result.turnPending,pending,`shared tracker at ${ms} ms`);
    assert.equal(state.distanceM,result.m);
    assert.equal(state.elapsedMs,ms);
    assert.equal(state.phase,ms===40500?'finished':'running');
    assert.deepEqual(result.trace.at(-1),{m:result.m,ms});
    if(pending)assert.ok(Math.abs(result.m-97.5)<.001);
    if(ms===24500)assert.ok(Math.abs(result.m-122.5)<.001);
  }
});

test('a faster GPS callback alone cannot clear an unresolved direction',()=>{
  const points=[0,50,0].map(m=>[m/111195,0]);
  const training=createAccountRouteTraining(points,admission());
  for(let m=0;m<=48;m+=6)training.fix(sample(m*200,m),clock(m*200));
  const fix=(t,m)=>training.fix(sample(t,m),clock(t));
  assert.equal(fix(10600,47).turnPending,true);
  assert.equal(fix(10700,47).turnPending,true);
  const resumed=fix(11700,49);
  assert.equal(resumed.turnPending,false);
  assert.ok(Math.abs(resumed.distanceM-49)<.001);
});

test('a measured turn, a normal stop and repeated fixes at a loop start do not pause comparisons',()=>{
  const points=[0,50,0].map(m=>[m/111195,0]);
  const training=createAccountRouteTraining(points,admission());
  let ms=0;
  for(const m of [0,0,10,20,20,30,40,50,50,49,48,47,45,40,30,20,10,0]){
    const state=training.fix(sample(ms,m),clock(ms));
    assert.equal(state.turnPending,false);
    assert.equal(state.phase,ms===17000?'finished':'running');
    ms+=1000;
  }
});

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

test('only fresh fixes outside the automatic start radius expose guidance and no position',()=>{
  const run = begin();
  const waiting = run.fix({...sample(1,32.6),accuracyM:5},clock(1));
  assert.equal(waiting.phase,'waiting');
  assert.deepEqual(waiting.approach,{distanceM:33,bearingDeg:270,radiusM:8});
  assert.ok(Object.isFrozen(waiting.approach));
  assert.equal(waiting.distanceM,0);
  assert.equal(waiting.elapsedMs,null);
  assert.equal(run.fix({...sample(2,31),accuracyM:25},clock(2)).approach,undefined);
  assert.equal(run.fix(sample(3,-10),clock(3)).approach.bearingDeg,90);
  const start = run.fix({...sample(4,-7.9),accuracyM:5},clock(4));
  assert.equal(start.phase,'running');
  assert.equal(start.elapsedMs,0);
  assert.equal(start.approach,undefined);
  const cancelled=begin();
  cancelled.fix(sample(10,32.6),clock(10));
  assert.equal(cancelled.stop().approach,undefined);
});

test('waiting times out even without callbacks and a stale start cannot release later',()=>{
  const run = begin();
  run.fix(sample(100,50),clock(100));
  const stale = run.tick(clock(4000));
  assert.equal(stale.accuracyM,null);
  assert.equal(stale.approach,undefined);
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

test('only private training accepts a directed finish crossing between observations, timed at the later fix',()=>{
  for (const [x,y] of [[1,0],[0,-1],[-.6,.8]]) {
    const point = m => [m*x/111195,m*y/111195];
    const line = [point(0),point(100)];
    const run = createAccountRouteTraining(line,admission());
    const standard = routeTracker(line);
    for (const [i,m] of [0,10,20,30,40,50,60,70,80,90,98,108].entries()) {
      const ms = i*1000;
      const [longitude,latitude] = point(m);
      const current = run.fix({...sample(ms),longitude,latitude},clock(ms));
      const observe = () => standard({point:point(m),accuracy:3,ms});
      if (m<100) {
        assert.equal(current.phase,'running');
        assert.equal(observe().trace.length,i+1);
      } else {
        assert.throws(observe,/Strecke verlassen/);
        assert.equal(current.phase,'finished');
        assert.equal(current.distanceM,lengthOf(line));
        assert.equal(current.elapsedMs,11000);
        assert.equal(current.eligibility,'not-eligible');
      }
    }
  }
});

test('passing beside B, skipping a bend or jumping beyond reach cannot release the finish',()=>{
  const point = (m,n=0) => [m/111195,n/111195];
  const line = [point(0),point(100)];
  const bend = [point(0),point(90),point(90,10),point(100,10)];
  for (const [route,offsetM,x,y,ms,reason] of [
    [line,6,108,6,11000,/Strecke verlassen/],
    [line,0,120,0,11000,/Unplausible/],
    [bend,0,108,10,11000,/Kurve/],
  ]) {
    const run = createAccountRouteTraining(route,admission());
    for (let i=0;i<=9;i++) {
      assert.equal(run.fix({...sample(i*1000,10*i),latitude:offsetM/111195},clock(i*1000)).phase,'running');
    }
    if (route===line) assert.equal(run.fix({...sample(10000,98),latitude:offsetM/111195},clock(10000)).phase,'running');
    const state = run.fix({...sample(ms,x),latitude:y/111195},clock(ms));
    assert.equal(state.phase,'stopped');
    assert.match(state.notice,reason);
  }
});

test('private training keeps no replay and supports more than 15000 observations at different rates',()=>{
  for (const [interval,step] of [[1000,3],[100,.3]]) {
    const line = [[0,0],[16000*step/111195,0]];
    const run = createAccountRouteTraining(line,admission());
    const tracker = routeTracker(line,'private-training');
    for (let i=0;i<=16000;i++) {
      const ms = i*interval;
      const gps = sample(ms,step*i);
      const state = run.fix(gps,clock(ms));
      assert.equal(tracker({point:[gps.longitude,0],accuracy:3,ms}).trace.length,0);
      if (state.phase==='finished') break;
      assert.equal(state.phase,'running');
    }
    assert.equal(run.snapshot().phase,'finished');
    assert.equal(run.snapshot().distanceM,lengthOf(line));
  }
});

test('the training time limit uses monotonic elapsed time from A, including ticks without fixes',()=>{
  const run = begin();
  const start = 10_000;
  const end = start+12*60*60*1000;
  for (let ms=start;ms<end;ms+=3000)
    assert.equal(run.fix(sample(ms),clock(ms)).phase,'running');
  assert.equal(run.tick(clock(end-1)).phase,'running');
  const stopped = run.tick(clock(end));
  assert.equal(stopped.phase,'stopped');
  assert.match(stopped.notice,/Trainingslimit/);
  assert.equal(run.fix(sample(end,1),clock(end)),stopped);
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
