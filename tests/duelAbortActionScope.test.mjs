import {stripTypeScriptTypes} from 'node:module';
import {bindDuelAccess} from '../src/lib/duelWriteAccess.ts';
const requestDuelAccess = async () => ({signal:new AbortController().signal,preview:true});
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
const abort=source.slice(source.indexOf('const confirmAbortMatchedDuel ='),source.indexOf('const confirmMatchReady ='));

test('abort rejects retired accounts, other duels and terminal states before acquiring the write gate',()=>{
 assert.match(abort,/const stillCurrent = \(\) => finishAccountRef.current === authUser.id &&\s*activeDuelIdRef.current === duelId &&\s*!endedDuelIdsRef.current.has\(duelId\) &&\s*!completedDuelIdsRef.current.has\(duelId\);/);
 assert.match(abort,/if \(!stillCurrent\(\)\) throw new Error\([^)]*\);\s*const releaseWrite = duelWriteGate.current.tryAcquire\(duelId\);/);
 assert.ok(abort.indexOf('if (!stillCurrent())')<abort.indexOf('await abortMatchedDuel'));
});
test('late successful abort cannot clear an obsolete or completed duel',()=>{
 assert.match(abort,/await abortMatchedDuel\(supabase, duelId, access\);\s*if \(finishAccountRef.current !== authUser.id\) return;\s*if \(!stillCurrent\(\)\) return;/);
 assert.match(abort,/if \(confirmed.id !== duelId \|\| confirmed.status !== 'abandoned'\)/);
 assert.ok(abort.indexOf('if (!stillCurrent()) return;')<abort.indexOf('clearAbortedDuel(duelId, false)'));
});
test('late errors are ignored only for retired duels and the write gate always releases',()=>{
 assert.match(abort,/catch \(error\) \{[\s\S]*?if \(stillCurrent\(\)\) throw error;\s*\} finally \{\s*releaseWrite\(\);/);
});

test('ambiguous abort and Ready responses request immediate read-only recovery for the current duel',()=>{
 const ready=source.slice(source.indexOf('const confirmMatchReady ='),source.indexOf('// Joining and starting races'));
 const abortCatch=abort.slice(abort.indexOf('} catch (error) {'));
 const readyCatch=ready.slice(ready.indexOf('} catch (error) {'));
 assert.match(abortCatch,/if \(!stillCurrent\(\)\) return;[\s\S]*?else requestMatchRecoveryRef.current\?\.\(\);\s*if \(stillCurrent\(\)\) throw error;/);
 assert.match(readyCatch,/if \(stillCurrent\(\)\) requestMatchRecoveryRef.current\?\.\(\);\s*\} finally \{\s*releaseWrite\(\);/);
 assert.doesNotMatch(abortCatch,/clearAbortedDuel\(|abortMatchedDuel\(/);
 assert.doesNotMatch(readyCatch,/applyMatchedDuel\(|readyForDuel\(/);
});

test('timed-out abort releases its local gate and requests read-only recovery, never a second automatic write',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts');
 const db=readFileSync(new URL('../src/db/abortMatchedDuel.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('export async function')).replace("export async function abortMatchedDuel(supabase: SupabaseClient, duelId: string, access: DuelWriteAccess): Promise<{ id: string; status: 'abandoned' }>","async function abortMatchedDuel(supabase, duelId, access)");
 const makeAbort=new Function('bindDuelAccess','withRequestDeadline',js+'return abortMatchedDuel;');
 const abortMatchedDuel=makeAbort(bindDuelAccess,fn=>withRequestDeadline(fn,25));
 const makeConfirm=new Function('requestDuelAccess','authUser','finishAccountRef','activeDuelIdRef','endedDuelIdsRef','completedDuelIdsRef','duelWriteGate','supabase','abortMatchedDuel','clearAbortedDuel','requestMatchRecoveryRef','directDuelId',stripTypeScriptTypes(abort)+'return confirmAbortMatchedDuel;');
 const duelId='12345678-1234-4234-8234-123456789abc';
 for(const target of [50,60,100])for(const retire of [false,true]){
  const gate=createDuelWriteGate(),active={current:duelId},ended={current:new Set()},completed={current:new Set()};
  const transitions=[],reads=[],calls=[];
  let release,signal;
  const supabase={rpc:(name,args)=>({abortSignal:s=>{
   signal=s;calls.push({name,args});
   return new Promise(resolve=>{release=resolve;});
  }})};
  const confirm=makeConfirm(requestDuelAccess,{id:'runner'},{current:'runner'},active,ended,completed,{current:gate},supabase,abortMatchedDuel,(...args)=>transitions.push(args),{current:()=>reads.push(active.current)});
  const first=confirm(duelId);await Promise.resolve();
  assert.deepEqual(calls,[{name:'abort_duel',args:{p_duel_id:duelId}}]);
  assert.ok(signal instanceof AbortSignal);
  assert.equal(gate.tryAcquire(duelId),null);
  if(retire){completed.current.add(duelId);active.current='next-'+target;await first;}
  else await assert.rejects(first,/Request deadline exceeded/);
  assert.equal(signal.aborted,true);
  assert.deepEqual(transitions,[]);
  assert.deepEqual(reads,retire?[]:[duelId]);
  assert.equal(calls.length,1);
  const unlock=gate.tryAcquire(duelId);assert.ok(unlock);unlock();
  release({data:{id:duelId,status:'abandoned'},error:null});
  await Promise.resolve();
  assert.deepEqual(transitions,[]);assert.equal(calls.length,1);
 }
});

test('a finish abort that loses permission during login never starts a write',async()=>{
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts');
 const makeConfirm=new Function('requestDuelAccess','authUser','finishAccountRef','activeDuelIdRef',
  'endedDuelIdsRef','completedDuelIdsRef','duelWriteGate','supabase','abortMatchedDuel',
  'clearAbortedDuel','requestMatchRecoveryRef','directDuelId',
  stripTypeScriptTypes(abort)+'return confirmAbortMatchedDuel;');
 const gate=createDuelWriteGate(),login=Promise.withResolvers(),events=[];
 const confirm=makeConfirm(()=>login.promise,{id:'runner'},{current:'runner'},{current:'race'},{current:new Set()},
  {current:new Set()},{current:gate},{},async()=>{events.push('abort');return {id:'race',status:'abandoned'};},
  ()=>events.push('clear'),{current:()=>events.push('recover')},null);
 let allowed=true;
 const pending=confirm('race',()=>allowed);
 assert.equal(gate.tryAcquire('race'),null);
 allowed=false;
 login.resolve(await requestDuelAccess());
 await pending;
 assert.deepEqual(events,[]);
 // A fresh confirmation can take the same gate.
 await confirm('race',()=>true);
 assert.deepEqual(events,['abort','clear']);
});

test('a lost live abort waits for fresh exact status while the finish gate stays closed',async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts');
 const {createDuelRecoveryQueue}=await import('../src/lib/duelRecovery.ts');
 const makeConfirm=new Function('requestDuelAccess','authUser','finishAccountRef','activeDuelIdRef',
  'endedDuelIdsRef','completedDuelIdsRef','duelWriteGate','supabase','abortMatchedDuel',
  'clearAbortedDuel','requestMatchRecoveryRef','directDuelId','checkRecoveryRef','withRequestDeadline',
  stripTypeScriptTypes(abort)+'return confirmAbortMatchedDuel;');
 for (const result of ['abandoned','matched','unavailable','other-account','completed','deadline']) {
  const id='12345678-1234-4234-8234-123456789abc';
  const gate=createDuelWriteGate(),active={current:id},account={current:'runner'};
  const ended={current:new Set()},completed={current:new Set()};
  const previous=Promise.withResolvers(),fresh=Promise.withResolvers();
  let reads=0,writes=0,settled=false;
  const queue=createDuelRecoveryQueue(async()=>{
   if(++reads===1)return previous.promise;
   await fresh.promise;
   if(result==='unavailable')throw Error('offline');
   if(result==='abandoned'){ended.current.add(id);active.current=null;}
   if(result==='completed')completed.current.add(id);
   if(result==='other-account')account.current='peer';
  });
  const confirm=makeConfirm(requestDuelAccess,{id:'runner'},account,active,ended,completed,
   {current:gate},{},async()=>{writes++;throw Error('lost acknowledgement')},
   ()=>assert.fail('an error cannot retire a race'),{current:()=>assert.fail('unexpected discovery')},
   id,{current:queue.requestAndWait},(request,ms)=>{
    assert.equal(ms,6500);
    return withRequestDeadline(request,result==='deadline'?50:ms);
   });
  queue.poll();
  const outcome=confirm(id).then(()=>true,error=>{assert.match(error.message,/lost acknowledgement/);return false})
   .finally(()=>{settled=true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,1);
  assert.equal(settled,false);
  previous.resolve();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,2);
  assert.equal(settled,false);
  assert.equal(gate.tryAcquire(id),null);
  if(result!=='deadline')fresh.resolve();
  assert.equal(await outcome,['abandoned','completed','other-account'].includes(result));
  assert.equal(writes,1);
  const release=gate.tryAcquire(id);
  assert.ok(release);
  release();
  fresh.resolve();
  queue.close();
 }
});
