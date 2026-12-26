import test from 'node:test';
import assert from 'node:assert/strict';
import { accountSprintProfile } from '../src/lib/accountSprintProfile.ts';
import { clearRouteHistory, createRouteRecorder, pinRouteAward, readRouteHistory, rememberedCourses, routeAward, routeGhostTime } from '../src/lib/accountRouteHistory.ts';
import { createAccountRouteTraining } from '../src/lib/accountRouteTraining.ts';
import { atTime, lengthOf, routeTracker } from '../src/street/geometry.ts';
import { courseReplayFrame, courseStops, replayDistance } from '../src/street/motion/replaySections.ts';

const signal = () => new AbortController().signal;
const course = { id: 'local-' + crypto.randomUUID(), meters: 100 };
const state = (elapsedMs, distanceM, phase = 'running') =>
  ({phase, elapsedMs, distanceM, accuracyM:3, eligibility:'not-eligible'});
const start = state(0, 0);
const end = state(10_000, 100, 'finished');
function finish(session, version = course, ms = 10000, first = 10) {
  const record = createRouteRecorder(session, version, signal());
  assert.equal(record(start), false);
  for (let i = 1; i < 10; i++) assert.equal(record(state(i * ms / 10, i === 1 ? first : i*10)), false);
  assert.equal(record(state(ms, 100, 'finished')), true);
  assert.equal(record(end), false);
}

test('the next challenge uses only the current session best for this exact course version',()=>{
  const account=new AbortController();
  const session=account.signal;
  assert.equal(routeGhostTime(session,course),undefined);
  finish(session,course,12000);
  const first=readRouteHistory(session,course).best;
  finish(session,course,10000);
  finish(session,course,11500);
  assert.equal(first.ms,12000);
  assert.equal(routeGhostTime(session,course),10000);
  assert.equal(routeGhostTime(session,{...course,meters:101}),undefined);
  assert.equal(routeGhostTime(session,{...course,id:crypto.randomUUID()}),undefined);
  assert.equal(routeGhostTime(signal(),course),undefined);
  clearRouteHistory(session,course.id);
  assert.equal(routeGhostTime(session,course),undefined);
  finish(session);
  account.abort();
  assert.equal(routeGhostTime(session,course),undefined);
});

test('out-and-back training records the outbound leg before the return, even with an extra outbound waypoint', () => {
  for (const leg of [50,60,100]) for (let degrees=1; degrees<=360; degrees++) {
    const angle = degrees*Math.PI/180;
    const u = Math.cos(angle), v = Math.sin(angle);
    const point = (m,offset=0) => [
      11.582+(m*u-offset*v)/111195/Math.cos(48.135*Math.PI/180),
      48.135+(m*v+offset*u)/111195,
    ];
    const points = [point(0),point(leg/2),point(leg),point(0)];
    const session = signal();
    const version = { id:crypto.randomUUID(), meters:lengthOf(points) };
    const clock = t => ({wallMs:1_800_000_000_000+t,monoMs:t,visible:true});
    const training = createAccountRouteTraining(points, {...clock(0), sessionSignal:session, confirmed:true});
    const record = createRouteRecorder(session, version, signal());
    // Sample one metre beside the route, at 5 m/s, including the turn.
    for (let m=0; m<=leg*2; m+=5) {
      const [longitude,latitude] = point(leg-Math.abs(leg-m),1);
      const now = clock(m*200);
      const fix = training.fix({latitude,longitude,accuracyM:3,timestampMs:now.wallMs},now);
      assert.equal(fix.phase,m===leg*2?'finished':'running');
      assert.ok(Math.abs(fix.distanceM-m)<.01, `${leg} m leg at ${degrees}° and ${m} m, got ${fix.distanceM}`);
      assert.equal(record(fix),m===leg*2);
    }
    const {best, times} = readRouteHistory(session, version);
    assert.deepEqual(times,[leg*400]);
    for (const m of [leg-5,leg,leg+5]) assert.ok(Math.abs(atTime(best.points,m*200)-m)<.01);
  }
});

test('a fast return after a missed turn keeps both recorded traces and the original timestamps', () => {
  const point = m => [m/111195,0];
  const points = [0,50,100,0].map(point);
  for (const [shift,accuracy] of [[300,3],[500,3],[600,3],[500,10]]) {
    const session = signal();
    const version = { id:crypto.randomUUID(), meters:lengthOf(points) };
    const clock = t => ({wallMs:1_800_000_000_000+t,monoMs:t,visible:true});
    const training = createAccountRouteTraining(points, {...clock(0), sessionSignal:session, confirmed:true});
    const record = createRouteRecorder(session, version, signal());
    const server = routeTracker(points);
    let result;
    const timesMs = [0,...Array.from({length:20},(_,i)=>shift+1000*i),20000];
    for (const ms of timesMs) {
      const location = point(100-Math.abs(100-ms/100));
      const fix = training.fix({longitude:location[0],latitude:0,accuracyM:accuracy,timestampMs:clock(ms).wallMs},clock(ms));
      assert.equal(fix.phase,ms===20000?'finished':'running',ms+' '+fix.notice);
      assert.equal(record(fix),ms===20000);
      result = server({point:location,ms,accuracy});
      assert.equal(fix.distanceM,result.m);
      if (ms===10000+shift) assert.ok(Math.abs(result.m-(95+Math.abs(shift-500)/100))<.001);
      if (accuracy===10 && ms===11500) {
        assert.ok(result.turnPending);
        assert.ok(Math.abs(result.m-95)<.001);
      }
      if (ms===(accuracy===10?12000:11000)+shift) {
        assert.ok(Math.abs(result.m-ms/100)<.001);
        assert.equal(result.turnPending,false);
      }
    }
    const {best,times} = readRouteHistory(session,version);
    assert.deepEqual(times,[20000]);
    assert.deepEqual(best.points,result.trace);
    assert.equal(best.points.length,22);
    assert.ok(best.points.every(p=>Object.keys(p).sort().join(',')==='m,ms'));
    assert.ok(Math.abs(best.points[11].m-(95+Math.abs(shift-500)/100))<.001);
    assert.deepEqual(best.points.map(p=>p.ms),timesMs);
  }
});

test('the recorded ghost advances on every short return step within the reported GPS accuracy', () => {
  const point = m => [m/111195,0];
  for (const leg of [50,60,100]) for (const accuracyM of [3,15]) {
    const points = [point(0),point(leg),point(leg-3),point(0)];
    const session = signal();
    const version = { id:crypto.randomUUID(), meters:lengthOf(points) };
    const clock = t => ({wallMs:1_800_000_000_000+t,monoMs:t,visible:true});
    const training = createAccountRouteTraining(points, {...clock(0), sessionSignal:session, confirmed:true});
    const record = createRouteRecorder(session, version, signal());
    for (let m=0; m<=2*leg; m+=2) {
      const now = clock(m*500);
      const [longitude,latitude] = point(leg-Math.abs(leg-m));
      const fix = training.fix({latitude,longitude,accuracyM,timestampMs:now.wallMs},now);
      assert.equal(record(fix),m===2*leg);
    }
    const {best} = readRouteHistory(session, version);
    for (let m=leg-2; m<=leg+16; m++) {
      assert.ok(Math.abs(atTime(best.points,m*500)-m)<.001,`ghost at ${m} m on ${leg} m leg`);
    }
  }
});

test('real training states produce only relative accepted progress, no device times, IDs or route geometry', () => {
  const session = signal();
  const attempt = new AbortController();
  const points = [[0,0],[.001,0]];
  const version = { id:crypto.randomUUID(), points, meters:lengthOf(points), name:'private' };
  const epoch = 1_800_000_000_000;
  const clock = t => ({wallMs:epoch+t, monoMs:t+40, visible:true});
  const training = createAccountRouteTraining(points, {...clock(0), sessionSignal:attempt.signal, confirmed:true});
  const record = createRouteRecorder(session, version, attempt.signal);
  const fix = (t, longitude, accuracyM = 3) => record(training.fix({
    longitude, latitude:0, accuracyM, timestampMs:epoch+t,
  }, clock(t)));
  assert.equal(fix(0, .0004), false); // waiting away from A
  assert.equal(fix(1000, 0), false);
  assert.equal(fix(1500, .0001, 40), false);
  assert.equal(fix(2000, 0), false); // accepted pause
  for (let i = 1; i < 10; i++) {
    assert.equal(fix(2000+i*1000, i/10000), false);
    assert.equal(fix(2000+i*1000, i/10000), false);
  }
  assert.deepEqual(readRouteHistory(session, version), {times:[]});
  assert.equal(fix(12000, .001), true);
  attempt.abort();
  const {best, times} = readRouteHistory(session, version);
  assert.deepEqual(times, [11000]);
  assert.deepEqual(Object.keys(best).sort(), ['ms','points']);
  assert.equal(best.ms, 11000);
  assert.equal(best.points.length, 12);
  assert.deepEqual(best.points.slice(0,2), [{m:0, ms:0},{m:0, ms:1000}]);
  assert.deepEqual(best.points.at(-1), {m:version.meters, ms:11000});
  for (const p of best.points) assert.deepEqual(Object.keys(p).sort(), ['m','ms']);
  assert.equal(atTime(best.points, 500), 0);
  assert.equal(atTime(best.points, 11000), version.meters);
});

test('a reopened course keeps quarter labels, the final fix and the original best trace through an interrupted retry', () => {
  const session=signal();
  const version={...course,meters:100.2};
  const recorder=createRouteRecorder(session,version,signal());
  const samples=[[0,0],[2000,10],[3333,19.1],[5200,32],[8000,50],[10000,70],[12000,80],[14000,90],[16000,100.2]];
  for(const [ms,m] of samples) {
    const finished=ms===16000;
    assert.equal(recorder(state(ms,m,finished?'finished':'running')),finished);
  }
  const retry=new AbortController();
  const partial=createRouteRecorder(session,version,retry.signal);
  partial(start);
  partial(state(2000,15));
  retry.abort();
  assert.equal(partial(state(16000,100.2,'finished')),false);
  const {best,times}=readRouteHistory(session,version);
  assert.deepEqual(times,[16000]);
  const stops=courseStops(best.points,version.meters,best.ms);
  assert.equal(stops.length,5);
  // Interpolation at the rounded crossing alone would display 25.0 m.
  assert.equal(stops[1].time,4194);
  assert.equal(replayDistance(atTime(best.points,4194)),'25,0 m');
  const frame=ms=>courseReplayFrame(best.points,stops,ms);
  assert.equal(frame(4194).label,'25,1 m');
  for(const {m,time} of stops){
    assert.deepEqual(frame(time),{m,label:replayDistance(m)});
  }
  assert.equal(frame(4193).m,atTime(best.points,4193));
  assert.equal(frame(4195).m,atTime(best.points,4195));
  assert.equal(frame(15999).label,'vor dem Ziel');
  assert.equal(frame(16000).label,'100,2 m');
  assert.equal(frame(15999).label,'vor dem Ziel');
  assert.deepEqual(best.points,samples.map(([ms,m])=>({ms,m})));
  assert.deepEqual(readRouteHistory(session,version).best,best);
});

test('newest five times and fastest ghost are independent snapshots, ties keep the prior ghost', () => {
  const session = signal();
  finish(session);
  const snapshot = readRouteHistory(session, course);
  finish(session, course, 10000, 9);
  for (let ms=11000; ms<=17000; ms+=1000) finish(session, course, ms);
  const history = readRouteHistory(session, course);
  assert.deepEqual(snapshot.times, [10000]);
  assert.deepEqual(history.times, [17000,16000,15000,14000,13000]);
  assert.deepEqual(history.best, snapshot.best);
  history.times.length = 0;
  history.best.points[0].m = 90;
  assert.equal(readRouteHistory(session, course).best.points[0].m, 0);
  finish(session, course, 9000);
  const updated = readRouteHistory(session, course);
  assert.equal(updated.best.ms, 9000);
  assert.deepEqual(updated.times, [9000,17000,16000,15000,14000]);
  assert.equal(snapshot.best.ms, 10000);
});

test('bad starts, reversals, stale gaps, impossible pace, wrong finishes and stopped states retire the entire trace', () => {
  const session = signal();
  finish(session);
  const before = readRouteHistory(session, course);
  for (const bad of [
    null, state(2000, 10, 'waiting'), state(2000, 10, 'stopped'), state(2000, 10, 'unknown'),
    state(2000, 10, 'finished'), state(1000, 11), state(999, 10), state(4001, 12),
    state(2000, 9), state(2000, NaN), state(2000, Infinity), state(2000, 30), state(2000, 26),
    state(-1, 11), state(NaN, 11), state(1001.5, 11), state(1_800_000_000_000, 11),
    {...state(2000, 15), eligibility:'eligible'}, {...state(2000, 15), accuracyM:Infinity},
    {...state(2000, 15), accuracyM:null},
    ...[NaN,Infinity,15,23,101].map(returnLimitM=>({...state(2000,15), returnLimitM})),
  ]) {
    const record = createRouteRecorder(session, course, signal());
    record(start);
    record(state(1000, 10));
    assert.equal(record(bad), false);
    for (let i=2; i<10; i++) record(state(i*1000, i*10));
    assert.equal(record(end), false);
  }
  for (const bad of [state(1, 0), state(0, 1), end]) {
    const record = createRouteRecorder(session, course, signal());
    assert.equal(record(bad), false);
    record(start);
    for (let i=1; i<10; i++) record(state(i*1000, i*10));
    assert.equal(record(end), false);
  }
  for (const bad of [state(10000, 99, 'finished'), state(10000, 101, 'finished'), state(9000, 100, 'finished')]) {
    const record = createRouteRecorder(session, course, signal());
    for (let i=0; i<10; i++) record(state(i*1000, i*10));
    assert.equal(record(bad), false);
    assert.equal(record(end), false);
  }
  const tooFast = createRouteRecorder(session, course, signal());
  for (let i=0; i<10; i++) tooFast(state(i*850, i*10));
  assert.equal(tooFast(state(8200, 100, 'finished')), false);
  assert.deepEqual(readRouteHistory(session, course), before);
});

test('retired signals, invalid versions and a mismatched course length never admit a complete run', () => {
  const version = {...course, id:crypto.randomUUID()};
  for (const [session, attempt, route] of [
    [AbortSignal.abort(), signal(), version], [signal(), AbortSignal.abort(), course],
    [signal(), signal(), {...course, id:'bad'}], [signal(), signal(), {...course, meters:101}],
  ]) {
    const record = createRouteRecorder(session, route, attempt);
    for (let i=0; i<10; i++) record(state(i*1000, i*10));
    assert.equal(record(end), false);
    assert.deepEqual(readRouteHistory(session, route), {times:[]});
  }
});

test('attempt cancellation, replacement, version deletion and session rotation suppress queued callbacks', () => {
  const owner = new AbortController();
  const session = owner.signal;
  const fork = {...course, id:crypto.randomUUID(), parent:course.id};
  finish(session);
  finish(session, fork);
  assert.deepEqual(readRouteHistory(signal(), course), {times:[]});
  assert.deepEqual(readRouteHistory(session, {...course, meters:101}), {times:[]});
  for (const retire of ['cancel','replace','delete','logout']) {
    const attempt = new AbortController();
    const record = createRouteRecorder(session, course, attempt.signal);
    for (let i=0; i<10; i++) record(state(i*1000, i*10));
    if (retire === 'cancel') attempt.abort();
    if (retire === 'replace') finish(session, fork);
    if (retire === 'delete') clearRouteHistory(session, course.id);
    if (retire === 'logout') owner.abort();
    assert.equal(record(end), false);
    assert.deepEqual(readRouteHistory(session, course).times, ['cancel','replace'].includes(retire) ? [10000] : []);
    assert.equal(!!readRouteHistory(session, fork).best, retire !== 'logout');
  }
  assert.equal(createRouteRecorder(session, course, signal())(end), false);
  assert.deepEqual(readRouteHistory(signal(), fork), {times:[]});
});

test('remembered training summaries stay inside one login and contain no route or replay data', () => {
  const first = new AbortController(), second = signal();
  const id = crypto.randomUUID();
  const own = {id, meters:100}, shared = {...own,id:'shared-'+id};
  const active = createRouteRecorder(first.signal, own, signal());
  active(start);
  assert.deepEqual(rememberedCourses(first.signal), []);
  finish(first.signal, own);
  finish(first.signal, own, 12000);
  finish(first.signal, shared, 11000);
  const rows = rememberedCourses(first.signal);
  assert.deepEqual(rows, [
    {...shared,lastMs:11000,bestMs:11000},
    {...own,lastMs:12000,bestMs:10000},
  ]);
  rows[1].bestMs = 1;
  assert.deepEqual(rememberedCourses(second), []);
  finish(second, own, 13000);
  clearRouteHistory(first.signal, shared.id);
  assert.deepEqual(rememberedCourses(first.signal), [{...own,lastMs:12000,bestMs:10000}]);
  first.abort();
  assert.deepEqual(rememberedCourses(first.signal), []);
  assert.deepEqual(rememberedCourses(second), [{...own,lastMs:13000,bestMs:13000}]);
});

test('opening an old course does not turn it into the newest training, but finishing it again does', () => {
  const session=signal();
  const a={...course,id:crypto.randomUUID()}, b={...course,id:crypto.randomUUID()};
  const c={...course,id:'shared-'+a.id};
  for (const version of [a,b,c]) finish(session,version);
  const ids=()=>rememberedCourses(session).map(row=>row.id);
  assert.deepEqual(ids(),[c.id,b.id,a.id]);
  assert.ok(readRouteHistory(session,a).best);
  assert.deepEqual(ids(),[c.id,b.id,a.id]);
  const cancelled=new AbortController();
  const record=createRouteRecorder(session,b,cancelled.signal);
  record(start);
  cancelled.abort();
  assert.equal(record(end),false);
  assert.deepEqual(ids(),[c.id,b.id,a.id]);
  finish(session,a,13000);
  assert.deepEqual(ids(),[a.id,c.id,b.id]);
  assert.deepEqual(rememberedCourses(session)[0],{...a,lastMs:13000,bestMs:10000});
  clearRouteHistory(session,c.id);
  assert.deepEqual(ids(),[a.id,b.id]);
});

test('25 versions per session, reads refresh recency and failed recordings do not evict', () => {
  const session = signal();
  const versions = Array.from({length:26}, () => ({...course, id:crypto.randomUUID()}));
  for (const version of versions.slice(0,25)) finish(session, version);
  const latest = versions.at(-1);
  for (const version of [latest, {...latest,id:'invalid'}, {...latest,meters:NaN}, {...latest,meters:49},
      {...latest,meters:50001}]) {
    const record = createRouteRecorder(session, version, signal());
    assert.equal(record(end), false);
  }
  assert.ok(readRouteHistory(session, versions[0]).best);
  assert.equal(rememberedCourses(session).length,25);
  assert.equal(rememberedCourses(session).at(-1).id,versions[0].id);
  finish(session, latest);
  assert.equal(rememberedCourses(session)[0].id,latest.id);
  assert.equal(rememberedCourses(session).at(-1).id,versions[0].id);
  assert.equal(rememberedCourses(session).some(row=>row.id===versions[1].id),false);
  assert.deepEqual(readRouteHistory(session, versions[1]), {times:[]});
  for (const version of versions.filter((_, i) => i !== 1)) assert.ok(readRouteHistory(session, version).best);
});

test('50 km at 10 Hz stays bounded, preserves both endpoints and checks omitted samples', () => {
  const session = signal();
  const long = {...course, meters:50000};
  const record = createRouteRecorder(session, long, signal());
  for (let i=0; i<100000; i++) record(state(i*100, i/2));
  assert.equal(record(state(10_000_000, 50000, 'finished')), true);
  const {points} = readRouteHistory(session, long).best;
  assert.ok(points.length <= 4096 && points.length > 2048);
  assert.deepEqual(points[0], {m:0, ms:0});
  assert.deepEqual(points.at(-1), {m:50000, ms:10_000_000});
  assert.equal(atTime(points, 2_000_000), 10000);
  assert.ok(points.every((p,i) => !i || (p.ms > points[i-1].ms && p.m >= points[i-1].m)));
  const broken = createRouteRecorder(session, course, signal());
  for (let i=0; i<10000; i++) broken(state(i, i===4097 ? 0 : i/100));
  assert.equal(broken(end), false);
  assert.deepEqual(readRouteHistory(session, course), {times:[]});
});

test('EXPLORER derives once from completed opt-in training and never changes sprint evidence',()=>{
  const login=new AbortController(), other=signal();
  const profile=()=>accountSprintProfile([],[],1800000000000,login.signal);
  const before=profile();
  assert.equal(before.medals.length,7);
  assert.equal(before.medals.at(-1).id,'route');
  assert.equal(before.medals.at(-1).earned,false);
  assert.equal(pinRouteAward(login.signal,true),false);
  const record=createRouteRecorder(login.signal,course,signal());
  record(start);
  record(state(1000,10));
  assert.equal(profile().xp,0);
  finish(login.signal);
  const first=profile();
  assert.deepEqual(first.medals.filter(m=>m.earned).map(m=>m.name),['EXPLORER']);
  assert.equal(first.xp,50);
  assert.equal(pinRouteAward(login.signal,true),true);
  assert.deepEqual(routeAward(other),{earned:false,pinned:false});
  for(const field of ['records','recent','dna','speeds'])assert.deepEqual(first[field],before[field]);
  finish(login.signal);
  const second={...course,id:crypto.randomUUID()};
  finish(login.signal,second);
  assert.deepEqual(profile(),first);
  clearRouteHistory(login.signal,course.id);
  assert.deepEqual(routeAward(login.signal),{earned:true,pinned:true});
  clearRouteHistory(login.signal,second.id);
  assert.deepEqual(profile(),before);
  assert.deepEqual(routeAward(login.signal),{earned:false,pinned:false});
  finish(login.signal);
  assert.deepEqual(routeAward(login.signal),{earned:true,pinned:false});
  assert.ok(pinRouteAward(login.signal,true));
  login.abort();
  assert.deepEqual(profile(),before);
  assert.equal(pinRouteAward(login.signal,true),false);
  assert.deepEqual(routeAward(login.signal),{earned:false,pinned:false});
});

test('sharing an immutable route never mixes its training history with a private identifier',()=>{
 const session=signal()
 const id=crypto.randomUUID()
 const version={id:'shared-'+id,meters:100}
 finish(session,version)
 assert.equal(readRouteHistory(session,version).best.ms,10000)
 for(const prefix of ['','local-'])assert.equal(readRouteHistory(session,{id:prefix+id,meters:100}).best,undefined)
});
