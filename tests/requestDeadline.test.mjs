import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';

test('successful requests and synchronous or asynchronous failures settle normally',async()=>{
 let signal;
 assert.equal(await withRequestDeadline(s=>{signal=s;return Promise.resolve('saved');},1000),'saved');
 assert.equal(signal.aborted,false);
 await assert.rejects(withRequestDeadline(()=>{throw Error('sync failure');},1000),/sync failure/);
 await assert.rejects(withRequestDeadline(()=>Promise.reject(Error('async failure')),1000),/async failure/);
});
test('timeout aborts transport and releases caller even when transport ignores abort',async()=>{
 let signal,resolve;
 const pending=withRequestDeadline(s=>{signal=s;return new Promise(r=>resolve=r);},5);
 await assert.rejects(pending,/deadline exceeded/);
 assert.equal(signal.aborted,true);
 resolve('late commit');
 await Promise.resolve();
});
test('late rejection after timeout is handled without an unhandled rejection',async()=>{
 let reject;
 const pending=withRequestDeadline(()=>new Promise((_,r)=>reject=r),5);
 await assert.rejects(pending,/deadline exceeded/);
 reject(Error('late network failure'));
 await new Promise(resolve=>setImmediate(resolve));
});
test('invalid deadline does not invoke transport',async()=>{
 let calls=0;
 for(const n of [0,-1,NaN,Infinity,1.5,2147483648]){
  await assert.rejects(withRequestDeadline(()=>{calls++;return Promise.resolve();},n),/Invalid request deadline/);
 }
 assert.equal(calls,0);
});
test('every Ghost network boundary is bounded and timeout cannot authorize another insert',()=>{
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 assert.equal((source.match(/await withRequestDeadline\(/g)||[]).length,6);
 assert.equal((source.match(/\.abortSignal\(signal\)/g)||[]).length,6);
 const save=source.slice(source.indexOf('const saveSummary ='),source.indexOf('const stopRun ='));
 assert.match(save,/catch \{\s*uncertain = true;/);
 assert.match(save,/if \(uncertain\) \{\s*uncertainSaveRef.current = payload;\s*setSaveStatus\('unknown'\);/);
 assert.equal((save.match(/\.insert\(/g)||[]).length,2);
 // The sole second insert requires a definitive optional-column rejection,
 // an active account lifetime and the original run ID; both calls are bounded.
 assert.match(save,/if \('max_accel_mps2' in payload && isGhostAccelerationColumnMissing\(response.status, response.error\)\) \{\s*if \(!measurementAccountCurrent\(isLive, assertAccount\)\) return;\s*payload = legacyPayload;\s*if \(!preview\) \{\s*forgetTrainingReceipt\(user.id, payload.id\);\s*await rememberTrainingReceipt\(payload, current\);\s*if \(!current\(\)\) return;\s*\}\s*response = await withRequestDeadline\(signal => supabase.from\('ghost_run_sessions'\).insert\(payload\).abortSignal\(signal\)\);\s*\}/);
 assert.equal((save.match(/withRequestDeadline\(signal => supabase.from\('ghost_run_sessions'\).insert\(payload\).abortSignal\(signal\)\)/g)||[]).length,2);
 const recovery=source.slice(source.indexOf('// A lost response can also prevent the initial readback.'),source.indexOf('const exportJson ='));
 assert.doesNotMatch(recovery,/\.insert\(|\.upsert\(|\.update\(/);
});

test('parent abort cancels the caller and transport even if transport never settles',async()=>{
 const parent=new AbortController();
 let child,release;
 const pending=withRequestDeadline(signal=>{child=signal;return new Promise(r=>{release=r;});},1000,parent.signal);
 parent.abort();
 await assert.rejects(pending,/Request aborted/);
 assert.equal(child.aborted,true);
 release('late result');await Promise.resolve();
 let calls=0;
 await assert.rejects(withRequestDeadline(()=>{calls++;return Promise.resolve();},1000,parent.signal),/Request aborted/);
 assert.equal(calls,0);
});

test('parent cancellation is detached after success, timeout and request rejection',async()=>{
 for(const outcome of ['success','timeout','error']){
  const parent=new AbortController();
  let child;
  const pending=withRequestDeadline(signal=>{
   child=signal;
   if(outcome==='success')return Promise.resolve('ok');
   if(outcome==='error')return Promise.reject(Error('transport error'));
   return new Promise(()=>{});
  },25,parent.signal);
  if(outcome==='success')assert.equal(await pending,'ok');
  else await assert.rejects(pending,outcome==='timeout'?/deadline exceeded/:/transport error/);
  assert.equal(child.aborted,outcome==='timeout');
  // A retired parent must not cancel an already settled successful or rejected request.
  parent.abort();
  assert.equal(child.aborted,outcome==='timeout');
 }
});

test('synchronous cancellation and transport throw both settle without an unhandled rejection',async()=>{
 const parent=new AbortController();
 let child;
 const pending=withRequestDeadline(signal=>{
  child=signal;
  parent.abort();
  throw Error('sync failure after abort');
 },1000,parent.signal);
 assert.equal(child.aborted,true);
 await assert.rejects(pending,/Request aborted/);
 await new Promise(resolve=>setImmediate(resolve));
});

test('dispatch remains synchronous and successful values resolve',async()=>{
 let calls=0;
 const pending=withRequestDeadline(()=>{calls++;return Promise.resolve('ok');},1000);
 assert.equal(calls,1);
 assert.equal(await pending,'ok');
});
