import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
import {parseRankingMembership} from '../src/lib/leaderboardRegion.ts';
import {confirmMutationIdentity} from '../src/lib/accountMutationGuard.ts';
test('region operation from a retired lifetime cannot publish into a reopened panel',()=>{
 const source=readFileSync(new URL('../src/components/profile/RankingRegionPanel.tsx',import.meta.url),'utf8');
 for(const name of ['run','search','locate','save']){
  const body=source.split('async function '+name+'(')[1].split('\n }')[0];
  assert.match(body,/const current=lifetime.capture\(\);/);
 }
 assert.match(source,/if\(lock.current\|\|!ready\|\|!lifetime.isActive\(\)\)return;\s*const current=lifetime.capture\(\);\s*lock.current=true/);
 assert.match(source,/finally\{if\(current\(\)\)\{lock.current=false;setBusy\(false\);\}\}/);
 assert.match(source,/await confirmMutationIdentity\(userId,\(\)=>\{if\(!current\(\)\)throw new Error\('Session changed'\);\}/);
 assert.match(source,/lifetime.close\(\);pending.current\?\.abort\(\)/);
});

test('membership read bounds the existing query and retires before abort',async()=>{
 const source=readFileSync(new URL('../src/components/profile/RankingRegionPanel.tsx',import.meta.url),'utf8');
 const start=source.indexOf(' useEffect(()=>{'),end=source.indexOf(' async function run(',start);
 assert.ok(start>=0&&end>start);
 const effect=source.slice(start,end);
 assert.match(effect,/cancelled=true;lifetime.close\(\);pending.current\?\.abort\(\);controller.abort\(\)/);
 assert.equal((effect.match(/\.from\(/g)||[]).length,1);
 const state={loading:false,ready:false,error:'previous',membership:null,busy:false};
 const setters=Object.fromEntries(Object.keys(state).map(key=>['set'+key[0].toUpperCase()+key.slice(1),value=>{state[key]=value;}]));
 const lifetime=createMeasurementLifetime(),pending={current:null},lock={current:true};
 const requests=[];
 const supabase={from:table=>{
  assert.equal(table,'runner_ranking_regions');
  return {select:columns=>{
   assert.equal(columns,'user_id,country_code,city_id,city_name');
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
 assert.match(effect,/\[userId,lifetime,readRevision\]/);
 assert.match(source,/\{!loading&&!ready&&!busy&&error&&<button[^>]*onClick=\{\(\)=>setReadRevision\(revision=>revision\+1\)\}>Erneut laden/);
 assert.match(source,/\{ready&&<>/);
 const launch=(userId,timeout=1000,readRevision=0)=>{
  let cleanup;
  const bounded=(fn,ms,parent)=>{
   assert.equal(ms,15000);
   return withRequestDeadline(fn,timeout,parent);
  };
  new Function('useEffect','userId','lifetime','pending','lock','supabase','withRequestDeadline','AbortController','parseRankingMembership','readRevision',...Object.keys(setters),effect)(
   fn=>{cleanup=fn();},userId,lifetime,pending,lock,supabase,bounded,AbortController,parseRankingMembership,readRevision,...Object.values(setters));
  assert.equal(state.loading,true);
  assert.equal(lock.current,false);
  assert.equal(state.busy,false);
  assert.equal(state.ready,false);
  assert.equal(state.error,'');
  return cleanup;
 };
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const membership={country_code:'DE',city_id:null,city_name:null};
 const row={user_id:'a',...membership};
 let cleanup=launch('a');
 requests.at(-1).resolve({data:row,error:null});
 await flush();
 assert.deepEqual(state,{loading:false,ready:true,error:'',membership,busy:false});
 cleanup();
 cleanup=launch('a');
 requests.at(-1).resolve({data:null,error:null});
 await flush();
 assert.deepEqual(state,{loading:false,ready:true,error:'',membership:null,busy:false});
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
 assert.deepEqual(state,{loading:false,ready:true,error:'',membership:null,busy:false});
 cleanup();
 const city={country_code:'DE',city_id:'osm:N:123',city_name:'Stuttgart'};
 cleanup=launch('a');
 requests.at(-1).resolve({data:{user_id:'a',...city},error:null});
 await flush();
 assert.deepEqual(state,{loading:false,ready:true,error:'',membership:city,busy:false});
 cleanup();
 const invalid=[undefined,[],false,{}, {...row,user_id:'b'}, {...row,user_id:undefined},
  {...row,country_code:'de'}, {...row,country_code:' DE'}, {...row,country_code:'DEU'},
  {...row,city_id:undefined}, {...row,city_name:undefined},
  {...row,city_id:'osm:N:1'}, {...row,city_name:'Stuttgart'},
  {user_id:'a',...city,city_id:'fixture:1'}, {user_id:'a',...city,city_id:'osm:N:1234567890123456789'},
  {user_id:'a',...city,city_id:'osm:X:1'}, {user_id:'a',...city,city_name:''},
  {user_id:'a',...city,city_name:' '.repeat(2)}, {user_id:'a',...city,city_name:'x'.repeat(161)},
  {user_id:'a',...city,city_name:42}];
 for(const value of invalid){
  cleanup=launch('a');
  requests.at(-1).resolve({data:value,error:null});
  await flush();
  assert.equal(state.loading,false);
  assert.equal(state.ready,false);
  assert.match(state.error,/Region konnte nicht geladen werden/);
  assert.deepEqual(state.membership,city);
  cleanup();
 }
 // Explicit retry after a failed read uses the same effect and one new request.
 cleanup=launch('a',1000,1);
 requests.at(-1).resolve({data:null,error:null});
 await flush();
 assert.deepEqual(state,{loading:false,ready:true,error:'',membership:null,busy:false});
 cleanup();
 assert.equal(requests.length,11+invalid.length);
});

test('regional operations preserve lock ownership, identity and confirmed writes',async()=>{
 const source=readFileSync(new URL('../src/components/profile/RankingRegionPanel.tsx',import.meta.url),'utf8');
 const start=source.indexOf(' async function run('),end=source.indexOf(' const button=',start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end).replace('action:()=>Promise<void>','action').replace('region:RankingRegion|null','region').replace('new Promise<GeolocationPosition>','new Promise');
 const create=new Function('lifetime','lock','pending','ready','userId','supabase','navigator','geocoder','query','withRequestDeadline','confirmMutationIdentity','parseRankingMembership','AbortController','setBusy','setError','setMessage','setReady','setMembership','setSelected','setHits',body+'\nreturn {run,save,locate,search};');
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const wait=()=>new Promise(resolve=>setTimeout(resolve,30));
 const selected={countryCode:'DE',countryName:'Deutschland',cityId:'osm:N:12',cityName:'Stuttgart'};
 const row={user_id:'a',country_code:'DE',city_id:'osm:N:12',city_name:'Stuttgart'};
 function setup(){
  const lifetime=createMeasurementLifetime(),lock={current:false},pending={current:null};
  lifetime.open();
  const state={busy:false,error:'',message:'',ready:true,membership:null,selected,hits:[]};
  const calls={auth:0,write:0,geo:0,locate:0};
  let authResolve,authReject,writeResolve,writeReject,gpsResolve,gpsReject;
  const supabase={auth:{getUser:()=>{calls.auth++;return new Promise((yes,no)=>{authResolve=yes;authReject=no;});}},from:table=>{
   assert.equal(table,'runner_ranking_regions');
   const write=()=>({then(yes,no){calls.write++;writeResolve=yes;writeReject=no;}});
   return {upsert:(payload,options)=>{
    assert.deepEqual(payload,row);assert.deepEqual(options,{onConflict:'user_id'});
    return {select:columns=>{assert.equal(columns,'user_id,country_code,city_id,city_name');return {single:write};}};
   },delete:()=>({eq:(key,id)=>{assert.equal(key,'user_id');assert.equal(id,'a');return {select:columns=>{assert.equal(columns,'user_id');return {maybeSingle:write};}};}})};
  }};
  const navigator={geolocation:{getCurrentPosition:(yes,no,options)=>{calls.geo++;gpsResolve=yes;gpsReject=no;assert.deepEqual(options,{enableHighAccuracy:false,timeout:10000,maximumAge:60000});}}};
  const geocoder={locate:async(lat,lon)=>{calls.locate++;assert.equal(lat,48);assert.equal(lon,9);return {region:selected,context:''};}};
  const bounded=(fn,ms,parent)=>{assert.equal(ms,15000);return withRequestDeadline(fn,10,parent);};
  const api=create(lifetime,lock,pending,true,'a',supabase,navigator,geocoder,'',bounded,confirmMutationIdentity,parseRankingMembership,AbortController,...['busy','error','message','ready','membership','selected','hits'].map(k=>v=>{state[k]=v;}));
  return {api,lifetime,lock,pending,state,calls,auth:(id='a')=>authResolve({data:{user:{id}},error:null}),authReject:e=>authReject(e),write:(data,error=null)=>writeResolve({data,error}),writeReject:e=>writeReject(e),gps:()=>gpsResolve({coords:{latitude:48,longitude:9}}),gpsReject:e=>gpsReject(e)};
 }
 for(const [kind,result] of [['success',row],['wrong-owner',{...row,user_id:'b'}],['wrong-region',{...row,city_id:'osm:N:13'}],['wrong-name',{...row,city_name:'Berlin'}],['missing',null],['error',row],['reject',null]]){
  const s=setup();const work=s.api.run(()=>s.api.save(selected));await s.api.run(()=>s.api.save(selected));assert.equal(s.calls.auth,1);s.auth();await flush();assert.equal(s.calls.write,1);
  if(kind==='reject')s.writeReject(Error('offline'));else s.write(result,kind==='error'?Error('database'):null);
  await work;assert.equal(s.lock.current,false);assert.equal(s.state.busy,false);
  if(kind==='success'){assert.deepEqual(s.state.membership,{country_code:'DE',city_id:'osm:N:12',city_name:'Stuttgart'});assert.equal(s.state.error,'');}
  else {assert.equal(s.state.ready,false);assert.equal(s.state.membership,null);assert.match(s.state.error,/nicht bestätigt/);}
 }
 for(const [data,success] of [[{user_id:'a'},true],[null,false],[{user_id:'b'},false]]){
  const s=setup();s.state.membership={country_code:'DE',city_id:null,city_name:null};const work=s.api.run(()=>s.api.save(null));s.auth();await flush();s.write(data);await work;
  assert.equal(s.calls.write,1);assert.equal(s.state.ready,success);assert.equal(s.state.membership===null,success);
 }
 for(const mode of ['wrong','reject','retire']){
  const s=setup();const work=s.api.run(()=>s.api.save(selected));
  if(mode==='retire'){s.lifetime.close();s.lifetime.open();s.lock.current=true;s.state.busy=true;s.auth();}
  else if(mode==='wrong')s.auth('b');else s.authReject(Error('offline'));
  await work;assert.equal(s.calls.write,0);assert.equal(s.lock.current,mode==='retire');assert.equal(s.state.busy,mode==='retire');
 }
 for(const mode of ['late-success','late-failure','retire']){
  const s=setup();const work=s.api.run(()=>s.api.save(selected));s.auth();await flush();await wait();
  assert.match(s.state.error,/steht noch aus/);assert.equal(s.lock.current,true);await s.api.run(()=>s.api.save(selected));assert.equal(s.calls.write,1);
  if(mode==='retire'){s.lifetime.close();s.lifetime.open();s.state.error='new';s.state.busy=true;s.lock.current=true;}
  s.write(mode==='late-failure'?null:row);await work;
  assert.equal(s.lock.current,mode==='retire');assert.equal(s.state.busy,mode==='retire');
  assert.equal(s.state.ready,mode!=='late-failure');
  if(mode==='late-success')assert.equal(s.state.error,'');
  if(mode==='retire')assert.equal(s.state.error,'new');
 }
 for(const mode of ['success','reject','timeout','retire']){
  const s=setup();const work=s.api.run(s.api.locate);
  if(mode==='success')s.gps();
  else if(mode==='reject')s.gpsReject(Error('denied'));
  else if(mode==='retire'){s.lifetime.close();s.pending.current.abort();s.lifetime.open();s.lock.current=true;s.state.busy=true;}
  await work;
  assert.equal(s.calls.geo,1);assert.equal(s.calls.locate,mode==='success'?1:0);assert.equal(s.lock.current,mode==='retire');
  if(mode==='timeout'||mode==='retire'){s.gps();await flush();assert.equal(s.calls.locate,0);}
 }
});
