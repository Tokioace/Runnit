// Operator-only test. No admin credential, sign-up or application data mutation.
import {pathToFileURL} from 'node:url';
import {isSyntheticTestProjectRef} from './synthetic-test-target.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function requireThat(condition,message){if(!condition)throw Error(message);}
function validateAccounts(accounts){
 requireThat(Array.isArray(accounts)&&accounts.length===2,'Two explicit synthetic accounts required');
 for(const account of accounts){
  requireThat(account&&typeof account.email==='string'&&/^runnit-test-[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(account.email),'Explicit synthetic test email required');
  requireThat(typeof account.password==='string'&&account.password.length>=12&&typeof account.id==='string'&&UUID.test(account.id),'Explicit test identity and password required');
 }
 requireThat(accounts[0].id.toLowerCase()!==accounts[1].id.toLowerCase()&&accounts[0].email.toLowerCase()!==accounts[1].email.toLowerCase(),'Distinct accounts required');
}
export function readConfig(env){
 const ref=env.RUNNIT_NATIVE_TEST_REF,key=env.RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY;
 requireThat(env.RUNNIT_NATIVE_TEST_DATA_CONFIRMED==='synthetic-only','Synthetic test project confirmation required');
 requireThat(typeof ref==='string'&&/^[a-z]{20}$/.test(ref)&&isSyntheticTestProjectRef(ref),'Distinct test project required');
 requireThat(typeof key==='string'&&/^sb_publishable_[A-Za-z0-9_-]{16,128}$/.test(key),'Publishable key required');
 const accounts=['A','B'].map(label=>{
  const email=env['RUNNIT_API_TEST_EMAIL_'+label],password=env['RUNNIT_API_TEST_PASSWORD_'+label];
  const id=env['RUNNIT_API_TEST_ID_'+label];
  requireThat(typeof email==='string'&&/^runnit-test-[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email),'Explicit synthetic test email required');
  requireThat(typeof password==='string'&&password.length>=12&&UUID.test(id||''),'Explicit test identity and password required');
  return {email,password,id};
 });
 validateAccounts(accounts);
 return {url:'https://'+ref+'.supabase.co',key,accounts};
}
export async function runAuthSmoke(config,request=fetch,now=Date.now){
 const {url,key,accounts}=config;
 requireThat(/^https:\/\/[a-z]{20}\.supabase\.co$/.test(url)&&isSyntheticTestProjectRef(url.slice(8,-12)),'Synthetic-only URL required');
 requireThat(/^sb_publishable_[A-Za-z0-9_-]{16,128}$/.test(key),'Publishable key required');
 validateAccounts(accounts);
 const live=new Map();
 const modern='runnit/sprint-60-v1';
 async function call(path,{token,method='GET',body,clientInfo}={}){
  const headers={apikey:key,accept:'application/json'};
  if(clientInfo)headers['x-client-info']=clientInfo;
  if(token)headers.authorization='Bearer '+token;
  if(body!==undefined)headers['content-type']='application/json';
  try{return await request(url+path,{method,headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),...(body===undefined?{}:{body:JSON.stringify(body)})});}
  catch{throw Error('Test API request failed');}
 }
 async function json(response,label){
  requireThat(response.ok,label+' rejected');
  try{return await response.json();}catch{throw Error(label+' invalid response');}
 }
 function session(data,account){
  const token=data?.access_token;
  requireThat(typeof token==='string'&&token.split('.').length===3,'Missing access token');
  let claims;
  try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));}catch{throw Error('Invalid access token claims');}
  // JWT decoding is solely for test correlation, never authorization.
  // Actual token validity is exercised by the protected server requests.
  requireThat(UUID.test(claims?.session_id||'')&&claims?.sub===account.id,'Unexpected session claims');
  live.set(claims.session_id,token);
  requireThat(claims.role==='authenticated','Unexpected access token role');
  requireThat(data.user?.id===account.id&&data.user?.email?.toLowerCase()===account.email.toLowerCase()&&data.user?.is_anonymous!==true,'Unexpected test identity');
  requireThat(typeof data.refresh_token==='string'&&data.refresh_token.length>0,'Missing refresh token');
  requireThat(Number.isSafeInteger(claims.exp),'Missing or invalid access token expiry');
  return {token,refresh:data.refresh_token,id:claims.session_id,exp:claims.exp};
 }
 function requireUnexpired(current){
  // Keep a clock-skew margin and test on both sides of the HTTP requests.
  requireThat(current.exp*1000-now()>=30000,'Access token expiry too close to prove revocation');
 }
 async function login(account){
  return session(await json(await call('/auth/v1/token?grant_type=password',{method:'POST',body:{email:account.email,password:account.password}}),'Password sign-in'),account);
 }
 async function rotate(current,account){
  const next=session(await json(await call('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:current.refresh}}),'Session refresh'),account);
  requireThat(next.id===current.id&&next.refresh!==current.refresh,'Refresh did not rotate within same session');
  return next;
 }
 async function logout(current){
  const response=await call('/auth/v1/logout?scope=local',{method:'POST',token:current.token});
  requireThat(response.ok,'Local logout not confirmed');live.delete(current.id);
 }
 async function rejectedRefresh(current,account){
  const response=await call('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:current.refresh}});
  if(response.ok){
   // A wrongly accepted refresh may have created another usable credential.
   // Track it for cleanup before failing the check.
   session(await json(response,'Unexpected refresh'),account);
   throw Error('Revoked refresh token accepted');
  }
  requireThat([400,401,403].includes(response.status),'Refresh rejection not established');
  let error;
  try{error=await response.json();}catch{throw Error('Invalid refresh rejection');}
  requireThat(['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired'].includes(error?.error_code||error?.code),'Unexpected refresh rejection reason');
 }
 async function rows(table,token,filter){
  const response=await call('/rest/v1/'+table+'?select='+ (table==='users'?'id':'user_id')+'&'+filter,{token});
  const data=await json(response,'Protected read');
  requireThat(Array.isArray(data),'Unexpected row response');return data;
 }
 function own(data,id,column){requireThat(data.length===1&&data[0]?.[column]===id,'Own fixture row missing');}
 async function privilegeRejection(response,label){
  let error;
  try{error=await response.json();}catch{throw Error('Invalid '+label+' permission rejection');}
  requireThat(error?.code==='42501',label+' privilege rejection not established');
 }
 async function denied(path,token,clientInfo){
  const response=await call(path,{token,clientInfo});
  // Do not treat network failures, missing tables, 5xx, or invalid JSON as denial.
  if(response.status===401||response.status===403)return privilegeRejection(response,'Protected read');
  const data=await json(response,'Denied read');
  requireThat(response.status===200&&Array.isArray(data)&&data.length===0,'Protected data visible or denial incomplete');
 }
 // Column-level access is a different boundary from row-level isolation.
 // A 200 with [] is not evidence that a restricted column grant is absent.
 async function deniedProfileColumn(column,id,token){
  const response=await call('/rest/v1/users?select='+column+'&id=eq.'+id,{token});
  requireThat(response.status===403&&!response.ok,'Restricted profile column not explicitly denied');
  await privilegeRejection(response,'Profile column');
 }
 // Match the app's public version discovery before sending any login data.
 for(const [name,expected] of [['sprint',modern],['street','runnit/street-v6']]){
  const response=await call('/rest/v1/rpc/runnit_'+name+'_capability',{method:'POST',body:{},clientInfo:modern});
  requireThat(response.status===200&&await json(response,name+' capability')===expected,name+' capability mismatch');
 }
 const [a,b]=accounts;
 // Pin one finished result per distance across clients and sessions. Keep
 // negative checks broad: even a stopped or different run must be hidden.
 const activeDistances=[50,60,100];
 const runs=new Map();
 const ghosts='/rest/v1/ghost_run_sessions?user_id=eq.'+a.id+'&limit=1&select=user_id,target_distance_m';
 async function ghostHistory(token,clientInfo){
  for(const distance of activeDistances){
   const hidden=distance===60&&clientInfo!==modern;
   const prior=runs.get(distance);
   const target='&target_distance_m=eq.'+distance;
   const path=hidden?ghosts+target:ghosts+',id,run_state,elapsed_ms'+target+
     '&run_state=eq.finished'+(prior?'&id=eq.'+prior.id:'&order=id.asc');
   const response=await call(path,{token,clientInfo});
   const data=await json(response,'Ghost history');
   requireThat(response.status===200&&Array.isArray(data),'Unexpected Ghost history response');
   if(hidden){
    requireThat(data.length===0,'Legacy history includes unsupported distance');
    continue;
   }
   const row=data[0];
   requireThat(data.length===1&&row?.user_id===a.id&&row.target_distance_m===distance&&
     typeof row.id==='string'&&UUID.test(row.id)&&row.run_state==='finished'&&
     Number.isSafeInteger(row.elapsed_ms)&&row.elapsed_ms>0&&row.elapsed_ms<=3600000&&
     Object.keys(row).length===5,'Missing or unexpected Ghost finish');
   if(prior){
    requireThat(row.id===prior.id&&row.elapsed_ms===prior.ms,'Ghost finish changed');
   }else{
    requireThat(!Array.from(runs.values()).some(run=>run.id.toLowerCase()===row.id.toLowerCase()),'Duplicate Ghost finish');
    runs.set(distance,{id:row.id,ms:row.elapsed_ms});
   }
  }
 }
 // Pin one synthetic course for every session. Never request names or geometry.
 const courses='/rest/v1/private_courses?select=user_id,id&user_id=eq.'+a.id+'&limit=1';
 async function ownCourse(token,expected){
  const path=courses+(expected?'&id=eq.'+expected:'&order=id.asc');
  const response=await call(path,{token,clientInfo:modern});
  const data=await json(response,'Private course');
  requireThat(response.status===200&&Array.isArray(data)&&data.length===1&&
    data[0]?.user_id===a.id&&typeof data[0].id==='string'&&UUID.test(data[0].id)&&
    Object.keys(data[0]).length===2&&(!expected||data[0].id===expected),'Missing or unexpected private course');
  return data[0].id;
 }
 async function deniedGhosts(token){
  const path=ghosts+'&target_distance_m=in.('+activeDistances.join(',')+')';
  for(const header of [undefined,modern,'supabase-js-web/legacy'])await denied(path,token,header);
 }
 let report;
 try{
  const first=await login(a),second=await login(a),peer=await login(b);
  requireThat(new Set([first.id,second.id,peer.id]).size===3,'Independent sessions required');
  const refreshed=await rotate(first,a);
  const tokenA=refreshed.token,tokenA2=second.token,tokenB=peer.token;
  // Mirror the profile screen's own consent read. Only request the public
  // nickname and ID from the other account before the column denial checks.
  for(const [actor,peerAccount,token] of [[a,b,tokenA],[b,a,tokenB]]){
   const profile=await json(await call('/rest/v1/users?select=id,leaderboard_opt_in&id=eq.'+actor.id,{token}),'Own profile read');
   requireThat(Array.isArray(profile),'Unexpected row response');
   own(profile,actor.id,'id');
   requireThat(typeof profile[0].leaderboard_opt_in==='boolean'&&Object.keys(profile[0]).length===2,'Unexpected ranking consent');
   const data=await json(await call('/rest/v1/users?select=id,username&id=eq.'+peerAccount.id,{token}),'Public nickname read');
   requireThat(Array.isArray(data),'Unexpected nickname response');
   own(data,peerAccount.id,'id');
   requireThat(typeof data[0].username==='string'&&Object.keys(data[0]).every(key=>key==='id'||key==='username'),'Unexpected public profile fields');
   for(const column of ['location','city','country','joined_at','*']){
    await deniedProfileColumn(column,actor.id,token);
    await deniedProfileColumn(column,peerAccount.id,token);
   }
  }
  await denied('/rest/v1/users?select=id&id=eq.'+a.id,undefined);
  // Profiles may be intentionally public to authenticated users; private
  // preference rows are the actual cross-user privacy assertion.
  own(await rows('runner_stats_preferences',tokenA,'user_id=eq.'+a.id),a.id,'user_id');
  own(await rows('runner_stats_preferences',tokenB,'user_id=eq.'+b.id),b.id,'user_id');
  const prefs='/rest/v1/runner_stats_preferences?select=user_id&user_id=eq.';
  await denied(prefs+b.id,tokenA);
  await denied(prefs+a.id,tokenB);
  await denied(prefs+a.id,undefined);
  await ghostHistory(tokenA);
  await ghostHistory(tokenA,modern);
  await ghostHistory(tokenA,'supabase-js-web/legacy');
  const courseId=await ownCourse(tokenA);
  const protectedCourse=courses+'&id=eq.'+courseId;
  await denied(protectedCourse,tokenB,modern);
  await denied(protectedCourse,undefined,modern);
  await deniedGhosts(tokenB);
  await deniedGhosts(undefined);
  // Both token generations must actually be usable immediately before logout.
  // Otherwise an already-invalid token could give a false revocation result.
  for(const current of [first,refreshed]){
   requireUnexpired(current);
   own(await rows('runner_stats_preferences',current.token,'user_id=eq.'+a.id),a.id,'user_id');
   own(await rows('users',current.token,'id=eq.'+a.id),a.id,'id');
   await ghostHistory(current.token,modern);
   await ownCourse(current.token,courseId);
   requireUnexpired(current);
  }
  await logout(refreshed);
  // Test both access token generations and the last refresh credential after logout.
  // Do not reuse a rotated token on a live session: Supabase allows a reuse window.
  for(const current of [first,refreshed]){
   requireUnexpired(current);
   await denied(prefs+a.id,current.token);
   await deniedGhosts(current.token);
   await denied(protectedCourse,current.token,modern);
   await denied('/rest/v1/users?select=id&id=eq.'+a.id,current.token);
   requireUnexpired(current);
  }
  await rejectedRefresh(refreshed,a);
  own(await rows('runner_stats_preferences',tokenA2,'user_id=eq.'+a.id),a.id,'user_id');
  own(await rows('runner_stats_preferences',tokenB,'user_id=eq.'+b.id),b.id,'user_id');
  const secondRefreshed=await rotate(second,a);
  own(await rows('runner_stats_preferences',secondRefreshed.token,'user_id=eq.'+a.id),a.id,'user_id');
  await ghostHistory(secondRefreshed.token,modern);
  await ownCourse(secondRefreshed.token,courseId);
  await logout(secondRefreshed);await logout(peer);
  report={privateCourseIsolation:true,privateCourseRetained:true,sprintFinishesRetained:true,
   sprintCapability:true,streetCapability:true,sprintHistoryCompatibility:true,privateGhostIsolation:true,passwordSignIn:true,privateOwnRows:true,crossAccountDenied:true,guestDenied:true,
   ownLeaderboardConsentReadable:true,publicNicknameReadable:true,privateProfileColumnsDenied:true,guestProfileDenied:true,
   revokedBearerDenied:true,revocationBeforeTokenExpiry:true,independentSessionRetained:true,localLogout:true,
   refreshRotation:true,revokedRefreshDenied:true,independentRefreshRetained:true};
 }finally{
  // Attempt cleanup of only sessions created by this run, including failed runs.
  let failed=false;
  for(const [id,token] of live){try{await logout({id,token});}catch{failed=true;}}
  requireThat(!failed,'Test session cleanup not confirmed');
 }
 return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 // Fixed, non-sensitive error messages; never log response bodies or credentials.
 try{console.log(JSON.stringify(await runAuthSmoke(readConfig(process.env))));}
 catch{console.error('Auth API smoke failed; verify capabilities, synthetic fixtures, RLS, logout and connectivity.');process.exitCode=1;}
}
