import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePhotonRegions,createPhotonGeocoder} from '../src/lib/rankingGeocoder.ts';
const city={type:'city',countrycode:'DE',country:'Deutschland',name:'Stuttgart',osm_type:'R',osm_id:123,state:'Baden-Württemberg'};
const payload=(...p)=>({features:p.map(properties=>({properties}))});
test('accepts identifiable settlements only and separates homonyms',()=>{
 const rows=parsePhotonRegions(payload(city,city,{...city,osm_id:456},{...city,type:'house',name:'Private address'},{...city,osm_type:'bad'}));
 assert.equal(rows.length,2);
 assert.equal(rows[0].region.cityId,'osm:R:123');
 assert.equal(rows[1].region.cityId,'osm:R:456');
 assert.throws(()=>parsePhotonRegions({}),/Invalid/);
});
test('location lookup rounds coordinates and omits credentials; duplicate request cached',async()=>{
 const calls=[];
 const api=createPhotonGeocoder(async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>payload(city)};});
 const hit=await api.locate(48.123456,9.123456);
 assert.equal(hit.region.cityName,'Stuttgart');
 await api.locate(48.123456,9.123456);
 assert.equal(calls.length,1);
 const u=new URL(calls[0].url);
 assert.equal(u.searchParams.get('lat'),'48.123');
 assert.equal(u.searchParams.get('lon'),'9.123');
 assert.equal(calls[0].options.credentials,'omit');
 assert.equal(calls[0].options.referrerPolicy,'no-referrer');
 assert.equal(calls[0].options.cache,'no-store');
 assert.equal(calls[0].options.redirect,'error');
 await assert.rejects(api.locate(91,0),/Invalid/);
});
test('country search is scoped and short query does not call provider',async()=>{
 let calls=0;
 const api=createPhotonGeocoder(async(url)=>{calls++;assert.equal(new URL(url).searchParams.get('countrycode'),'DE');return {ok:true,json:async()=>payload(city,{...city,countrycode:'AT'})};});
 assert.deepEqual(await api.search('x'),[]);
 assert.equal((await api.search('Stuttgart','DE')).length,1);
 assert.equal(calls,1);
});

test('administrative associations are not selectable and country scope excludes homonymous cities',async()=>{
 const country={type:'country',countrycode:'JP',name:'Japan',country:'Japan'};
 const association={...city,name:'VVG der Stadt Backnang',osm_id:456};
 assert.equal(parsePhotonRegions(payload(association,city)).length,1);
 const api=createPhotonGeocoder(async(url)=>{assert.deepEqual(new URL(url).searchParams.getAll('layer'),['country']);return {ok:true,json:async()=>payload(country,{...city,name:'Japan'})};});
 const hits=await api.search('Japan',undefined,undefined,'country');
 assert.equal(hits.length,1);assert.equal(hits[0].region.countryCode,'JP');assert.equal(hits[0].region.cityId,null);
});


test('Photon deadline bounds both fetch and JSON and retires late transports without caching or unlocking a successor',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:100000});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 for(const scenario of ['fetch-timeout','body-timeout','fetch-abort','body-abort']){
  const parent=new AbortController(),calls=[];
  let release,releaseNext,bodyReads=0;
  const api=createPhotonGeocoder((url,options)=>{
   calls.push({url,options});
   if(calls.length===1){
    const stalled=new Promise(resolve=>{release=resolve;});
    if(scenario.startsWith('fetch'))return stalled;
    return Promise.resolve({ok:true,json:()=>{bodyReads++;return stalled;}});
   }
   return new Promise(resolve=>{releaseNext=resolve;});
  });
  const first=api.search('Stuttgart',undefined,parent.signal);
  const rejected=assert.rejects(first,scenario.endsWith('timeout')?/deadline exceeded/:/Request aborted/);
  await flush();
  assert.equal(calls.length,1);
  assert.equal(bodyReads,scenario.startsWith('body')?1:0);
  await assert.rejects(api.search('Backnang'),/Bitte kurz warten/);
  if(scenario.endsWith('timeout')){
   t.mock.timers.tick(7999);await flush();
   assert.equal(calls[0].options.signal.aborted,false);
   t.mock.timers.tick(1);
  }else parent.abort();
  await rejected;
  assert.equal(calls[0].options.signal.aborted,true);
  t.mock.timers.tick(1000);
  const next=api.search('Stuttgart');
  await flush();
  assert.equal(calls.length,2);
  release(scenario.startsWith('fetch')?{ok:true,json:async()=>{bodyReads++;return payload(city);}}:payload(city));
  await flush();
  assert.equal(bodyReads,scenario.startsWith('body')?1:0);
  assert.equal(calls[1].options.signal.aborted,false);
  await assert.rejects(api.search('Stuttgart'),/Bitte kurz warten/);
  releaseNext({ok:true,json:async()=>payload({...city,name:'Backnang',osm_id:456})});
  const rows=await next;
  assert.equal(rows[0].region.cityName,'Backnang');
  assert.deepEqual(await api.search('Stuttgart'),rows);
  assert.equal(calls.length,2);
  t.mock.timers.tick(1000);
 }
});

test('Photon search and reverse lookup prohibit redirects and retry without caching a rejected request',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:100000});
 for(const mode of ['search','locate']){
  let calls=0;
  const api=createPhotonGeocoder(async(url,options)=>{
   calls++;
   assert.equal(new URL(url).origin,'https://photon.komoot.io');
   assert.equal(options.redirect,'error');
   assert.equal(options.credentials,'omit');
   assert.equal(options.referrerPolicy,'no-referrer');
   assert.equal(options.cache,'no-store');
   if(calls===1)throw new TypeError('Redirect blocked');
   return {ok:true,json:async()=>payload(city)};
  });
  const lookup=()=>mode==='search'?api.search('Stuttgart'):api.locate(48.123456,9.123456);
  await assert.rejects(lookup(),/Redirect blocked/);
  assert.equal(calls,1);
  t.mock.timers.tick(1000);
  assert.ok(await lookup());
  assert.equal(calls,2);
  assert.ok(await lookup());
  assert.equal(calls,2);
 }
});
test('Photon pre-abort and transport errors cannot create a cache entry',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:100000});
 let calls=0;
 const api=createPhotonGeocoder(async()=>{
  calls++;
  if(calls===1)throw Error('offline');
  if(calls===2)return {ok:true,json:async()=>{throw Error('bad body');}};
  return {ok:true,json:async()=>payload(city)};
 });
 const parent=new AbortController();parent.abort();
 await assert.rejects(api.search('Stuttgart',undefined,parent.signal),/cancelled/);
 assert.equal(calls,0);
 await assert.rejects(api.search('Stuttgart'),/offline/);
 t.mock.timers.tick(1000);
 await assert.rejects(api.search('Stuttgart'),/bad body/);
 t.mock.timers.tick(1000);
 assert.equal((await api.search('Stuttgart'))[0].region.cityName,'Stuttgart');
 assert.equal(calls,3);
});
