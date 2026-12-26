import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceLiveGpsSprint, createGpsSprint, syntheticPoint } from '../src/lib/sprintGps.ts';
import { primeGpsSprint } from '../src/lib/gpsField.ts';
import { confirmedDuelReplay, recordedSprint, sprintDeltaSeconds, keepSprintGhost, getSprintGhost, sameSprintGhost, replayOpponent, ghostKey, removeAccountGhost } from '../src/lib/sprintGhost.ts';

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
  assert.deepEqual(run.points.slice(0,3), [{ms:0,m:0},{ms:1000,m:5},{ms:2000,m:15}]);
  assert.ok(run.points.every((p,i) => !i || p.ms > run.points[i-1].ms));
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
  assert.equal(getSprintGhost('one',60,'account'),null);
  assert.equal(keepSprintGhost('one',60,run,'account'),true);
  assert.equal(getSprintGhost('two',60,'account'),null);
  assert.deepEqual(getSprintGhost('one',60,'account'),run);
  const {signal}=new AbortController();
  const pinned={owner:'one',distance:60,session:signal,run:getSprintGhost('one',60,'account')};
  const best={...run,timeMs:run.timeMs-100,points:run.points.map(({ms,m})=>({ms:ms===run.timeMs?ms-100:ms,m}))};
  assert.equal(keepSprintGhost('one',60,best,'account'),true);
  assert.deepEqual(getSprintGhost('one',60,'account'),best);
  assert.deepEqual(replayOpponent('one',60,signal,pinned),run);
  assert.equal(getSprintGhost('two',60),null);
  assert.equal(getSprintGhost('one',50),null);
  const [key]=local.keys();
  assert.ok(!local.get(key).includes('latitude'));
  local.set(key,'{broken');
  assert.equal(getSprintGhost('one',60),null);
  globalThis.localStorage.setItem=()=>{throw new Error('denied')};
  assert.equal(keepSprintGhost('one',60,run),false);
});

test('the local Ghost comparison excludes expired sessions, mismatched races and private fields',()=>{
  const session=new AbortController();
  const {state,trace}=finish(60);
  const run=recordedSprint(state,trace);
  const pinned={owner:'one',distance:60,session:session.signal,
    run:{...run,name:'private',points:run.points.map(p=>({...p,latitude:42}))}};
  const read=(ref)=>replayOpponent('one',60,session.signal,ref);
  assert.deepEqual(read(pinned),run);
  for(const ref of [null,{...pinned,owner:'two'},{...pinned,distance:50},
    {...pinned,session:new AbortController().signal},{...pinned,session:undefined},
    {...pinned,run:{...run,timeMs:0}},
    {...pinned,run:{...run,points:run.points.map((point,i)=>i===2?{...point,m:60}:point)}}])
    assert.equal(read(ref),undefined);
  assert.equal(replayOpponent('one',60,undefined,{...pinned,session:undefined}),undefined);
  session.abort();
  assert.equal(read(pinned),undefined);
});

test('duel replay is local to one uninterrupted run and never extrapolated from server times',async()=>{
  const { createDuelReplay }=await import('../src/lib/sprintGhost.ts');
  const [clean, resumed, untouched] = Array.from({length:3}, () => createDuelReplay());
  const start = 100000;
  let state = primeGpsSprint(createGpsSprint(60, start), syntheticPoint(0, start, 3));
  for (let m=5;m<=75;m+=10) {
    const ms = start + 1000 + (m - 5) * 100;
    state = advanceLiveGpsSprint(state, syntheticPoint(m, ms, 3), ms);
    assert.equal(clean.result,null);
    clean.observe(state);
    resumed.observe(state,Number(m>=35));
  }
  assert.equal(clean.result.timeMs,6500);
  assert.deepEqual(clean.result.points.at(-1),{ms:6500,m:60});
  assert.equal(resumed.result,null);
  assert.equal(untouched.result,null);
  clean.locationError(2); // A late callback cannot revoke a complete replay.
  assert.equal(clean.issue,null);
  assert.equal(clean.result.timeMs,6500);
  assert.equal(resumed.issue,'interrupted');
  assert.equal(untouched.issue,null);
});

test('an explicit location failure survives recovery without retaining any partial replay',async()=>{
  const {createDuelReplay}=await import('../src/lib/sprintGhost.ts');
  const {state}=finish(100);
  for(const [code,issue] of [[1,'permission'],[2,'location'],[3,'location'],[0,'location']]){
    const replay=createDuelReplay();
    replay.locationError(code);
    replay.locationError(code===1?2:1);
    replay.observe(state,1);
    assert.deepEqual(JSON.parse(JSON.stringify(replay)),{result:null,issue});
  }
});

test('an own result unlocks only the matching live trace and keeps it through the final result read',()=>{
  const {state,trace}=finish(60);
  const run=recordedSprint(state,trace);
  assert.equal(confirmedDuelReplay('matched',60,undefined,run),undefined);
  assert.equal(confirmedDuelReplay('completed',60,undefined,run),undefined);
  const waiting=confirmedDuelReplay('matched',60,run.timeMs,run);
  assert.equal(waiting,run);
  const reading=confirmedDuelReplay('completed',60,undefined,run,waiting);
  assert.equal(reading,run);
  assert.equal(confirmedDuelReplay('completed',60,run.timeMs,run,reading),run);
  assert.equal(confirmedDuelReplay('completed',60,undefined,structuredClone(run),waiting),undefined);
  assert.equal(confirmedDuelReplay('matched',60,undefined,run,waiting),undefined);
});

test('a time alone, a mismatch, lost access or an aborted race cannot retain a personal replay',()=>{
  const {state,trace}=finish(60);
  const run=recordedSprint(state,trace);
  for(const status of ['matched','completed']){
    assert.equal(confirmedDuelReplay(status,60,run.timeMs,null,run),undefined);
    assert.equal(confirmedDuelReplay(status,60,run.timeMs+1,run,run),undefined);
    assert.equal(confirmedDuelReplay(status,100,run.timeMs,run,run),undefined);
  }
  for(const status of ['loading','abandoned','unavailable','unexpected']){
    assert.equal(confirmedDuelReplay(status,60,run.timeMs,run,run),undefined);
  }
});

test('missing replay explains start evidence, GPS gaps and missing samples without exporting fixes',async()=>{
  const {createDuelReplay}=await import('../src/lib/sprintGhost.ts');
  const {state}=finish(100);
  for(const [changes,reason] of [
    [{origin:{...state.origin,timestampMs:state.startedAtMs+1}},'start'],
    [{observationGapCount:1},'gap'],
    [{},'incomplete'],
  ]){
    const replay=createDuelReplay();
    replay.observe({...state,...changes});
    assert.equal(replay.result,null);
    assert.equal(replay.issue,reason);
    assert.deepEqual(JSON.parse(JSON.stringify(replay)), {result:null,issue:reason});
  }
});

test('street results attach measured progress, gate competition on both eligible rows',async()=>{
  const { readFileSync }=await import('node:fs');
  const read=file=>readFileSync(new URL('../src/'+file,import.meta.url),'utf8');
  const finish=read('components/race/DuelFinishScreen.tsx');
  const solo=read('screens/GhostRunScreen.tsx');
  assert.match(finish,/const comparable = mine\?\.eligible === 1 && other\?\.eligible === 1;/);
  assert.match(finish,/opponentMs=\{comparable \? other.time_ms : undefined\}/);
  assert.match(finish,/points=\{consistent \? replay.points : undefined\}/);
  assert.match(solo,/id=\{saveStatus === 'saved' \? saveIdRef.current \?\? '' : ''\}/);
  assert.match(solo,/if \(needsGhost\) return;/);
  assert.match(solo,/opponentMs=\{recorded \? rival\?\.timeMs : undefined\}/);
});

test('a brief pause just under the line is not a premature crossing in the replay',async()=>{
  const {readFileSync}=await import('node:fs')
  const screen=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8')
  assert.match(screen,/distance_m: next\.distanceM,/)
  assert.match(screen,/gps: gpsTraceRef.current.map\(fix => \(\{ \.\.\.fix, distance_m: safeNumber\(fix.distance_m\)/)
  const start=100000
  let state=primeGpsSprint(createGpsSprint(60,start),syntheticPoint(0,start,3))
  const trace=[]
  for(const distance of [6,12,18,24,30,36,42,48,54,59.999,59.999,63,66]){
    const ms=(trace.length+1)*1000
    state=advanceLiveGpsSprint(state,syntheticPoint(distance,start+ms,3),start+ms)
    trace.push({decision:state.lastDecision,t_ms:ms,distance_m:state.distanceM})
  }
  assert.ok(state.finishTimestampMs)
  assert.equal(recordedSprint(state,trace.map(f=>({...f,distance_m:Number(f.distance_m.toFixed(2))}))),null)
  assert.ok(recordedSprint(state,trace))
})

test('account Ghost rejects a premature finish on read and write and preserves pre-finish holds and reversals', t => {
  const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const trace=meters=>({timeMs:8000,points:meters.map((m,i)=>({ms:i*1600,m}))})
  const damaged=trace([0,14,26,60,54,60])
  let stored=JSON.stringify(damaged)
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>stored,setItem:(_,data)=>{stored=data}
  }})
  t.after(()=>{ if(prior)Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage })
  assert.equal(getSprintGhost('runner',60,'account'),null)
  assert.equal(keepSprintGhost('runner',60,damaged,'account'),false)
  assert.equal(stored,JSON.stringify(damaged))
  const valid=trace([0,14,26,26,24,60])
  assert.equal(keepSprintGhost('runner',60,valid,'account'),true)
  assert.deepEqual(getSprintGhost('runner',60,'account'),valid)
})

test('equal finish times do not identify the same training ghost',()=>{
  const run={timeMs:8000,points:[0,15,30,45,60].map((m,i)=>({m,ms:i*2000}))};
  assert.ok(sameSprintGhost(run,structuredClone(run)));
  assert.equal(sameSprintGhost(run,null),false);
  for(const field of ['m','ms']){
    const changed=structuredClone(run);
    changed.points[1][field]++;
    assert.equal(sameSprintGhost(run,changed),false);
  }
  const shorter=structuredClone(run);
  shorter.points.splice(2,1);
  assert.equal(sameSprintGhost(run,shorter),false);
});

function removalFixture(t,distance=60){
  const {state,trace}=finish(distance)
  const run=recordedSprint(state,trace)
  const login=new AbortController()
  const pinned={owner:'one',distance,session:login.signal,run}
  const key=ghostKey('one',distance,'account')
  const local=new Map([[key,JSON.stringify(run)]])
  const calls=[]
  const storage={
    getItem:k=>local.get(k)??null,
    removeItem:k=>{calls.push(k);local.delete(k)}
  }
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage})
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage})
  const remove=()=>removeAccountGhost('one',distance,login.signal,pinned)
  return {key,local,calls,storage,login,pinned,remove}
}

for(const distance of [50,60,100])test('remove just the confirmed account Ghost at '+distance+' m',t=>{
  const {key,local,calls,remove}=removalFixture(t,distance)
  for(const untouched of [ghostKey('two',distance,'account'),ghostKey('one',distance,'street'),
    ghostKey('one',distance===50?60:50,'account'),ghostKey('one',75,'account'),'records']){
    local.set(untouched,local.get(key))
  }
  const expected=new Map(local)
  expected.delete(key)
  assert.equal(remove(),'removed')
  assert.deepEqual(local,expected)
  assert.equal(remove(),'changed')
  assert.deepEqual(calls,[key])
})

test('confirmation cannot transfer to another runner, login, distance or replacement with equal time',t=>{
  const {pinned,login,local,key,calls,remove}=removalFixture(t)
  local.set(ghostKey('two',60,'account'),local.get(key))
  assert.equal(removeAccountGhost('two',60,login.signal,pinned),'changed')
  assert.equal(removeAccountGhost('one',60,new AbortController().signal,pinned),'changed')
  assert.equal(removeAccountGhost('one',100,login.signal,pinned),'changed')
  assert.equal(removeAccountGhost('one',60,login.signal,null),'changed')
  for(const field of ['m','ms']){
    const replacement=structuredClone(pinned.run)
    replacement.points[1][field]++
    local.set(key,JSON.stringify(replacement))
    assert.equal(remove(),'changed')
    assert.deepEqual(getSprintGhost('one',60,'account'),replacement)
  }
  local.set(key,JSON.stringify(pinned.run))
  login.abort()
  assert.equal(remove(),'changed')
  assert.deepEqual(calls,[])
})

test('recheck storage before removal, then never delete a replacement during readback',t=>{
  const {local,key,calls,storage,pinned,remove}=removalFixture(t)
  const original=local.get(key)
  const replacement=structuredClone(pinned.run)
  replacement.points[2].m++
  const read=storage.getItem
  storage.getItem=k=>{
    const value=read(k)
    local.set(key,JSON.stringify(replacement))
    return value
  }
  assert.equal(remove(),'changed')
  assert.deepEqual(calls,[])
  storage.getItem=read
  local.set(key,original)
  storage.removeItem=k=>{calls.push(k);local.set(key,JSON.stringify(replacement))}
  assert.equal(remove(),'changed')
  assert.deepEqual(calls,[key])
  assert.deepEqual(getSprintGhost('one',60,'account'),replacement)
})

test('unreadable storage, refused writes and silent failures never report successful removal',t=>{
  const {local,key,storage,remove}=removalFixture(t)
  const original=local.get(key)
  local.set(key,'{broken')
  assert.equal(remove(),'failed')
  assert.equal(local.get(key),'{broken')
  local.set(key,original)
  storage.removeItem=()=>{}
  assert.equal(remove(),'failed')
  storage.removeItem=()=>{throw Error('denied')}
  assert.equal(remove(),'failed')
  storage.getItem=()=>{throw Error('denied')}
  assert.equal(remove(),'failed')
  assert.equal(local.get(key),original)
})
