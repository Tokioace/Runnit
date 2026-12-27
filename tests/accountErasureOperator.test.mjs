import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {processTestErasure,validateTestTarget,createTestProjectFetch} from '../scripts/account-erasure-core.mjs';
const userId='00000000-0000-4000-8000-000000000011';
const ref='aaaaaaaaaaaaaaaaaaaa',url='https://'+ref+'.supabase.co';
const expectedEmail='runnit-test-erasure@example.invalid';
const opts={ref,url,userId,expectedEmail,syntheticOnly:'synthetic-only',sessionProbe:{before:async()=>{},assertFresh:()=>true,after:async()=>{}}};
function mock({request=true,active=0,gate=true,provider='email',residual=false,missingRegion=false,missingCourses=false,courseCount=1,failDelete=false,email=expectedEmail,anonymous=false}={}){
 let deleted=false,calls=0;
 const client={auth:{admin:{
   getUserById:async()=>deleted?{error:{status:404}}:{data:{user:{id:userId,email,is_anonymous:anonymous,email_confirmed_at:'2026-11-25',identities:[{provider}]}}},
   deleteUser:async(id,soft)=>{calls++;assert.equal(id,userId);assert.equal(soft,false);if(failDelete)return {error:{status:500}};deleted=true;return {data:{}};}
 }},async rpc(name,args){
   if(name==='runnit_test_course_count'){
     assert.deepEqual(args,{p_subject:userId});
     if(missingCourses)return {error:{code:'42501'}};
     return {data:deleted?(residual==='private_courses'?1:0):courseCount};
   }
   assert.equal(name,'runnit_test_erasure_gate');
   return {data:gate};
 },from(table){
   assert.notEqual(table,'private_courses');
   let matched=false;
   const query={select(){return this},eq(col,val){if(col==='status')matched=true;return this},or(){return this},
     maybeSingle:async()=>({data:request?{user_id:userId,requested_at:'2026-11-25T12:00:00Z'}:null}),
     then(resolve){return Promise.resolve((missingRegion&&table==='runner_ranking_regions')?{error:{code:'42P01'}}:{count:matched?active:deleted?(residual&&(residual===true?table==='users':table===residual)?1:0):table==='users'||table==='account_deletion_requests'?1:0}).then(resolve)}};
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

test('only the designated rehearsal requires the restricted count before and after erasure',async()=>{
 const legacy=mock({missingCourses:true});
 const legacyDry=await processTestErasure(legacy.client,opts);
 assert.equal(legacyDry.status,'dry-run');
 assert.equal('private_courses' in legacyDry.counts,false);
 const scoped={...opts,ref:receiptProject,url:'https://'+receiptProject+'.supabase.co'};
 const dry=await processTestErasure(mock().client,scoped);
 assert.equal(dry.counts.private_courses,1);
 for(const options of [{missingCourses:true},...[null,false,-1,1.2,Number.MAX_SAFE_INTEGER+1,'1'].map(courseCount=>({courseCount}))]){
   const x=wired(options);
   await assert.rejects(processTestErasure(x.m.client,scoped),/Cannot verify private_courses/);
   await assert.rejects(x.execute(),/Cannot verify private_courses/);
   assert.equal(x.m.calls(),0);
   assert.deepEqual(x.history,[]);
 }
 const residual=wired({residual:'private_courses'});
 await assert.rejects(residual.execute(),/Residual data detected/);
 assert.equal(residual.m.calls(),1);
 assert.deepEqual(residual.history,[['prepare',0]]);
 const clean=wired();
 assert.equal((await clean.execute()).counts.private_courses,0);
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

import {createTestReceipt,receiptProject} from '../scripts/account-erasure-notice.mjs';
function wired(options={},config={},probe=opts.sessionProbe){
  const m=mock(options);
  const ref=receiptProject, url='https://'+ref+'.supabase.co';
  const token='test.'+Buffer.from(JSON.stringify({sub:userId})).toString('base64url')+'.stub';
  const key='sb_secret_'+'a'.repeat(28);
  const history=[], control='00000000-0000-4000-8000-000000000022';
  const receipt=createTestReceipt({url,ref,userId,key,control,token},async (endpoint,init)=>{
    assert.equal(endpoint,url+'/functions/v1/runnit-test-erasure-receipt');
    assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
    assert.equal(init.headers.apikey,key);
    const data=JSON.parse(init.body);
    assert.deepEqual(Object.keys(data).sort(),['control','phase','token']);
    assert.equal(data.token,token);assert.equal(data.control,control);
    history.push([data.phase,m.calls()]);
    if(config.lost===data.phase)throw Error('confidential');
    return Response.json({state:data.phase==='prepare'?'prepared':config.outcome||'simulated'});
  });
  const execute=()=>processTestErasure(m.client,{...opts,ref,url,receipt,sessionProbe:probe,execute:true,confirmation:'DELETE SYNTHETIC '+userId});
  return {m,history,execute,receipt};
}
test('receipt preflight is mandatory on the designated project only',async()=>{
 const x=wired({},{lost:'prepare'});await assert.rejects(x.execute(),/Unconfirmed/);assert.equal(x.m.calls(),0);
 const m=mock();const ref=receiptProject,url='https://'+ref+'.supabase.co';
 await assert.rejects(processTestErasure(m.client,{...opts,ref,url,execute:true,confirmation:'DELETE SYNTHETIC '+userId}),/mandatory/);
 assert.equal(m.calls(),0);
 const dry=await processTestErasure(m.client,{...opts,ref,url});
 assert.equal(dry.status,'dry-run');assert.equal(m.calls(),0);
});
test('failed erasure, residue and session access suppress completion',async()=>{
 for(const failure of [{failDelete:true},{residual:'private_courses'},{residual:true}]){
   const x=wired(failure);await assert.rejects(x.execute());assert.deepEqual(x.history,[['prepare',0]]);
 }
 const x=wired({}, {}, {...opts.sessionProbe,after:async()=>{throw Error('active')}});
 await assert.rejects(x.execute());assert.deepEqual(x.history,[['prepare',0]]);
});
test('completion after verified deletion uses one attempt with distinct outcomes',async()=>{
 for(const config of [{lost:'complete'},{outcome:'simulated'},{outcome:'accepted'},{outcome:'untrusted'}]){
   const x=wired({},config);const result=await x.execute();
   assert.equal(result.notice,['simulated','accepted'].includes(config.outcome)?config.outcome:'review');
   assert.equal(result.notificationRequired,config.outcome!=='accepted');
   assert.equal(await x.receipt.complete(),'review');
   assert.deepEqual(x.history,[['prepare',0],['complete',1]]);assert.equal(x.m.calls(),1);
   assert.ok(!JSON.stringify(result).includes('confidential'));
 }
});

test('a stale or missing session check blocks deletion even with a receipt service',async()=>{
 const absent=wired({}, {}, {...opts.sessionProbe,assertFresh:undefined});
 await assert.rejects(absent.execute(),/freshness/);
 assert.equal(absent.m.calls(),0);
 assert.deepEqual(absent.history,[]);
 for(const assertFresh of [()=>false,()=>{throw Error('expired')}]) {
   const delayed=wired({}, {}, {...opts.sessionProbe,assertFresh});
   await assert.rejects(delayed.execute(),/expired|freshness/);
   assert.deepEqual(delayed.history,[['prepare',0]]);
   assert.equal(delayed.m.calls(),0);
 }
});
