import test from 'node:test';
import assert from 'node:assert/strict';
import {readConfig,runAuthSmoke} from '../scripts/hosted-auth-smoke.mjs';
const idA='00000000-0000-4000-8000-000000000011',idB='00000000-0000-4000-8000-000000000012';
const courseId='30000000-0000-4000-8000-000000000001';
function completedRun(distance){
 return {user_id:idA,target_distance_m:distance,run_state:'finished',elapsed_ms:distance*150,
  id:'40000000-0000-4000-8000-'+String(distance).padStart(12,'0')};
}
const env={RUNNIT_NATIVE_TEST_REF:'abcdefghijklmnopqrst',RUNNIT_NATIVE_TEST_DATA_CONFIRMED:'synthetic-only',
 RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY:'sb_publishable_fake_test_key_123456',
 RUNNIT_API_TEST_EMAIL_A:'runnit-test-a@example.invalid',RUNNIT_API_TEST_EMAIL_B:'runnit-test-b@example.invalid',
 RUNNIT_API_TEST_PASSWORD_A:'synthetic-password-a',RUNNIT_API_TEST_PASSWORD_B:'synthetic-password-b',
 RUNNIT_API_TEST_ID_A:idA,RUNNIT_API_TEST_ID_B:idB};
test('hosted smoke refuses production and missing explicit synthetic identity',()=>{
 const config=readConfig(env);assert.equal(config.url,'https://abcdefghijklmnopqrst.supabase.co');
 for(const change of [{RUNNIT_NATIVE_TEST_REF:'fcbffqcmvgdojsdfwgyt'},{RUNNIT_NATIVE_TEST_REF:'jyimbfnrqszduomisvfj'},{RUNNIT_NATIVE_TEST_DATA_CONFIRMED:''},{RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY:'sb_secret_never'},{RUNNIT_API_TEST_EMAIL_A:'real@example.invalid'},{RUNNIT_API_TEST_ID_B:idA},{RUNNIT_API_TEST_PASSWORD_A:''}])assert.throws(()=>readConfig({...env,...change}));
});
const capabilities=[
 ['/rest/v1/rpc/runnit_sprint_capability','runnit/sprint-60-v1'],
 ['/rest/v1/rpc/runnit_street_capability','runnit/street-v8']
];
function fixture({leak=false,stale=false,error=false,revokedRefresh=false,badRotation=false,badRejection=false,profileLeak=false,emptyProfile=false,badColumnDenial=false,badNickname=false,guestProfileLeak=false,invalidExpiry=false,nearExpiry=false,expireOnLogout=false,invalidateOnRotation=false,badRole=false}={}){
 const seenRuns=new Set();
 const sessions=new Map(),tokens=new Map(),refreshes=new Map(),consentReads=[];let sequence=0,logoutCount=0,refreshCount=0,clock=1000000;
 const reply=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
 const request=async(url,opts)=>{
  const u=new URL(url);assert.equal(u.hostname,'abcdefghijklmnopqrst.supabase.co');assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');assert.ok(opts.signal);
  assert.equal(opts.headers.apikey,env.RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY);
  if(u.pathname.startsWith('/rest/v1/rpc/')){
   assert.equal(sessions.size,0);
   assert.equal(opts.method,'POST');
   assert.equal(opts.body,'{}');
   assert.equal(u.search,'');
   assert.deepEqual(opts.headers,{apikey:env.RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY,accept:'application/json',
    'x-client-info':'runnit/sprint-60-v1','content-type':'application/json'});
   const entry=capabilities.find(([path])=>path===u.pathname);
   assert.ok(entry);
   return reply(entry[1]);
  }
  const token=opts.headers.authorization?.slice(7);
  function issue(session,previous){
   const t='fake.'+Buffer.from(JSON.stringify({sub:session.id,session_id:session.sid,role:badRole?'anon':'authenticated',exp:invalidExpiry?undefined:nearExpiry?1020:4600})).toString('base64url')+'.'+(++sequence);
   const refresh=badRotation&&previous?previous:'refresh-'+sequence;
   tokens.set(t,session);refreshes.set(refresh,session);
   return reply({access_token:t,refresh_token:refresh,user:{id:session.id,email:session.email}});
  }
  if(u.pathname==='/auth/v1/token'){
   const body=JSON.parse(opts.body);
   if(u.searchParams.get('grant_type')==='refresh_token'){
    const session=refreshes.get(body.refresh_token);
    if(!session||session.revoked&&!revokedRefresh)return reply({error_code:badRejection?'unexpected':'refresh_token_not_found'},400);
    refreshCount++;
    if(invalidateOnRotation)for(const [t,s] of tokens)if(s===session)tokens.delete(t);
    if(revokedRefresh&&session.revoked)session.revoked=false;
    return issue(session,body.refresh_token);
   }
   const id=body.email===env.RUNNIT_API_TEST_EMAIL_A?idA:idB;
   const sid='10000000-0000-4000-8000-'+String(sequence+1).padStart(12,'0');
   const session={id,sid,email:body.email,revoked:false};sessions.set(sid,session);
   return issue(session);
  }
  if(u.pathname==='/auth/v1/logout'){
   assert.equal(u.searchParams.get('scope'),'local');tokens.get(token).revoked=true;logoutCount++;if(expireOnLogout)clock=4600000;return reply(null,204);
  }
  const session=tokens.get(token),isPrefs=u.pathname.endsWith('runner_stats_preferences');
  if(u.pathname==='/rest/v1/private_courses'){
   assert.equal(opts.method,'GET');
   assert.equal(opts.headers['x-client-info'],'runnit/sprint-60-v1');
   assert.equal(u.searchParams.get('select'),'user_id,id');
   assert.equal(u.searchParams.get('user_id'),'eq.'+idA);
   assert.equal(u.searchParams.get('limit'),'1');
   if(session?.id!==idA||session.revoked)return reply([]);
   return reply([{user_id:idA,id:courseId}]);
  }
  if(u.pathname==='/rest/v1/ghost_run_sessions'){
   assert.equal(opts.method,'GET');
   const distance=u.searchParams.get('target_distance_m');
   const modern=opts.headers['x-client-info']==='runnit/sprint-60-v1';
   const base={user_id:'eq.'+idA,limit:'1',select:'user_id,target_distance_m',target_distance_m:distance};
   const denied=session?.id!==idA||session.revoked;
   if(denied||(!modern&&distance==='eq.60')){
    if(denied)assert.equal(distance,'in.(50,60,100)');
    assert.deepEqual(Object.fromEntries(u.searchParams),base);
    return reply([]);
   }
   assert.ok(['eq.50','eq.60','eq.100'].includes(distance));
   const run=completedRun(Number(distance.slice(3)));
   const filter=seenRuns.has(distance)?{id:'eq.'+run.id}:{order:'id.asc'};
   assert.deepEqual(Object.fromEntries(u.searchParams),{...base,select:base.select+',id,run_state,elapsed_ms',
    run_state:'eq.finished',...filter});
   seenRuns.add(distance);
   return reply([run]);
  }
  const field=isPrefs?'user_id':'id',wanted=u.searchParams.get(field).slice(3);
  if(error&&wanted===idB&&session?.id===idA)return reply(null,500);
  if(!session||session.revoked&&!stale){
   if(!isPrefs&&!session&&guestProfileLeak)return reply([{id:wanted}]);
   return reply([]);
  }
  if(!isPrefs){
   const select=u.searchParams.get('select');
   if(select==='id,leaderboard_opt_in'){
    assert.equal(opts.method,'GET');
    assert.equal(wanted,session.id);
    consentReads.push(wanted);
    return reply([{id:wanted,leaderboard_opt_in:wanted===idA}]);
   }
   if(select==='id,username')return reply([{id:wanted,username:'Synthetic Runner',...(badNickname?{location:'synthetic'}:{})}]);
   if(select!=='id'){
    if(profileLeak)return reply([{[select]:'synthetic'}]);
    if(emptyProfile)return reply([]);
    return reply({code:badColumnDenial?'PGRST204':'42501'},403);
   }
  }
  return reply((session.id===wanted||leak)?[{[field]:wanted}]:[]);
 };
 return {request,sessions,consentReads,now:()=>clock,get logoutCount(){return logoutCount;},get refreshCount(){return refreshCount;}};
}
test('both public versions are required in order before the first password request',async()=>{
 const f=fixture(),paths=[];
 const result=await runAuthSmoke(readConfig(env),async(url,opts)=>{
  paths.push(new URL(url).pathname);
  return f.request(url,opts);
 },f.now);
 assert.deepEqual(paths.slice(0,3),[...capabilities.map(([path])=>path),'/auth/v1/token']);
 assert.equal(result.sprintCapability,true);
 assert.equal(result.streetCapability,true);
});

test('missing, stale or malformed capability replies stop before credentials or protected reads',async()=>{
 for(const [index,[path,expected]] of capabilities.entries()){
  for(const respond of [
   ()=>Response.json(expected,{status:206}),()=>Response.json({code:'PGRST202'},{status:404}),
   ()=>Response.json(expected,{status:403}),()=>Response.json(expected,{status:503}),
   ()=>Response.json(null),()=>Response.json([expected]),()=>Response.json({version:expected}),
   ()=>Response.json('runnit/street-v1'),()=>Response.json('runnit/street-v2'),()=>Response.json('runnit/street-v3'),
   ()=>Response.json('runnit/street-v4'),()=>Response.json('runnit/street-v5'),()=>Response.json('runnit/street-v6'),
   ()=>Response.json('runnit/street-v7'),
   ()=>Response.json(capabilities[1-index][1]),
   ()=>new Response('invalid'),()=>{throw Error('offline');}
  ]){
   const f=fixture(),paths=[];
   await assert.rejects(runAuthSmoke(readConfig(env),async(url,opts)=>{
    const current=new URL(url).pathname;
    paths.push(current);
    const valid=await f.request(url,opts);
    return current===path?respond():valid;
   },f.now),/capability|Test API request failed/);
   assert.deepEqual(paths,capabilities.slice(0,index+1).map(([name])=>name));
   assert.equal(f.sessions.size,0);
  }
 }
});

test('real request contract proves independent sessions and explicit revoked bearer denial',async()=>{
 const f=fixture();const result=await runAuthSmoke(readConfig(env),f.request,f.now);
 assert.equal(result.sprintHistoryCompatibility,true);assert.equal(result.privateGhostIsolation,true);
 assert.equal(result.sprintFinishesRetained,true);
 assert.ok(Object.values(result).every(value=>value===true));
 assert.equal(result.revocationBeforeTokenExpiry,true);assert.equal(result.revokedBearerDenied,true);assert.equal(result.independentSessionRetained,true);
 assert.equal(f.logoutCount,3);assert.equal(f.refreshCount,2);assert.ok([...f.sessions.values()].every(s=>s.revoked));
 assert.equal(result.publicNicknameReadable,true);assert.equal(result.privateProfileColumnsDenied,true);assert.equal(result.guestProfileDenied,true);
 assert.equal(result.ownLeaderboardConsentReadable,true);
 assert.deepEqual(f.consentReads,[idA,idB]);
 assert.equal(result.refreshRotation,true);assert.equal(result.revokedRefreshDenied,true);assert.equal(result.independentRefreshRetained,true);
});
test('own ranking consent requires the exact profile, one row and a boolean on each account',async()=>{
 for(const id of [idA,idB]){
  const valid={id,leaderboard_opt_in:false};
  for(const rows of [[],[valid,valid],[{...valid,id:id===idA?idB:idA}],[{id}],
   ...[null,0,1,'false','true'].map(value=>[{id,leaderboard_opt_in:value}]),[{...valid,location:'synthetic'}]]){
   const f=fixture();
   const request=async(url,opts)=>{
    const response=await f.request(url,opts);
    const query=new URL(url).searchParams;
    if(query.get('select')==='id,leaderboard_opt_in'&&query.get('id')==='eq.'+id)return Response.json(rows);
    return response;
   };
   await assert.rejects(runAuthSmoke(readConfig(env),request,f.now),/Own fixture row missing|Unexpected ranking consent/);
   assert.equal(f.logoutCount,3);
  }
 }
});

test('guest and revoked REST denials reject invalid JSON and unrelated authorization errors',async()=>{
 for(const [status,guest] of [[401,true],[403,false]]){
  for(const body of ['<html>Gateway failure</html>','null','{}','{"code":"PGRST301"}','{"code":42501}','{"code":"42501"}']){
   const f=fixture();
   const request=async(url,opts)=>{
    const response=await f.request(url,opts);
    const {pathname,searchParams}=new URL(url);
    if(pathname==='/rest/v1/users'&&searchParams.get('select')==='id'&&
     (guest?!opts.headers.authorization:f.logoutCount>0))return new Response(body,{status});
    return response;
   };
   const check=runAuthSmoke(readConfig(env),request,f.now);
   if(body==='{"code":"42501"}')await check;
   else await assert.rejects(check,/permission rejection|privilege rejection/);
   assert.equal(f.logoutCount,3);
  }
 }
});
test('privacy leak, stale bearer access and server error fail and clean up',async()=>{
 for(const options of [{leak:true},{stale:true},{error:true}]){
  const f=fixture(options);await assert.rejects(runAuthSmoke(readConfig(env),f.request,f.now));
  assert.ok([...f.sessions.values()].every(s=>s.revoked));
 }
});

test('refresh rotation, revoked refresh acceptance and unrelated API errors cannot pass',async()=>{
 for(const options of [{revokedRefresh:true},{badRotation:true},{badRejection:true}]){
  const f=fixture(options);await assert.rejects(runAuthSmoke(readConfig(env),f.request,f.now));
  assert.ok([...f.sessions.values()].every(s=>s.revoked));
 }
});

test('profile privacy requires explicit column denial and a working public nickname read',async()=>{
 for(const options of [{profileLeak:true},{emptyProfile:true},{badColumnDenial:true},{badNickname:true},{guestProfileLeak:true}]){
  const f=fixture(options);
  await assert.rejects(runAuthSmoke(readConfig(env),f.request,f.now));
  assert.ok([...f.sessions.values()].every(s=>s.revoked));
 }
});

test('logout proof requires unexpired access tokens and positive controls for both generations',async()=>{
 for(const [options,message] of [
  [{invalidExpiry:true},/Missing or invalid access token expiry/],
  [{nearExpiry:true},/expiry too close/],
  [{expireOnLogout:true},/expiry too close/],
  [{invalidateOnRotation:true},/Own fixture row missing/]
 ]){
  const f=fixture(options);
  await assert.rejects(runAuthSmoke(readConfig(env),f.request,f.now),message);
  assert.ok([...f.sessions.values()].every(s=>s.revoked));
 }
});


test('direct smoke invocation validates synthetic accounts before any request',async()=>{
 const config=readConfig(env);
 for(const accounts of [[],[config.accounts[0]], [config.accounts[0],{...config.accounts[1],id:idA}], [config.accounts[0],{...config.accounts[1],email:'real@example.invalid'}]]){
  let calls=0;
  await assert.rejects(runAuthSmoke({...config,accounts},async()=>{calls++;throw Error('unexpected');}));
  assert.equal(calls,0);
 }
});
test('unexpected JWT role fails and cleans up the correlated test session',async()=>{
 const f=fixture({badRole:true});
 await assert.rejects(runAuthSmoke(readConfig(env),f.request,f.now),/Unexpected access token role/);
 assert.ok([...f.sessions.values()].every(s=>s.revoked));
});

test('direct smoke rejects both known real-data targets before any request',async()=>{
 const config=readConfig(env);
 for(const ref of ['fcbffqcmvgdojsdfwgyt','jyimbfnrqszduomisvfj']){
  let calls=0;
  await assert.rejects(runAuthSmoke({...config,url:'https://'+ref+'.supabase.co'},async()=>{calls++;throw Error('unexpected');}),/Synthetic-only URL required/);
  assert.equal(calls,0);
 }
});

test('Ghost history covers all three distances across legacy, current and independent logins',async()=>{
 const f=fixture(),visits=[];
 await runAuthSmoke(readConfig(env),async(url,opts)=>{
  const response=await f.request(url,opts);
  if(url.includes('/ghost_run_sessions?')){
   visits.push([f.logoutCount,opts.headers['x-client-info'],new URL(url).searchParams.get('target_distance_m')]);
  }
  return response;
 },f.now);
 const modern='runnit/sprint-60-v1';
 const own=(count,header)=>[50,60,100].map(distance=>[count,header,'eq.'+distance]);
 const denied=count=>[undefined,modern,'supabase-js-web/legacy'].map(header=>[count,header,'in.(50,60,100)']);
 assert.deepEqual(visits,[...own(0,undefined),...own(0,modern),...own(0,'supabase-js-web/legacy'),
  ...denied(0),...denied(0),...own(0,modern),...own(0,modern),...denied(1),...denied(1),...own(1,modern)]);
});
// Count occurrences within each query, independently of other distances.
// Owner reads: no header, current, legacy, both credentials, separate login.
// Denial reads: second account, guest, then both logged-out credentials.
async function rejectGhostRead(filter,occurrence,body,status=200){
 const f=fixture();
 let seen=0;
 await assert.rejects(runAuthSmoke(readConfig(env),async(url,opts)=>{
  const response=await f.request(url,opts);
  if(url.includes('/ghost_run_sessions?')&&new URL(url).searchParams.get('target_distance_m')===filter&&
     ++seen===occurrence)return Response.json(body,{status});
  return response;
 },f.now),/history|Ghost|Protected data|Denied read/);
 assert.equal(seen,occurrence);
 assert.equal(f.logoutCount,3);
}

test('a different run or a one-millisecond change fails on both credentials and the independent login',async()=>{
 for(const distance of [50,60,100]){
  const row=completedRun(distance);
  for(const occurrence of distance===60?[4,5,6]:[2,3,4,5,6]){
   await rejectGhostRead('eq.'+distance,occurrence,[{...row,id:'50000000-0000-4000-8000-000000000011'}]);
   await rejectGhostRead('eq.'+distance,occurrence,[{...row,elapsed_ms:row.elapsed_ms+1}]);
  }
 }
});

test('each distance needs its own valid finished run before comparing results',async()=>{
 const row=completedRun(60);
 for(const patch of [{id:null},{id:'invalid'},{id:completedRun(50).id},{run_state:'stopped'},
  ...[null,0,-1,'9000',9000.5,3600001].map(elapsed_ms=>({elapsed_ms}))]){
  await rejectGhostRead('eq.60',2,[{...row,...patch}]);
 }
});

test('Ghost history rejects missing compatibility, wrong owner, unexpected payload and failed reads',async()=>{
 const row=completedRun(60);
 for(const [occurrence,body,status] of [[1,[row]],[2,[]],[2,[{...row,user_id:idB}]],[2,[row,row]],
  [2,[{...row,unexpected:1}]],[2,[row],206],[3,[row]],[4,[]],[5,[]],[6,[]]]){
  await rejectGhostRead('eq.60',occurrence,body,status);
 }
 for(let i=1;i<=12;i++)await rejectGhostRead('in.(50,60,100)',i,[row]);
 for(const status of [503,206])await rejectGhostRead('in.(50,60,100)',4,[],status);
});

test('both 951 distances remain independently visible and private through refresh and logout',async()=>{
 for(const distance of [50,100]){
  const row=completedRun(distance);
  for(let i=1;i<=6;i++)await rejectGhostRead('eq.'+distance,i,[]);
  await rejectGhostRead('eq.'+distance,2,[{...row,target_distance_m:distance===50?100:50}]);
  for(let i=1;i<=12;i++)await rejectGhostRead('in.(50,60,100)',i,[row]);
 }
});

test('private course reads pin one owner row across refresh, logout and an independent login',async()=>{
 const f=fixture(),visits=[];
 const report=await runAuthSmoke(readConfig(env),async(url,opts)=>{
  const response=await f.request(url,opts);
  const u=new URL(url);
  if(u.pathname==='/rest/v1/private_courses'){
   const token=opts.headers.authorization?.slice(7);
   const actor=token?JSON.parse(Buffer.from(token.split('.')[1],'base64url')):null;
   const query=visits.length?{id:'eq.'+courseId}:{order:'id.asc'};
   assert.deepEqual(Object.fromEntries(u.searchParams),{select:'user_id,id',user_id:'eq.'+idA,limit:'1',...query});
   visits.push([f.logoutCount,actor?.sub,actor?.session_id,token]);
  }
  return response;
 },f.now);
 assert.deepEqual(visits.map(([count,id])=>[count,id]),[
  [0,idA],[0,idB],[0,undefined],[0,idA],[0,idA],[1,idA],[1,idA],[1,idA]
 ]);
 assert.equal(visits[0][3],visits[4][3]);
 assert.notEqual(visits[3][3],visits[4][3]);
 assert.equal(visits[3][3],visits[5][3]);
 assert.equal(visits[4][3],visits[6][3]);
 assert.notEqual(visits[0][2],visits[7][2]);
 assert.equal(report.privateCourseIsolation,true);
 assert.equal(report.privateCourseRetained,true);
 assert.ok(!JSON.stringify(report).includes(courseId));
});

test('private course probe rejects changed identity, extra fields, data leaks and incomplete responses',async()=>{
 const row={user_id:idA,id:courseId};
 async function rejectAt(index,body,status=200){
  const f=fixture();
  let seen=0;
  await assert.rejects(runAuthSmoke(readConfig(env),async(url,opts)=>{
   const response=await f.request(url,opts);
   if(new URL(url).pathname==='/rest/v1/private_courses'&&++seen===index)return Response.json(body,{status});
   return response;
  },f.now),/private course|Private course|Protected data|Protected read|Denied read/);
  assert.equal(seen,index);
  assert.equal(f.logoutCount,3);
  assert.ok([...f.sessions.values()].every(s=>s.revoked));
 }
 for(const i of [1,4,5,8])await rejectAt(i,[]);
 for(const item of [{...row,id:'invalid'},{...row,user_id:idB},{...row,name:'unexpected'}])await rejectAt(1,[item]);
 await rejectAt(1,[row,row]);
 await rejectAt(1,[row],206);
 for(const i of [4,5,8])await rejectAt(i,[{...row,id:'30000000-0000-4000-8000-000000000002'}]);
 for(const i of [2,3,6,7]){
  await rejectAt(i,[row]);
  await rejectAt(i,[],503);
  await rejectAt(i,{code:'PGRST204'},403);
 }
});
