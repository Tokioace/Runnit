import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {getHistoryPairBatch,decodeHistoryPairBatch} from '../src/db/getHistoryPairBatch.ts';

const ids=['a','b'];
const envelopes=ids.map(duel_id=>({duel_id,results:[]}));
const missing={code:'PGRST202',message:'Could not find the function public.get_duel_history_pairs(p_duel_ids) in the schema cache'};
function client(response){
 const calls=[];
 return {calls,rpc(name,args){calls.push([name,args]);return {abortSignal:signal=>typeof response==='function'?response(signal):Promise.resolve(response)};}};
}
test('batch decoder requires every requested ID exactly once, including empty pairs',()=>{
 assert.deepEqual([...decodeHistoryPairBatch(ids,[...envelopes].reverse()).keys()],['b','a']);
 for(const data of [null,{},[],[envelopes[0]],[envelopes[0],envelopes[0]],[envelopes[0],{duel_id:'c',results:[]}],[envelopes[0],{duel_id:'b',results:null}],[envelopes[0],null]]){
  assert.throws(()=>decodeHistoryPairBatch(ids,data),/Invalid paired history batch/);
 }
 assert.throws(()=>decodeHistoryPairBatch(['a','a'],[envelopes[0],envelopes[0]]),/Invalid paired history batch/);
});
test('one request for 150 completed duels and zero for empty input',async()=>{
 const all=Array.from({length:150},(_,i)=>'id-'+i);
 const c=client({error:null,status:200,data:all.map(duel_id=>({duel_id,results:[]}))});
 const signal=new AbortController().signal;
 assert.equal((await getHistoryPairBatch(c,[],signal)).size,0);
 assert.equal(c.calls.length,0);
 assert.equal((await getHistoryPairBatch(c,all,signal)).size,150);
 assert.deepEqual(c.calls,[['get_duel_history_pairs',{p_duel_ids:all}]]);
 for(const invalid of [[...all,'overflow'],['a','a'],['']]){
  await assert.rejects(getHistoryPairBatch(c,invalid,signal),/Invalid paired history batch IDs/);
 }
 assert.equal(c.calls.length,1);
});
test('only exact missing signature allows fallback; all other errors fail closed',async()=>{
 const signal=new AbortController().signal;
 const c=client({error:missing,status:404,data:null});
 assert.equal(await getHistoryPairBatch(c,ids,signal),null);
 for(const [status,error] of [[403,{code:'42501',message:'Login required'}],[404,{...missing,message:'Different function'}],[500,missing],[404,{code:'42883',message:missing.message}],[401,missing]]){
  const c=client({status,error,data:null});
  await assert.rejects(getHistoryPairBatch(c,ids,signal),e=>e===error);
  assert.equal(c.calls.length,1);
 }
 await assert.rejects(getHistoryPairBatch(client({status:200,error:null,data:[]}),ids,signal),/Invalid paired history batch/);
});
test('retired or aborted batch never becomes a fallback or result',async()=>{
 const parent=new AbortController();let resolve;
 const c=client(()=>new Promise(r=>{resolve=r;}));
 const pending=getHistoryPairBatch(c,ids,parent.signal);
 parent.abort();
 await assert.rejects(pending,/aborted/i);
 resolve({error:missing,status:404,data:null});
 await assert.rejects(getHistoryPairBatch(c,ids,parent.signal),/Retired/);
 assert.equal(c.calls.length,1);
});
test('history gates batch transport and keeps legacy requests only on null',()=>{
 const s=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 assert.match(s,/VITE_HISTORY_PAIR_BATCH_ENABLED === 'true'\s*\? await getHistoryPairBatch\(supabase, completed.map\(duel => duel.id\), batch.signal\)\s*: null;/);
 assert.match(s,/if \(!active\) return;\s*const pairedResults = batched \?\? new Map[\s\S]*?if \(batched === null\) \{[\s\S]*?mapWithConcurrency\(completed, 4,/);
 assert.match(s,/raceHistoryFromServer\(userId!, own, duels, pairedResults\)/);
});


test('explicit empty session check dispatches the existing guarded RPC without changing default empty behavior',async()=>{
 const signal=new AbortController().signal;
 const c=client({status:200,error:null,data:[]});
 assert.equal((await getHistoryPairBatch(c,[],signal)).size,0);
 assert.equal(c.calls.length,0);
 assert.equal((await getHistoryPairBatch(c,[],signal,true)).size,0);
 assert.deepEqual(c.calls,[['get_duel_history_pairs',{p_duel_ids:[]}]]);
 const denied={code:'42501',message:'Login required'};
 await assert.rejects(getHistoryPairBatch(client({status:403,error:denied,data:null}),[],signal,true),e=>e===denied);
 assert.equal(await getHistoryPairBatch(client({status:404,error:missing,data:null}),[],signal,true),null);
 await assert.rejects(getHistoryPairBatch(client({status:200,error:null,data:[{duel_id:'a',results:[]}]}),[],signal,true),/Invalid paired history batch/);
});
