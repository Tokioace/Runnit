import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePendingFinish, rememberPendingFinish, readPendingFinish, forgetPendingFinish } from '../src/lib/pendingDuelFinish.ts';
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
  const restored = readPendingFinish(userId,duelId);
  assert.equal(restored.timeMs,6000);
  assert.equal(restored.metrics.metricsJson.stepCounterVersion,SPRINT_STEP_COUNTER_VERSION);
  assert.equal(restored.metrics.metricsJson.verification,'unverified');
  assert.equal(readPendingFinish(other,duelId),null);
  assert.equal(rememberPendingFinish({...payload,duelId:newer}),true);
  forgetPendingFinish(userId,duelId);
  assert.equal(readPendingFinish(userId,newer).timeMs,6000);
  forgetPendingFinish(userId,newer); assert.equal(readPendingFinish(userId,newer),null);
 } finally { delete globalThis.window; }
});
test('private browsing / unavailable storage falls back safely',()=>{
 globalThis.window={get localStorage(){throw Error('denied')}};
 try {assert.equal(rememberPendingFinish(payload),false);assert.equal(readPendingFinish(userId,duelId),null);assert.doesNotThrow(()=>forgetPendingFinish(userId,duelId));}
 finally { delete globalThis.window; }
});
test('integration saves before RPC, restores only matched server context and guards duplicate submissions',()=>{
 const s=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 assert.match(s,/rememberPendingFinish\(payload\);\s*void sendFinishedTime\(payload\)/);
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
  }
 }finally{delete globalThis.window;}
});
test('live handoff records the actual GPS epoch while retry keeps canonical server identity and unchanged RPC',()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/const timeMs = Math.max\(1, endedAt - \(race.measurementStartedAt \?\? race.startedAt\)\);/);
 assert.match(source,/timeMs: Math.round\(timeMs\), startedAt: race.startedAt,\s*measurementStartedAt: race.measurementStartedAt \?\? race.startedAt,/);
 assert.match(source,/serverStart === pending.startedAt &&\s*pending.targetDistanceM === targetDistanceM/);
 assert.match(source,/submitDuelResult\(supabase, payload.duelId, payload.timeMs, payload.metrics\)/);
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
