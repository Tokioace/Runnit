import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
test('region operation from a retired lifetime cannot publish into a reopened panel',()=>{
 const source=readFileSync(new URL('../src/components/profile/RankingRegionPanel.tsx',import.meta.url),'utf8');
 for(const name of ['run','search','locate','save']){
  const body=source.split('async function '+name+'(')[1].split('\n }')[0];
  assert.match(body,/const current=lifetime.capture\(\);/);
 }
 assert.match(source,/if\(lock.current\|\|!ready\)return;\s*const current=lifetime.capture\(\);\s*lock.current=true/);
 assert.match(source,/identity.user\?\.id!==userId\|\|!current\(\)/);
 assert.match(source,/lifetime.close\(\);pending.current\?\.abort\(\)/);
});

test('membership read bounds the existing query and retires before abort',async()=>{
 const source=readFileSync(new URL('../src/components/profile/RankingRegionPanel.tsx',import.meta.url),'utf8');
 const start=source.indexOf(' useEffect(()=>{'),end=source.indexOf(' async function run(',start);
 assert.ok(start>=0&&end>start);
 const effect=source.slice(start,end);
 assert.match(effect,/cancelled=true;lifetime.close\(\);pending.current\?\.abort\(\);controller.abort\(\)/);
 assert.equal((effect.match(/\.from\(/g)||[]).length,1);
 const state={loading:false,ready:false,error:'previous',membership:null};
 const setters=Object.fromEntries(Object.keys(state).map(key=>['set'+key[0].toUpperCase()+key.slice(1),value=>{state[key]=value;}]));
 const lifetime=createMeasurementLifetime(),pending={current:null};
 const requests=[];
 const supabase={from:table=>{
  assert.equal(table,'runner_ranking_regions');
  return {select:columns=>{
   assert.equal(columns,'country_code,city_id,city_name');
   return {eq:(key,id)=>{
    assert.equal(key,'user_id');
    return {abortSignal:signal=>({maybeSingle:()=>{
     let resolve,reject;
     const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
     const request={id,signal,resolve,reject,activeAtAbort:null};
     signal.addEventListener('abort',()=>{request.activeAtAbort=lifetime.isActive();},{once:true});
     requests.push(request);
     return promise;
    }})};
   }};
  }};
 }};
 const launch=(userId,timeout=1000)=>{
  let cleanup;
  const bounded=(fn,ms,parent)=>{
   assert.equal(ms,15000);
   return withRequestDeadline(fn,timeout,parent);
  };
  new Function('useEffect','userId','lifetime','pending','supabase','withRequestDeadline','AbortController',...Object.keys(setters),effect)(
   fn=>{cleanup=fn();},userId,lifetime,pending,supabase,bounded,AbortController,...Object.values(setters));
  assert.equal(state.loading,true);
  assert.equal(state.ready,false);
  assert.equal(state.error,'');
  return cleanup;
 };
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const row={country_code:'DE',city_id:null,city_name:null};
 let cleanup=launch('a');
 requests.at(-1).resolve({data:row,error:null});
 await flush();
 assert.deepEqual(state,{loading:false,ready:true,error:'',membership:row});
 cleanup();
 cleanup=launch('a');
 requests.at(-1).resolve({data:null,error:null});
 await flush();
 assert.deepEqual(state,{loading:false,ready:true,error:'',membership:null});
 cleanup();
 for(const kind of ['rejected','database','timeout']){
  cleanup=launch('a',kind==='timeout'?5:1000);
  const request=requests.at(-1);
  if(kind==='rejected')request.reject(Error('offline'));
  if(kind==='database')request.resolve({data:null,error:Error('database')});
  if(kind==='timeout')await new Promise(resolve=>setTimeout(resolve,25));
  await flush();
  assert.equal(state.loading,false);
  assert.equal(state.ready,false);
  assert.match(state.error,/Region konnte nicht geladen werden/);
  if(kind==='timeout'){
   assert.equal(request.signal.aborted,true);
   const snapshot={...state};
   request.resolve({data:row,error:null});await flush();
   assert.deepEqual(state,snapshot);
  }
  cleanup();
 }
 for(const outcome of ['resolve','reject']){
  cleanup=launch('a');
  const retired=requests.at(-1);
  cleanup();
  assert.equal(retired.signal.aborted,true);
  assert.equal(retired.activeAtAbort,false);
  const snapshot={...state};
  if(outcome==='resolve')retired.resolve({data:row,error:null});
  else retired.reject(Error('late'));
  await flush();
  assert.deepEqual(state,snapshot);
 }
 cleanup=launch('a');
 const old=requests.at(-1);
 cleanup();
 cleanup=launch('b');
 const next=requests.at(-1);
 assert.equal(old.id,'a');
 assert.equal(next.id,'b');
 old.resolve({data:row,error:null});
 await flush();
 assert.equal(state.loading,true);
 assert.equal(state.ready,false);
 assert.equal(state.error,'');
 assert.equal(next.signal.aborted,false);
 next.resolve({data:null,error:null});
 await flush();
 assert.deepEqual(state,{loading:false,ready:true,error:'',membership:null});
 cleanup();
 assert.equal(requests.length,9);
});
