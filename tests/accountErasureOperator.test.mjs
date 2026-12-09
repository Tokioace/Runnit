import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {processTestErasure,validateTestTarget,createTestProjectFetch} from '../scripts/account-erasure-core.mjs';
const userId='00000000-0000-4000-8000-000000000011';
const ref='aaaaaaaaaaaaaaaaaaaa',url='https://'+ref+'.supabase.co';
const expectedEmail='runnit-test-erasure@example.invalid';
const opts={ref,url,userId,expectedEmail,syntheticOnly:'synthetic-only',sessionProbe:{before:async()=>{},after:async()=>{}}};
function mock({request=true,active=0,gate=true,provider='email',residual=false,missingRegion=false,failDelete=false,email=expectedEmail,anonymous=false}={}){
 let deleted=false,calls=0;
 const client={auth:{admin:{
   getUserById:async()=>deleted?{error:{status:404}}:{data:{user:{id:userId,email,is_anonymous:anonymous,email_confirmed_at:'2026-11-25',identities:[{provider}]}}},
   deleteUser:async(id,soft)=>{calls++;assert.equal(id,userId);assert.equal(soft,false);if(failDelete)return {error:{status:500}};deleted=true;return {data:{}};}
 }},rpc:async()=>({data:gate}),from(table){
   let matched=false;
   const query={select(){return this},eq(col,val){if(col==='status')matched=true;return this},or(){return this},
     maybeSingle:async()=>({data:request?{user_id:userId,requested_at:'2026-11-25T12:00:00Z'}:null}),
     then(resolve){return Promise.resolve(missingRegion&&table==='runner_ranking_regions'?{error:{code:'42P01'}}:{count:matched?active:deleted?(residual&&(residual===true?table==='users':table===residual)?1:0):table==='users'||table==='account_deletion_requests'?1:0}).then(resolve)}};
   return query;
 }};
 return {client,calls:()=>calls};
}
test('production and mismatched URL always blocked',()=>{
 assert.throws(()=>validateTestTarget('https://fcbffqcmvgdojsdfwgyt.supabase.co','fcbffqcmvgdojsdfwgyt',userId));
 assert.throws(()=>validateTestTarget('https://other.example',ref,userId));
});
test('test-project transport forbids redirects and foreign credential targets before dispatch',async()=>{
 const calls=[],headers={apikey:'synthetic-fixture-key'},signal=new AbortController().signal;
 const request=createTestProjectFetch(url,ref,userId,async(input,init)=>{calls.push({input,init});return {ok:true};});
 for(const input of [url+'/auth/v1/admin/users/'+userId,new URL(url+'/rest/v1/duels'),new Request(url+'/rest/v1/rpc/runnit_test_erasure_gate')]){
  await request(input,{method:'POST',headers,signal,redirect:'follow',cache:'force-cache'});
 }
 assert.equal(calls.length,3);
 for(const call of calls){
  assert.equal(call.init.redirect,'error');assert.equal(call.init.cache,'no-store');
  assert.equal(call.init.method,'POST');assert.equal(call.init.headers,headers);assert.equal(call.init.signal,signal);
 }
 for(const input of ['https://other.invalid/',url+'.evil.invalid/',url.replace('https://','http://'),url.replace('https://','https://user@'),url.replace('https://','https://user:pass@'),'/rest/v1/duels','invalid',null,new Request('https://other.invalid/')]){
  await assert.rejects(request(input,{headers}),/Invalid test request target|Test request target mismatch/);
 }
 assert.equal(calls.length,3);
 assert.throws(()=>createTestProjectFetch('https://fcbffqcmvgdojsdfwgyt.supabase.co','fcbffqcmvgdojsdfwgyt',userId));
 const blocked=createTestProjectFetch(url,ref,userId,async()=>{throw new TypeError('redirect rejected');});
 await assert.rejects(blocked(url+'/auth/v1/user'),/redirect rejected/);
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 assert.match(read('scripts/account-erasure-test.mjs'),/global:\{fetch:createTestProjectFetch\(url,ref,userId\)\}/);
 assert.match(read('scripts/account-erasure-session-probe.mjs'),/const projectFetch=createTestProjectFetch\(url,ref,userId,fetcher\)/);
});
test('dry run checks prerequisites without deleting',async()=>{
 const m=mock();let before=0,after=0;
 const sessionProbe={before:async()=>{before++;assert.equal(m.calls(),0)},after:async()=>{after++}};
 assert.equal((await processTestErasure(m.client,{...opts,sessionProbe})).status,'dry-run');
 assert.equal(before,1);assert.equal(after,0);assert.equal(m.calls(),0);
});
test('missing request, active duel, missing schema and OAuth block deletion',async()=>{
 for(const options of [{request:false},{active:1},{gate:false},{provider:'apple'}]){
   const m=mock(options);await assert.rejects(processTestErasure(m.client,{...opts,execute:true,confirmation:'DELETE SYNTHETIC '+userId}));assert.equal(m.calls(),0);
 }
 const m=mock();await assert.rejects(processTestErasure(m.client,{...opts,execute:true}));assert.equal(m.calls(),0);
});
test('confirmed synthetic deletion verifies all tables and requires notification',async()=>{
 const m=mock();const result=await processTestErasure(m.client,{...opts,execute:true,confirmation:'DELETE SYNTHETIC '+userId});
 assert.equal(result.status,'verified-test-erasure');assert.equal(result.notificationRequired,true);assert.equal(result.counts.runner_ranking_regions,0);assert.equal(m.calls(),1);
 assert.ok(Object.values(result.counts).every(n=>n===0));
});
test('failed admin response or remaining records cannot report completion',async()=>{
 for(const options of [{failDelete:true},{residual:true}]){
   const m=mock(options);await assert.rejects(processTestErasure(m.client,{...opts,execute:true,confirmation:'DELETE SYNTHETIC '+userId}));assert.equal(m.calls(),1);
 }
});

test('erasure requires explicit synthetic project confirmation and matching synthetic email',async()=>{
 for(const patch of [{syntheticOnly:undefined},{syntheticOnly:'production'},{expectedEmail:undefined},{expectedEmail:'ordinary@example.invalid'},{expectedEmail:'runnit-test-other@example.invalid'}]){
  const m=mock();await assert.rejects(processTestErasure(m.client,{...opts,...patch,execute:true,confirmation:'DELETE SYNTHETIC '+userId}));assert.equal(m.calls(),0);
 }
 for(const config of [{email:'ordinary@example.invalid'},{email:null},{anonymous:true}]){
  const m=mock(config);await assert.rejects(processTestErasure(m.client,{...opts,execute:true,confirmation:'DELETE SYNTHETIC '+userId}));assert.equal(m.calls(),0);
 }
 const m=mock({email:expectedEmail.toUpperCase()});assert.equal((await processTestErasure(m.client,opts)).status,'dry-run');assert.equal(m.calls(),0);
});

test('dry run and execution fail closed without a complete session probe or successful preflight',async()=>{
 for(const execute of [false,true])for(const sessionProbe of [
  undefined,null,{}, {before:async()=>{}}, {after:async()=>{}},
  {before:async()=>{throw Error('preflight denied')},after:async()=>{}}
 ]){
  const m=mock();
  await assert.rejects(processTestErasure(m.client,{...opts,sessionProbe,execute,confirmation:execute?'DELETE SYNTHETIC '+userId:''}),/Stale-session probe required|preflight denied/);
  assert.equal(m.calls(),0);
 }
});
test('failed session denial after deletion cannot report verified erasure',async()=>{
 const m=mock();let before=0,after=0;
 const sessionProbe={before:async()=>{before++;assert.equal(m.calls(),0)},after:async()=>{after++;assert.equal(m.calls(),1);throw Error('session still active')}};
 await assert.rejects(processTestErasure(m.client,{...opts,sessionProbe,execute:true,confirmation:'DELETE SYNTHETIC '+userId}));
 assert.equal(before,1);assert.equal(after,1);
});

test('ranking membership is included in erasure preflight and residual verification',async()=>{
 const missing=mock({missingRegion:true});
 await assert.rejects(processTestErasure(missing.client,{...opts,execute:true,confirmation:'DELETE SYNTHETIC '+userId}),/Cannot verify runner_ranking_regions/);
 assert.equal(missing.calls(),0);
 const residual=mock({residual:'runner_ranking_regions'});
 await assert.rejects(processTestErasure(residual.client,{...opts,execute:true,confirmation:'DELETE SYNTHETIC '+userId}),/Residual data detected/);
 assert.equal(residual.calls(),1);
});

test('mixed-data beta erasure and credential transport are blocked before any admin call',async()=>{
 const ref='jyimbfnrqszduomisvfj',url='https://'+ref+'.supabase.co';
 assert.throws(()=>validateTestTarget(url,ref,userId));
 assert.throws(()=>createTestProjectFetch(url,ref,userId));
 for(const execute of [false,true]){
  let calls=0;
  const client={auth:{admin:{getUserById:async()=>{calls++;throw Error('unexpected');},deleteUser:async()=>{calls++;throw Error('unexpected');}}}};
  await assert.rejects(processTestErasure(client,{...opts,url,ref,execute,confirmation:'DELETE SYNTHETIC '+userId}),/Explicit non-production project and synthetic user required/);
  assert.equal(calls,0);
 }
});
