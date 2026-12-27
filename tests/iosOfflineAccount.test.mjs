import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {createNativeAuthStorage} from '../src/lib/nativeAuthStorage.ts';
import {createHomeStandingsLoader} from '../src/db/homeStandings.ts';
import {rivalInbox,RivalInboxUnavailable} from '../src/db/rivalInbox.ts';
import {hasValidGhostHistoryMeasurements} from '../src/lib/runnerHistory.ts';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
import {createAccountAuthTransport} from '../src/lib/accountAuthTransport.ts';
import {createAccountMutationGuard} from '../src/lib/accountMutationGuard.ts';
import {outfitTransport,transferOutfit} from '../src/lib/accountOutfit.ts';
import {teamLook} from '../src/street/motion/settings.ts';

const host='https://runnit-preview.invalid';
const key='preview-not-a-real-key';
const owner='00000000-0000-4000-8000-000000000953';
const vaultKey='sb-runnit-preview-auth-token';
const guest='Bearer '+key;
let next=0;
const isolated=()=>import('../scripts/ios-offline-account.ts?process='+ ++next);
const claims=token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
const headers=authorization=>({apikey:key,authorization});
const localError=e=>e.message==='Offline simulator account check failed';

function sdk(mock,vault){
  const storage=createNativeAuthStorage({async nativePromise(plugin,method,{key,value}){
    assert.equal(plugin,'RunnitSessionVault');
    assert.ok([vaultKey,vaultKey+'-code-verifier',vaultKey+'-user'].includes(key));
    if(method==='readSession')return {value:vault.get(key)??null};
    if(method==='writeSession')return void vault.set(key,value);
    if(method==='removeSession')return void vault.delete(key);
    assert.fail('Unexpected method');
  }});
  return createClient(host,key,{
    global:{fetch:mock.offlineFetch,headers:{'X-Client-Info':'runnit/sprint-60-v1'}},
    auth:{storage,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},
  });
}

test('the SDK loads guest ranking, logs in, reads its own 75 m archive and restarts from the native vault only',async()=>{
  const first=await isolated(),vault=new Map(),client=sdk(first,vault);
  const signal=new AbortController().signal;
  const standing=createHomeStandingsLoader(client);
  assert.deepEqual(await standing(undefined,60,signal),{scores:[],mine:undefined});
  assert.equal(vault.size,0);
  const session=first.getOfflineSession();
  const payload=claims(session.access_token);
  assert.ok(payload.exp-Math.floor(Date.now()/1000)>=900);
  assert.equal(payload.sub,owner);
  const {data,error}=await client.auth.setSession(session);
  assert.equal(error,null);
  assert.equal(data.user.id,owner);
  assert.equal(data.user.user_metadata.display_name,'AeroPilot');
  assert.deepEqual([...vault.keys()],[vaultKey]);
  const lifetime=createAuthSessionLifetime();
  const scope=lifetime.update(data.session);
  assert.ok(scope&&!scope.aborted);
  const previous=vault.get(vaultKey);
  first.assertOfflineAccount();

  // A fresh JS module and SDK have no in-memory login or browser storage.
  const next=await isolated(),transport=createAccountAuthTransport(next.offlineFetch,host);
  const restored=sdk({offlineFetch:transport.fetch},vault);
  const boot=await restored.auth.getSession();
  assert.equal(boot.error,null);
  assert.equal(lifetime.update(boot.data.session),scope);
  assert.equal((await restored.auth.getUser()).data.user.id,owner);
  const guard=createAccountMutationGuard();
  guard.setAccount(owner);
  const backup=outfitTransport(restored.auth,host,key,next.offlineFetch);
  assert.equal(await transferOutfit(backup,{
    userId:owner,session:scope,signal,beginAccountMutation:()=>guard.begin(owner,scope),
  },'load',teamLook(0,false)),null);
  assert.equal(vault.get(vaultKey),previous);
  for(const distance of [50,60,100])
    assert.deepEqual(await createHomeStandingsLoader(restored)(owner,distance,signal),{scores:[],mine:undefined});
  await assert.rejects(rivalInbox(restored,{userId:owner,session:scope,signal},'summary'),RivalInboxUnavailable);
  const duels=await restored.from('duel_results')
    .select('duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json')
    .eq('user_id',owner).order('created_at',{ascending:false}).order('duel_id',{ascending:false}).limit(150);
  assert.deepEqual(duels.data,[]);
  for(const [limit,select] of [
    [150,'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,max_accel_mps2'],
    [6,'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m'],
  ]){
    const result=await restored.from('ghost_run_sessions').select(select).eq('user_id',owner)
      .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(limit);
    assert.equal(result.error,null);
    assert.equal(result.data.length,1);
    assert.ok(hasValidGhostHistoryMeasurements(result.data));
    const [row]=result.data;
    assert.deepEqual(Object.keys(row),select.split(','));
    assert.deepEqual([row.user_id,row.target_distance_m,row.elapsed_ms],[owner,75,12340]);
  }
  const courses=await restored.from('private_courses').select('id,user_id,name,points,meters,parent_id,created_at')
    .eq('user_id',owner).order('created_at',{ascending:false}).order('id',{ascending:true}).limit(100);
  assert.equal(courses.error,null);
  assert.deepEqual(courses.data.map(r=>[r.user_id,r.id,r.name,Math.round(r.meters)]),
    [[owner,'20000000-0000-4000-8000-000000000953','Aero Park',491]]);
  const open=await restored.from('duels').select('id').or('host_user_id.eq.'+owner+',challenger_user_id.eq.'+owner)
    .in('status',['open','matched']).limit(1);
  assert.deepEqual(open.data,[]);
  const consent=await restored.from('users').select('id,leaderboard_opt_in').eq('id',owner).maybeSingle();
  assert.deepEqual(consent.data,{id:owner,leaderboard_opt_in:false});
  assert.ok(vault.get(vaultKey)===previous);
  assert.equal((await restored.auth.signOut({scope:'local'})).error?.status,409);
  assert.equal(vault.get(vaultKey),previous);
  const logout=await transport.run(owner,scope,next.assertOfflineAccount,
    ()=>restored.auth.signOut({scope:'local'}),'logout-local');
  assert.equal(logout.error,null);
  assert.equal(vault.size,0);
  assert.equal((await restored.auth.getSession()).data.session,null);
  next.assertOfflineAccount();
  await assert.rejects(next.offlineFetch(host+'/auth/v1/user',{headers:headers('Bearer '+session.access_token)}),localError);
  assert.throws(next.assertOfflineAccount,localError);
});

test('the simulator rejects expired, malformed, modified or mixed credentials even across a reload',async()=>{
  const a=await isolated(), b=await isolated();
  const first=a.getOfflineSession().access_token;
  const second=b.getOfflineSession().access_token;
  assert.notEqual(claims(first).session_id,claims(second).session_id);
  const [head,body,tail]=first.split('.');
  const changed=patch=>[head,Buffer.from(JSON.stringify({...claims(first),...patch})).toString('base64url'),tail].join('.');
  for(const token of [head+'.'+body+'.junk','bad','',changed({sub:owner.replace('953','951')}),
     changed({role:'other'}),changed({exp:0}),changed({session_id:claims(second).session_id})]){
    const mock=await isolated();
    await assert.rejects(mock.offlineFetch(host+'/auth/v1/user',{headers:headers('Bearer '+token)}),localError);
    assert.throws(mock.assertOfflineAccount,localError);
  }
  await assert.rejects(a.offlineFetch(host+'/auth/v1/user',{headers:headers('Bearer '+second)}),localError);
  assert.throws(a.assertOfflineAccount,localError);
  const future=await isolated(),clock=Date.now;
  try{
    Date.now=()=>1000*(claims(first).exp+1);
    await assert.rejects(future.offlineFetch(host+'/auth/v1/user',{headers:headers('Bearer '+first)}),localError);
  }finally{Date.now=clock;}
});

test('an unknown request poisons the proof without forwarding anything or exposing details',async()=>{
  const fixture=await isolated();
  const bearer='Bearer '+fixture.getOfflineSession().access_token;
  const post=(data,auth=bearer)=>({method:'POST',headers:{...headers(auth),'content-type':'application/json'},body:JSON.stringify(data)});
  const rank=host+'/rest/v1/rpc/list_beta_runnit_records';
  const ranking={p_metric:'times',p_distance_m:60,p_limit:3};
  const user=host+'/auth/v1/user';
  const courses=host+'/rest/v1/private_courses?select=id,user_id,name,points,meters,parent_id,created_at'+
    '&order=created_at.desc,id.asc&limit=100&user_id=eq.'+owner;
  const profile=host+'/rest/v1/users?select=id,leaderboard_opt_in&id=eq.'+owner;
  for(const [url,options] of [
    ['https://other.invalid/auth/v1/user'],['http://runnit-preview.invalid/auth/v1/user'],
    [user+'?token=private'],[user,{headers:headers(guest)}],[user,{headers:{authorization:bearer}}],
    [user,{headers:{...headers(bearer),'accept-profile':'private'}}],
    [host+'/auth/v1/token?grant_type=refresh_token',post({})],
    [host+'/auth/v1/logout?scope=global',{method:'POST',headers:headers(bearer)}],
    [host+'/rest/v1/ghost_run_sessions',post({})],
    [host+'/rest/v1/duel_results?user_id=eq.'+owner],
    [courses.replace('953','951')],[courses.replace('id,user_id,name','*')],[courses,post({})],
    [courses.replace('100','101')],[courses+'&user_id=eq.'+owner],
    [profile.replace('953','951')],[profile+'&id=eq.'+owner],[profile+'&limit=1'],
    [rank,post({...ranking,p_distance_m:75},guest)],[rank,post({...ranking,p_limit:100})],
    [rank,post({...ranking,user_id:owner})],[host+'/rest/v1/rpc/rival_inbox',post({p_action:'seen'})],
  ]){
    const mock=await isolated();
    await assert.rejects(mock.offlineFetch(url,options??{headers:headers(bearer)}),localError);
    assert.throws(mock.assertOfflineAccount,localError);
  }
  const source=readFileSync(new URL('../scripts/ios-offline-account.ts',import.meta.url),'utf8');
  assert.doesNotMatch(source,/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|console\./);
});

test('retiring a valid SDK request during navigation is a cancellation, not unexpected traffic',async()=>{
  const mock=await isolated(),controller=new AbortController();
  controller.abort();
  await assert.rejects(mock.offlineFetch(host+'/auth/v1/user',{
    headers:headers('Bearer '+mock.getOfflineSession().access_token),signal:controller.signal,
  }),{name:'AbortError'});
  mock.assertOfflineAccount();
});
