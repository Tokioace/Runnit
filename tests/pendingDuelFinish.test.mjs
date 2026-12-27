import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasPendingDuelFinish, parsePendingFinish, rememberPendingFinish, readPendingFinish, readPendingDuelId, forgetPendingFinish, pruneRaceRecoveryStorage } from '../src/lib/pendingDuelFinish.ts';
import { SPRINT_STEP_COUNTER_VERSION } from '../src/lib/liveStepPeaks.ts';
const userId='00000000-0000-4000-8000-000000000011';
const other='00000000-0000-4000-8000-000000000012';
const duelId='00000000-0000-4000-8000-000000000001';
const newer='00000000-0000-4000-8000-000000000002';
const startedAt=Date.now()-10000;
const payload={userId,duelId,startedAt,timeMs:6000,targetDistanceM:50,metrics:{stepsCount:25,raw:[1],metricsJson:{verification:'verified',latitude:30,motionRaw:[1],motionEvidence:'consistent',motionCoverage:.8,stepCounterVersion:SPRINT_STEP_COUNTER_VERSION}}};
test('only bounded identity/time and allowlisted aggregates survive reload',()=>{
 const p=parsePendingFinish(payload,userId,duelId);
 assert.equal(p.timeMs,6000); assert.equal(p.metrics.stepsCount,25);
 assert.deepEqual(p.metrics.metricsJson,{motionCoverage:.8,stepCounterVersion:SPRINT_STEP_COUNTER_VERSION,motionEvidence:'consistent',verification:'unverified'});
 assert.doesNotMatch(JSON.stringify(p),/latitude|motionRaw|"raw"/);
 for(const bad of [{...payload,timeMs:NaN},{...payload,timeMs:-1},{...payload,targetDistanceM:500},{...payload,startedAt:Date.now()-15000000},{...payload,startedAt:Date.now()+10000}])
   assert.equal(parsePendingFinish(bad,userId,duelId),null);
 assert.equal(parsePendingFinish(payload,other,duelId),null);
 assert.equal(parsePendingFinish(payload,userId,newer),null);
});
test('storage is account scoped, and a late cleanup cannot erase a newer finish',()=>{
 const store=new Map();
 globalThis.window={localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 try {
  assert.equal(rememberPendingFinish(payload),true);
  assert.equal(hasPendingDuelFinish(userId),true);
  assert.equal(hasPendingDuelFinish(other),false);
  const restored = readPendingFinish(userId,duelId);
  assert.equal(restored.timeMs,6000);
  assert.equal(restored.metrics.metricsJson.stepCounterVersion,SPRINT_STEP_COUNTER_VERSION);
  assert.equal(restored.metrics.metricsJson.verification,'unverified');
  assert.equal(readPendingFinish(other,duelId),null);
  assert.equal(rememberPendingFinish({...payload,duelId:newer}),false);
  assert.equal(readPendingDuelId(userId),duelId);
  // An older app can still replace the slot before late cleanup arrives.
  store.set('runnit:pending-finish:v1:'+userId,JSON.stringify({...payload,duelId:newer}));
  forgetPendingFinish(userId,duelId);
  assert.equal(readPendingFinish(userId,newer).timeMs,6000);
  forgetPendingFinish(userId,newer); assert.equal(readPendingFinish(userId,newer),null);
 } finally { delete globalThis.window; }
});
test('a missing active key can recover only the signed-in runner’s pending duel ID without writing storage',()=>{
 const prefix='runnit:pending-finish:v1:';
 const sprint='runnit:pending-finish:v2:';
 const localStart=Date.now()-10000;
 const own={...payload,startedAt:localStart,targetDistanceM:75};
 const store=new Map([[prefix+userId,JSON.stringify(own)]]);
 const calls=[];
 globalThis.window={localStorage:{
  getItem:key=>{calls.push(key);return store.get(key)??null;},
  setItem:()=>calls.push('write'), removeItem:()=>calls.push('delete'),
 }};
 try {
  assert.equal(readPendingDuelId(userId),duelId);
  assert.equal(readPendingDuelId(other),null);
  assert.equal(readPendingDuelId('invalid'),null);
  assert.deepEqual(calls,[prefix+userId,sprint+userId,prefix+other,sprint+other]);
  // Another tab can replace a pending measurement while the status read is in flight.
  for(const targetDistanceM of [50,60,100]){
   store.set(prefix+userId,JSON.stringify({...own,duelId:newer,targetDistanceM,
    startedAt:localStart-5*3600000,measurementStartedAt:localStart}));
   assert.equal(readPendingFinish(userId,duelId),null);
   assert.equal(readPendingDuelId(userId),newer);
   assert.equal(readPendingFinish(userId,newer).targetDistanceM,targetDistanceM);
  }
  assert.ok(calls.every(key=>[prefix+userId,sprint+userId,prefix+other,sprint+other].includes(key)));
 } finally {delete globalThis.window;}
});
test('a pending hint never deletes malformed, foreign or expired records or trusts partial IDs',()=>{
 const now=Date.now();
 let raw,reads=0,writes=0;
 globalThis.window={localStorage:{
  getItem:()=>{reads++;return raw;},setItem:()=>writes++,removeItem:()=>writes++,
 }};
 try {
  const inputs=['{broken','null',null,...[
   {duelId}, {...payload,userId:other}, {...payload,duelId:'not-a-uuid'}, {...payload,duelId:[duelId]},
   {...payload,startedAt:now-4*3600000-1}, {...payload,measurementStartedAt:now+10000},
   {...payload,targetDistanceM:'75'}, {...payload,timeMs:0},
  ].map(value=>JSON.stringify(value))];
  for(raw of inputs) assert.equal(readPendingDuelId(userId),null);
  assert.equal(reads,2*inputs.length);
  assert.equal(writes,0);
  globalThis.window.localStorage.getItem=()=>{throw Error('denied');};
  assert.equal(readPendingDuelId(userId),null);
 } finally {delete globalThis.window;}
 assert.equal(readPendingDuelId(userId),null);
});
test('startup and reads remove expired or malformed pending finishes without erasing valid accounts',()=>{
 const prefix='runnit:pending-finish:v1:';
 const third='00000000-0000-4000-8000-000000000013';
 const fourth='00000000-0000-4000-8000-000000000014';
 const now=Date.now(), fresh={...payload,startedAt:now-10000};
 const stale={...fresh,startedAt:now-4*3600000-1};
 const store=new Map([
  [prefix+userId,JSON.stringify(stale)],
  [prefix+other,JSON.stringify({...fresh,userId:other,duelId:newer})],
  [prefix+third,'{broken'],
  [prefix+fourth,JSON.stringify({...fresh,userId:third})],
  ['runnit:active-duel:v1:'+userId,duelId],
  ['runnit:active-duel:v1:'+third,'invalid-local-value'],
  ['runnit:active-duel:v1:'+fourth,''],
  ['sb-test-auth-token','opaque'],
 ]);
 const storage={get length(){return store.size},key:i=>[...store.keys()][i]??null,getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 globalThis.window={localStorage:storage};
 try{
  pruneRaceRecoveryStorage(now);
  assert.deepEqual([...store.keys()],[prefix+other,'runnit:active-duel:v1:'+userId,'sb-test-auth-token']);
  assert.equal(readPendingFinish(other,duelId),null);
  assert.equal(readPendingFinish(other,newer).timeMs,fresh.timeMs);
  store.set(prefix+userId,JSON.stringify(stale));
  assert.equal(readPendingFinish(userId,newer),null);
  assert.equal(store.has(prefix+userId),false);
  store.set(prefix+userId,'{broken');
  assert.equal(readPendingFinish(userId,duelId),null);
  assert.equal(store.has(prefix+userId),false);
  const localStart=now-10000;
  store.set(prefix+userId,JSON.stringify({...fresh,startedAt:localStart-5*3600000,measurementStartedAt:localStart}));
  pruneRaceRecoveryStorage(now);
  assert.equal(readPendingFinish(userId,duelId).measurementStartedAt,localStart);
  // A concurrent replacement observed before removal is not discarded.
  store.set(prefix+userId,JSON.stringify(stale));
  let reads=0;
  storage.getItem=k=>{
   if(k===prefix+userId && ++reads===2)store.set(k,JSON.stringify(fresh));
   return store.get(k)??null;
  };
  assert.equal(readPendingFinish(userId,duelId),null);
  assert.equal(JSON.parse(store.get(prefix+userId)).startedAt,fresh.startedAt);
  // One blocked removal does not prevent subsequent cleanup; valid hints remain.
  const blocked='runnit:active-duel:v1:'+third, removable='runnit:active-duel:v1:'+fourth;
  store.set(blocked,'bad');store.set(removable,'bad');
  storage.removeItem=k=>{if(k===blocked)throw Error('denied');store.delete(k);};
  pruneRaceRecoveryStorage(now);
  assert.equal(store.get(blocked),'bad');
  assert.equal(store.has(removable),false);
  assert.equal(store.get('runnit:active-duel:v1:'+userId),duelId);
 }finally{delete globalThis.window;}
 const main=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
 assert.equal((main.match(/pruneRaceRecoveryStorage\(\)/g)||[]).length,1);
 assert.ok(main.indexOf('pruneRaceRecoveryStorage()')<main.indexOf('ReactDOM.createRoot('));
});
test('private browsing / unavailable storage falls back safely',()=>{
 globalThis.window={get localStorage(){throw Error('denied')}};
 try {assert.equal(rememberPendingFinish(payload),false);assert.equal(readPendingFinish(userId,duelId),null);assert.doesNotThrow(()=>forgetPendingFinish(userId,duelId));assert.doesNotThrow(()=>pruneRaceRecoveryStorage());}
 finally { delete globalThis.window; }
});
test('integration saves before RPC, restores only matched server context and guards duplicate submissions',()=>{
 const s=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 assert.match(s,/const saved = rememberPendingFinish\(payload\);\s*setUnsavedFinishId\(saved \|\| street \? null : payload.duelId\);\s*void sendFinishedTime\(payload\)/);
 assert.match(s,/serverStart === pending.startedAt/);
 assert.match(s,/sessionData.session\?\.user.id !== payload.userId/);
 assert.match(s,/if \(finishSubmittingRef.current\?\.duelId === payload.duelId \|\| !stillCurrent\(\)\) return;\s*const releaseWrite = duelWriteGate.current.tryAcquire\(payload.duelId\);/);
 assert.match(s,/forgetPendingFinish\(authUser.id, row.id\)/);
});

test('pending recovery preserves only an explicitly recorded supported step counter version',()=>{
 for(const version of [SPRINT_STEP_COUNTER_VERSION,undefined,null,'legacy-walking','future-counter',42,{version:SPRINT_STEP_COUNTER_VERSION}]){
  const input={...payload,metrics:{...payload.metrics,stepsCount:0,metricsJson:{...payload.metrics.metricsJson,stepCounterVersion:version}}};
  const restored=parsePendingFinish(input,userId,duelId);
  assert.equal(restored.metrics.stepsCount,0);
  assert.equal(restored.metrics.metricsJson.verification,'unverified');
  assert.equal(Object.hasOwn(restored.metrics.metricsJson,'stepCounterVersion'),version===SPRINT_STEP_COUNTER_VERSION);
  if(version===SPRINT_STEP_COUNTER_VERSION)assert.equal(restored.metrics.metricsJson.stepCounterVersion,version);
 }
});

test('calibrated pending finish uses local measurement age, not server clock offset',()=>{
 const now=1800000000000;
 const localStart=now-10000;
 for(const offset of [-5*3600000,-30000,-3000,0,3000,30000,5*3600000]){
  const candidate={...payload,startedAt:localStart+offset,measurementStartedAt:localStart};
  const restored=parsePendingFinish(candidate,userId,duelId,now);
  assert.equal(restored.startedAt,localStart+offset);
  assert.equal(restored.measurementStartedAt,localStart);
  assert.equal(restored.timeMs,payload.timeMs);
  assert.equal(restored.metrics.metricsJson.verification,'unverified');
  assert.equal(parsePendingFinish(restored,userId,duelId,now+1000).timeMs,payload.timeMs);
 }
});
test('local measurement age retains existing bounds and rejects malformed explicit epochs',()=>{
 const now=1800000000000, maxAge=4*3600000;
 const candidate={...payload,startedAt:now-10000};
 for(const localStart of [NaN,Infinity,-Infinity,null,'1800000000000',now-maxAge-1,now+2001-payload.timeMs]){
  assert.equal(parsePendingFinish({...candidate,measurementStartedAt:localStart},userId,duelId,now),null);
 }
 for(const localStart of [now-maxAge,now+2000-payload.timeMs]){
  assert.equal(parsePendingFinish({...candidate,measurementStartedAt:localStart},userId,duelId,now).measurementStartedAt,localStart);
 }
 const legacy=parsePendingFinish(candidate,userId,duelId,now);
 assert.equal(legacy.startedAt,candidate.startedAt);
 assert.equal(Object.hasOwn(legacy,'measurementStartedAt'),false);
 assert.equal(parsePendingFinish({...candidate,startedAt:now-maxAge-1},userId,duelId,now),null);
 assert.equal(parsePendingFinish({...candidate,startedAt:now+2001-payload.timeMs},userId,duelId,now),null);
});
test('local epoch survives storage roundtrip without changing persisted server identity',()=>{
 const store=new Map();
 globalThis.window={localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 try{
  const localStart=Date.now()-10000;
  for(const offset of [-5*3600000,30000]){
   const candidate={...payload,startedAt:localStart+offset,measurementStartedAt:localStart};
   assert.equal(rememberPendingFinish(candidate),true);
   const restored=readPendingFinish(userId,duelId);
   assert.equal(restored.startedAt,candidate.startedAt);
   assert.equal(restored.measurementStartedAt,localStart);
   assert.equal(restored.timeMs,candidate.timeMs);
   assert.equal(readPendingFinish(other,duelId),null);
   forgetPendingFinish(userId,duelId);
  }
 }finally{delete globalThis.window;}
});
test('live handoff records the actual GPS epoch while retry keeps canonical server identity and unchanged RPC',()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/const timeMs = Math.max\(1, endedAt - \(race.measurementStartedAt \?\? race.startedAt\)\);/);
 assert.match(source,/timeMs: Math.round\(timeMs\), startedAt: race.startedAt,\s*measurementStartedAt: race.measurementStartedAt \?\? race.startedAt,/);
 assert.match(source,/serverStart === pending.startedAt &&\s*pending.targetDistanceM === targetDistanceM/);
 assert.match(source,/submitDuelResult\(supabase, payload.duelId, payload.timeMs, payload.metrics, access\)/);
});


test('recovery drops malformed step counts without discarding the measured time',()=>{
 for(const stepsCount of [1.5,10001,2147483648,-1,NaN,Infinity]){
  const restored=parsePendingFinish({...payload,metrics:{...payload.metrics,stepsCount,stepLengthAvgM:2}},userId,duelId);
  assert.equal(restored.timeMs,6000);
  assert.equal(restored.metrics.stepsCount,undefined);
  assert.equal(restored.metrics.stepLengthAvgM,undefined);
  assert.equal(restored.metrics.metricsJson.verification,'unverified');
 }
 const absent=parsePendingFinish({...payload,metrics:{stepsCount:25,stepLengthAvgM:2,metricsJson:{motionSamples:0}}},userId,duelId);
 assert.equal(absent.metrics.stepsCount,undefined);
 assert.equal(absent.metrics.stepLengthAvgM,undefined);
});

test('unavailable recovery storage blocks new route training',()=>{
 globalThis.window={get localStorage(){throw new Error('disabled')}};
 try { assert.equal(hasPendingDuelFinish(userId),true); }
 finally { delete globalThis.window; }
});

test('Solo and Ghost stop for an unresolved own finish before sensors, after the read and at countdown and GO',()=>{
 const src=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8')
 const from=src.indexOf('const pendingDuel = () =>')
 const prepare=src.indexOf('const prepare = async',from)
 assert.ok(from>=0 && prepare>from)
 const check=new Function('preview','user','inspectPendingFinish','setRecovery','failGpsPreparation',
   src.slice(from,prepare)+'return pendingDuel()')
 for(const preview of [false,true])for(const owner of [userId,other,null]){
  for(const [state,recovery] of [['free',null],['pending','duel'],['unavailable','storage'],['clock','clock']]){
   const calls=[]
   const blocked=check(preview,owner&&{id:owner},id=>id===userId?state:'free',v=>calls.push(v),v=>calls.push(v))
   assert.equal(blocked,!preview&&owner===userId&&state!=='free')
   if(blocked){assert.equal(calls[0],recovery);assert.match(calls[1],/Zielzeit/)}
   else assert.deepEqual(calls,[])
  }
 }
 for(const [before,after] of [['const prepare = async','requestRaceMotionPermission()'],
   ['const { data: activeDuels','const startWatch ='],['const startWatch =','navigator.geolocation.watchPosition('],
   ['const beginCountdown =','nativePreparation.current?.prepare()'],['const beginRun =','primeGpsSprint(']]){
   const start=src.indexOf(before,prepare)
   const end=src.indexOf(after,start)
   assert.ok(start>=0 && end>start)
   assert.match(src.slice(start,end),/if \(pendingDuel\(\)\) return(?: false)?;/)
 }
});
