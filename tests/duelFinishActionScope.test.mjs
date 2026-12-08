import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');

test('finish retry is bound to the visible duel, not the most recent arbitrary payload',()=>{
 const retry=source.slice(source.indexOf('const retryFinishedTime ='),source.indexOf('const confirmAbortMatchedDuel ='));
 assert.match(retry,/async \(duelId: string\)/);
 assert.match(retry,/if \(payload\?\.duelId === duelId\) await sendFinishedTime\(payload\);/);
 assert.match(source,/onRetrySubmit=\{\(\) => retryFinishedTime\(race.duelId\)\}/);
});
test('finish writes require the current account, active duel and nonterminal payload before and after awaits',()=>{
 const send=source.slice(source.indexOf('const sendFinishedTime ='),source.indexOf('const retryFinishedTime ='));
 assert.match(send,/const stillCurrent = \(\) => finishAccountRef.current === payload.userId &&\s*latestFinishPayloadRef.current === payload &&\s*activeDuelIdRef.current === payload.duelId &&\s*!endedDuelIdsRef.current.has\(payload.duelId\) &&\s*!completedDuelIdsRef.current.has\(payload.duelId\);/);
 assert.match(send,/if \(finishSubmittingRef.current\?\.duelId === payload.duelId \|\| !stillCurrent\(\)\) return;\s*const releaseWrite/);
 assert.match(send,/await supabase.auth.getSession\(\);\s*if \(!stillCurrent\(\)\) return;/);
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
 const block=source.slice(source.indexOf('const sendFinishedTime ='),source.indexOf('const retryFinishedTime =')).replace('(payload: PendingFinish)','(payload)');
 const setup=new Function('finishAccountRef','latestFinishPayloadRef','activeDuelIdRef','endedDuelIdsRef','completedDuelIdsRef','finishSubmittingRef','duelWriteGate','setFinishSubmissionError','supabase','submitDuelResult','requestMatchRecoveryRef',block+'return sendFinishedTime;');
 for(const target of [50,75,100]) for(const failure of [false,true]) for(const retirement of ['completed','abandoned']){
  const old={userId:'runner',duelId:'old',timeMs:8000,targetDistanceM:target};
  const next={...old,duelId:'next'};
  const latest={current:old},active={current:old.duelId},ended={current:new Set()},completed={current:new Set()},submitting={current:null};
  const gate=createDuelWriteGate(),pending=[],errors=[],recoveries=[];
  const supabase={auth:{getSession:async()=>({data:{session:{user:{id:'runner'}}},error:null})}};
  const send=setup({current:'runner'},latest,active,ended,completed,submitting,{current:gate},v=>errors.push(v),supabase,
   (_client,id)=>new Promise((resolve,reject)=>pending.push({id,resolve,reject})),{current:()=>recoveries.push(active.current)});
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
