import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
import {bindDuelAccess,duelWriteAccess} from '../src/lib/duelWriteAccess.ts';
import {isSprintDistance} from '../src/lib/sprintDistance.ts';
const claims={sub:'runner',session_id:'40000000-0000-4000-8000-000000000071'};
const token='test.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture';
const sessionData={user:{id:'runner'},access_token:token,expires_at:Math.floor(Date.now()/1000)+600};
const authUser={sessionSignal:createAuthSessionLifetime().update(sessionData)};
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');

const block=stripTypeScriptTypes(source.slice(source.indexOf('const sendFinishedTime ='),source.indexOf('const retryFinishedTime =')));
const setup=new Function('street','authUser','duelWriteAccess','isSprintDistance','finishAccountRef','latestFinishPayloadRef','activeDuelIdRef','endedDuelIdsRef','completedDuelIdsRef','finishSubmittingRef','duelWriteGate','setFinishSubmissionError','supabase','submitDuelResult','requestMatchRecoveryRef','withRequestDeadline',block+'return sendFinishedTime;').bind(null,false,authUser,duelWriteAccess,isSprintDistance);

test('a manual retry cannot outlive its receipt while checking the account',async()=>{
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts');
 for(const targetDistanceM of [50,60,100]){
  const payload={userId:'runner',duelId:'race',timeMs:8900,targetDistanceM};
  const gate=createDuelWriteGate(),session=Promise.withResolvers(),submitting={current:null};
  const events=[];
  let allowed=true;
  const send=setup({current:'runner'},{current:payload},{current:'race'},{current:new Set()},{current:new Set()},submitting,
   {current:gate},v=>events.push(v),{auth:{getSession:()=>session.promise}},
   async()=>{events.push('write');return {error:null};},{current:()=>events.push('recover')},fn=>fn());
  const pending=send(payload,()=>allowed);
  assert.equal(submitting.current,payload);
  allowed=false;
  session.resolve({data:{session:sessionData},error:null});
  await pending;
  assert.deepEqual(events,[]);
  assert.equal(submitting.current,null);
  // The original automatic submission remains independent of the screen.
  await send(payload);
  assert.deepEqual(events,['write','recover',null]);
 }
});

test('a recovered finish outside the active sprint set cannot start a server write',async()=>{
 for(const targetDistanceM of [75,0,90,'60',undefined]){
  const payload={userId:'runner',duelId:'race',timeMs:8900,targetDistanceM};
  const latest={current:payload},submitting={current:null};
  const send=setup({current:'runner'},latest,{current:'race'},{current:new Set()},{current:new Set()},submitting,
   {current:{tryAcquire:()=>assert.fail('read-only recovery acquired the write gate')}});
  await send(payload);
  assert.equal(submitting.current,null);
  assert.equal(latest.current,payload);
 }
});

test('finish retry is bound to the visible duel, not the most recent arbitrary payload',()=>{
 const retry=source.slice(source.indexOf('const retryFinishedTime ='),source.indexOf('const confirmAbortMatchedDuel ='));
 assert.match(retry,/async \(duelId: string, canWrite: \(\) => boolean\)/);
 assert.match(retry,/if \(payload\?\.duelId === duelId\) await sendFinishedTime\(payload, canWrite\);/);
 assert.match(source,/onRetrySubmit=\{canWrite => retryFinishedTime\(race.duelId, canWrite\)\}/);
});
test('finish writes require the current account, active duel and nonterminal payload before and after awaits',()=>{
 const send=source.slice(source.indexOf('const sendFinishedTime ='),source.indexOf('const retryFinishedTime ='));
 assert.match(send,/const stillCurrent = \(\) => finishAccountRef.current === payload.userId &&\s*latestFinishPayloadRef.current === payload &&\s*activeDuelIdRef.current === payload.duelId &&\s*!endedDuelIdsRef.current.has\(payload.duelId\) &&\s*!completedDuelIdsRef.current.has\(payload.duelId\);/);
 assert.match(send,/if \(finishSubmittingRef.current\?\.duelId === payload.duelId \|\| !stillCurrent\(\)\) return;\s*const releaseWrite/);
 assert.match(send,/await withRequestDeadline\(\(\) => supabase.auth.getSession\(\), undefined, login\);\s*if \(!stillCurrent\(\) \|\| login\?\.aborted\) return;/);
 assert.match(send,/await submitDuelResult\([^;]*\);\s*if \(!stillCurrent\(\)\) return;/);
 assert.match(send,/if \(stillCurrent\(\)\) setFinishSubmissionError/);
});
test('closing an obsolete result cannot clear the active race or its countdown state',()=>{
 const close=source.slice(source.indexOf('const closeCompletedDuel ='),source.indexOf('const applyMatchedDuel ='));
 assert.match(close,/if \(endedDuelIdsRef.current.has\(duelId\) \|\|\s*\(activeDuelIdRef.current !== null && activeDuelIdRef.current !== duelId\)\) return;\s*recoveryRevisionRef.current \+= 1;/);
 assert.match(close,/forgetActiveDuelId\(authUser.id, duelId\)/);
 assert.match(close,/forgetPendingFinish\(authUser.id, duelId\)/);
});

test('finish submission requests immediate read-only recovery only after attempting the write',()=>{
 const send=source.slice(source.indexOf('const sendFinishedTime ='),source.indexOf('const retryFinishedTime ='));
 assert.match(send,/let writeAttempted = false;\s*try \{/);
 assert.match(send,/writeAttempted = true;\s*const \{ error \} = await submitDuelResult\([^;]*\);\s*if \(!stillCurrent\(\)\) return;[\s\S]*?requestMatchRecoveryRef.current\?\.\(\);\s*if \(error\)/);
 assert.match(send,/if \(writeAttempted && stillCurrent\(\)\) requestMatchRecoveryRef.current\?\.\(\);\s*\} finally \{/);
 assert.equal((send.match(/await submitDuelResult\(/g)??[]).length,1);
 assert.doesNotMatch(send,/forgetPendingFinish\(|showCompletedDuel\(|clearAbortedDuel\(/);
});

test('retired duel write cannot suppress a new finish or release its gate',async()=>{
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts');
 for(const target of [50,60,100]) for(const failure of [false,true]) for(const retirement of ['completed','abandoned']){
  const old={userId:'runner',duelId:'old',timeMs:8000,targetDistanceM:target};
  const next={...old,duelId:'next'};
  const latest={current:old},active={current:old.duelId},ended={current:new Set()},completed={current:new Set()},submitting={current:null};
  const gate=createDuelWriteGate(),pending=[],errors=[],recoveries=[];
  const supabase={auth:{getSession:async()=>({data:{session:sessionData},error:null})}};
  const send=setup({current:'runner'},latest,active,ended,completed,submitting,{current:gate},v=>errors.push(v),supabase,
   (_client,id)=>new Promise((resolve,reject)=>pending.push({id,resolve,reject})),{current:()=>recoveries.push(active.current)},fn=>fn());
  const first=send(old);await Promise.resolve();
  assert.deepEqual(pending.map(x=>x.id),['old']);
  (retirement==='completed'?completed:ended).current.add(old.duelId);
  latest.current=next;active.current=next.duelId;
  const second=send(next);await Promise.resolve();
  assert.deepEqual(pending.map(x=>x.id),['old','next']);
  await send(next);assert.equal(pending.length,2);
  assert.equal(gate.tryAcquire(next.duelId),null);
  if(failure)pending[0].reject(Error('lost acknowledgement'));else pending[0].resolve({error:null});
  await first;
  assert.equal(submitting.current,next);
  assert.equal(gate.tryAcquire(next.duelId),null);
  assert.deepEqual(errors,[]);assert.deepEqual(recoveries,[]);
  await send(next);assert.equal(pending.length,2);
  pending[1].resolve({error:null});await second;
  assert.equal(submitting.current,null);
  assert.deepEqual(errors,[null]);assert.deepEqual(recoveries,['next']);
  const release=gate.tryAcquire(next.duelId);assert.ok(release);release();
 }
 const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 // Solo cannot replace a terminal run while its own insert is pending.
 assert.match(ghost,/const reset = \(\) => \{\s*if \(savePendingRef.current \|\| phaseRef.current === 'running' \|\| phaseRef.current === 'countdown'\) return;/);
 assert.match(ghost,/if \(!ownsGhostSaveReport\(terminalReportRef.current, item, phaseRef.current\)\) return;/);
});

test('timed-out finish preserves the exact payload, requests recovery and permits only explicit retry',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts');
 const {duelObservedStepMetrics}=await import('../src/lib/duelMotionEvidence.ts');
 const {gpsAccelerationForStorage}=await import('../src/lib/sprintGps.ts');
 const db=readFileSync(new URL('../src/db/submitDuelResult.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('export async function')).replace(/export async function submitDuelResult\([\s\S]*?\n\) \{/,'async function submitDuelResult(supabase, duelId, timeMs, metrics, access) {');
 const submit=new Function('bindDuelAccess','withRequestDeadline','duelObservedStepMetrics','gpsAccelerationForStorage',js+'return submitDuelResult;')(bindDuelAccess,fn=>withRequestDeadline(fn,25),duelObservedStepMetrics,gpsAccelerationForStorage);
 for(const target of [50,60,100])for(const retire of [false,true]){
  const metrics={stepsCount:25,stepLengthAvgM:target/25,maxSpeedMps:9.125,maxAccelMps2:4.125,distanceM:target+1,metricsJson:{motionSamples:100,motionEvidence:'uncertain'}};
  const payload={userId:'runner',duelId:'race',timeMs:8000,startedAt:1700000000000,targetDistanceM:target,metrics};
  const latest={current:payload},active={current:'race'},ended={current:new Set()},completed={current:new Set()},submitting={current:null};
  const gate=createDuelWriteGate(),errors=[],recoveries=[],calls=[];
  let release,signal;
  const supabase={auth:{getSession:async()=>({data:{session:sessionData},error:null})},
   rpc:(name,args)=>({setHeader(key,value){
    assert.equal(key,'Authorization');assert.equal(value,'Bearer '+token);return this;
   },abortSignal:s=>{
    calls.push({name,args});signal=s;
    return calls.length===1?new Promise(resolve=>{release=resolve;}):Promise.resolve({data:null,error:null});
   }})};
  const send=setup({current:'runner'},latest,active,ended,completed,submitting,{current:gate},v=>errors.push(v),supabase,submit,{current:()=>recoveries.push(active.current)},fn=>fn());
  const first=send(payload);await Promise.resolve();
  assert.equal(calls.length,1);assert.ok(signal instanceof AbortSignal);
  const originalSignal=signal;
  assert.equal(gate.tryAcquire('race'),null);
  await send(payload);assert.equal(calls.length,1);
  if(retire){completed.current.add('race');active.current='next';latest.current=null;}
  await first;
  assert.equal(originalSignal.aborted,true);
  assert.equal(submitting.current,null);
  assert.equal(calls.length,1);
  assert.deepEqual(recoveries,retire?[]:['race']);
  assert.deepEqual(errors,retire?[]:[{unconfirmed:true}]);
  assert.equal(latest.current,retire?null:payload);
  const unlock=gate.tryAcquire('race');assert.ok(unlock);unlock();
  release({data:{id:'late'},error:null});
  await Promise.resolve();
  assert.equal(calls.length,1);
  assert.deepEqual(recoveries,retire?[]:['race']);
  if(!retire){
   await send(payload);
   assert.equal(calls.length,2);
   assert.deepEqual(calls[0],calls[1]);
   assert.deepEqual(calls[0],{name:'submit_duel_result',args:{p_duel_id:'race',p_time_ms:8000,p_steps_count:25,p_step_length_m_avg:target/25,p_max_speed_mps:9.125,p_max_accel_mps2:4.125,p_distance_m:target+1,p_metrics_json:metrics.metricsJson}});
   assert.equal(errors.at(-1),null);
   assert.deepEqual(recoveries,['race','race']);
  }else{await send(payload);assert.equal(calls.length,1);}
 }
});

test('stalled session validation cannot submit a late finish or hold its gate indefinitely',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts');
 for(const target of [50,60,100])for(const retire of [false,true]){
  const payload={userId:'runner',duelId:'race',timeMs:8000,targetDistanceM:target,metrics:{maxSpeedMps:8.125}};
  const account={current:'runner'},latest={current:payload},active={current:'race'},ended={current:new Set()},completed={current:new Set()},submitting={current:null};
  const gate=createDuelWriteGate(),errors=[],recoveries=[],writes=[];
  let release,checks=0;
  const session={data:{session:sessionData},error:null};
  const supabase={auth:{getSession:()=>++checks===1?new Promise(r=>{release=r;}):Promise.resolve(session)}};
  const send=setup(account,latest,active,ended,completed,submitting,{current:gate},v=>errors.push(v),supabase,async(_client,...args)=>{writes.push(args);return {error:null};},{current:()=>recoveries.push(active.current)},fn=>withRequestDeadline(fn,25));
  const first=send(payload);
  assert.equal(checks,1);assert.equal(gate.tryAcquire('race'),null);
  await send(payload);assert.equal(checks,1);
  if(retire){account.current='other';active.current='next';latest.current=null;}
  await first;
  assert.equal(submitting.current,null);assert.deepEqual(writes,[]);assert.deepEqual(recoveries,[]);
  assert.deepEqual(errors,retire?[]:['Netzwerkfehler. Bitte Zielzeit erneut speichern.']);
  const unlock=gate.tryAcquire('race');assert.ok(unlock);unlock();
  release(session);await Promise.resolve();await Promise.resolve();
  assert.deepEqual(writes,[]);assert.deepEqual(recoveries,[]);
  if(!retire){assert.equal(latest.current,payload);await send(payload);assert.deepEqual(writes,[['race',8000,payload.metrics,{signal:authUser.sessionSignal,token}]]);assert.equal(checks,2);assert.deepEqual(recoveries,['race']);}
  else {await send(payload);assert.equal(checks,1);assert.deepEqual(writes,[]);}
 }
});
