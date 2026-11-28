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
