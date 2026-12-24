import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {createNativeAuthStorage,nativeAuthStorageForWindow,nativeSessionVault} from '../src/lib/nativeAuthStorage.ts';
import {createAccountAuthTransport} from '../src/lib/accountAuthTransport.ts';
import {launchDestination} from '../src/lib/launchDestination.ts';
import {createAuthSnapshotGuard,shareSessionRead} from '../src/lib/authSnapshotGuard.ts';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';

function deferred(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {promise,resolve,reject};
}
// Exercise the same ordering checks used by the hook with delayed promises.
function fixture(){
 const guard=createAuthSnapshotGuard(), request=deferred(), captured=guard.capture();
 let state={user:null,loading:true,error:false};
 const done=(async()=>{
  try{
   const user=await request.promise;
   if(guard.isCurrent(captured))state={...state,user,error:false};
  }catch{
   if(guard.isCurrent(captured))state={...state,user:null,error:true};
  }finally{
   if(guard.isCurrent(captured))state={...state,loading:false};
  }
 })();
 return {request,done,guard,event(user){
  if(guard.acceptEvent(user?'SIGNED_IN':'SIGNED_OUT', Boolean(user)))state={user,loading:false,error:false};
 },state:()=>state};
}
test('initial snapshot works when no auth notification has superseded it',async()=>{
 const f=fixture();f.request.resolve('A');await f.done;
 assert.deepEqual(f.state(),{user:'A',loading:false,error:false});
 const bad=fixture();bad.request.reject(Error('offline'));await bad.done;
 assert.deepEqual(bad.state(),{user:null,loading:false,error:true});
});
test('late initial login cannot restore an account after logout',async()=>{
 const f=fixture();f.event('A');f.event(null);f.request.resolve('A');await f.done;
 assert.deepEqual(f.state(),{user:null,loading:false,error:false});
});
test('late initial error or empty session cannot replace newer sign-in',async()=>{
 for(const failure of [false,true]){
  const f=fixture();f.event('B');
  if(failure)f.request.reject(Error('offline'));else f.request.resolve(null);
  await f.done;
  assert.deepEqual(f.state(),{user:'B',loading:false,error:false});
 }
});
test('closed subscription ignores both pending result and late notifications',async()=>{
 const f=fixture();f.guard.close();f.event('B');f.request.resolve('A');await f.done;
 assert.deepEqual(f.state(),{user:null,loading:true,error:false});
 const next=fixture();next.event('C');next.request.resolve(null);await next.done;
 assert.equal(next.state().user,'C');
});
test('hook guards all initial result paths and does not restore identities after mutations',()=>{
 const hook=readFileSync(new URL('../src/hooks/useSupabaseUser.ts',import.meta.url),'utf8');
 const init=hook.slice(hook.indexOf('const init = async'),hook.indexOf('const { data: sub }'));
 assert.equal((init.match(/if \(!guard\.isCurrent\(initialRevision\)\) return;/g)||[]).length,2);
 assert.match(init,/if \(guard\.isCurrent\(initialRevision\)\) \{\s*confirming = false;\s*setLoading\(false\)/);
 assert.match(hook,/onAuthStateChange\(\(event, session\) => \{[\s\S]*?if \(!guard\.acceptEvent\(event, Boolean\(session\)\)\) return;/);
 assert.match(hook,/guard.close\(\);\s*sessionLifetime.close\(\);\s*mutationGuard.current.setAccount\(null\);\s*initialController.abort\(\);\s*sub.subscription.unsubscribe\(\)/);
 const mutations=hook.slice(hook.indexOf('const updateDisplayName = useCallback'));
 assert.doesNotMatch(mutations,/setUser\(/);
});


test('initial session deadline releases the app without inventing an account; later Auth events remain authoritative',async()=>{
 const hook=readFileSync(new URL('../src/hooks/useSupabaseUser.ts',import.meta.url),'utf8');
 const start=hook.indexOf('  useEffect(() => {');
 const end=hook.indexOf('\n  const signIn =',start);
 assert.ok(start>=0&&end>start);
 const effect=hook.slice(start,end);
 assert.match(effect,/withRequestDeadline\(async signal => \{[^]*?await readSession\(\)[^]*?\}, 15000, initialController\.signal\)/);
 for(const scenario of ['timeout-success','timeout-error','event-first','refreshed','closed','success','error','empty','logout','initial-first','slow-retry','fresh-retry']){
  const request=deferred();
  let callback,cleanup,signal,unsubscribed=0,dispatches=0,settled;
  const state={user:null,account:null,loading:true,error:false};
  const session=id=>({user:{id},expires_at:Math.floor(Date.now()/1000)+3600,
   access_token:'test.'+Buffer.from(JSON.stringify({sub:id,session_id:'00000000-0000-4000-8000-000000000001'})).toString('base64url')+'.sig'});
  const response=id=>({data:{session:id?session(id):null},error:null});
  const supabase={auth:{
   getSession(){dispatches++;return request.promise;},
   onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){unsubscribed++;}}}};}
  }};
  // Run the actual hook effect with the same deadline helper. Shorten the
  // deadline in the harness only; the production call is asserted above.
  const bounded=(fn,ms,parent)=>{
   signal=parent;
   settled=withRequestDeadline(fn,5,parent);
   return settled;
  };
  const retry={};
  new Function('streetPreview','retry','logoutConflict','shareSessionRead','useEffect','createAuthSnapshotGuard','createAuthSessionLifetime','withRequestDeadline','supabase',
   'mutationGuard','setUser','toAuthUser','setLoadError','setLoading',effect)(
    false,retry,{},shareSessionRead,fn=>{cleanup=fn();},createAuthSnapshotGuard,createAuthSessionLifetime,bounded,supabase,
    {current:{setAccount:id=>{state.account=id;}}},
    u=>{state.user=u;},u=>u?.id??null,e=>{state.error=e;},v=>{state.loading=v;});
  assert.equal(dispatches,1);
  if(scenario==='empty'||scenario==='success'){
   callback('INITIAL_SESSION',null);
   assert.equal(signal.aborted,false);
   assert.equal(state.loading,true);
  }
  if(scenario.endsWith('-retry')){
   if(scenario==='slow-retry')await assert.rejects(settled,/deadline exceeded/);
   else{
    request.reject(Error('offline'));
    await assert.rejects(settled,/offline/);
    supabase.auth.getSession=()=>{dispatches++;return Promise.resolve(response('A'));};
   }
   await Promise.resolve();
   assert.equal(state.error,true);
   retry.current();
   assert.equal(retry.current,undefined);
   assert.equal(state.loading,true);
   assert.equal(state.error,false);
   assert.equal(dispatches,scenario==='slow-retry'?1:2);
   if(scenario==='slow-retry')request.resolve(response('A'));
   await settled;
  }else if(scenario==='logout'||scenario==='initial-first'){
   if(scenario==='logout')callback('SIGNED_OUT',null);
   callback('INITIAL_SESSION',session('A'));
   await assert.rejects(settled,/Request aborted/);
   request.resolve(response('B'));
  }else if(scenario==='event-first'||scenario==='refreshed'){
   callback(scenario==='refreshed'?'TOKEN_REFRESHED':'SIGNED_IN',session('B'));
   callback('INITIAL_SESSION',session('A'));
   assert.equal(signal.aborted,true);
   await assert.rejects(settled,/Request aborted/);
   request.resolve(response('A'));
  }else if(scenario==='closed'){
   cleanup();assert.equal(signal.aborted,true);
   await assert.rejects(settled,/Request aborted/);
   callback('SIGNED_IN',session('B'));request.resolve(response('A'));
  }else if(scenario.startsWith('timeout')){
   await assert.rejects(settled,/deadline exceeded/);
   await Promise.resolve();
   assert.deepEqual(state,{user:null,account:null,loading:false,error:true});
   if(scenario==='timeout-error')callback('INITIAL_SESSION',null);
   assert.equal(state.error,true);
   callback(scenario==='timeout-error'?'SIGNED_IN':'INITIAL_SESSION',session('B'));
   if(scenario==='timeout-error')request.reject(Error('late failure'));else request.resolve(response('A'));
  }else{
   if(scenario==='error')request.resolve({data:{session:null},error:Error('storage failure')});
   else request.resolve(response(scenario==='empty'?null:'A'));
   await settled;
  }
  for(let i=0;i<8;i++)await Promise.resolve();
  if(scenario==='error')callback('INITIAL_SESSION',null);
  const id=scenario.startsWith('timeout')||['event-first','refreshed'].includes(scenario)?'B':
   ['success','initial-first','slow-retry','fresh-retry'].includes(scenario)?'A':null;
  assert.deepEqual(state,{user:id,account:id,loading:scenario==='closed',error:scenario==='error'});
  if(scenario!=='closed')cleanup();
  assert.equal(unsubscribed,1);
  assert.equal(retry.current,undefined);
  assert.equal(state.account,null);
 }
});

test('expired native session + retryable refresh keeps the error and vault, not a guest launch',{timeout:5000},async t=>{
 const expired=JSON.stringify({user:{id:'A'},access_token:'synthetic',refresh_token:'synthetic',expires_at:1});
 const methods=[];
 const storage=createNativeAuthStorage({async nativePromise(plugin,method,{key}){
  methods.push([plugin,method,key]);
  return {value:expired};
 }});
 // Advance only the SDK retry clock. Never issue HTTP requests or wait for backoff.
 let now=Date.now();
 t.mock.method(Date,'now',()=>now);
 t.mock.method(console,'error',()=>{});
 const client=createClient('https://upgrade.invalid','synthetic',{
  // Only getSession and the initial notification should refresh here. A periodic tick would outlive this test.
  auth:{storage,persistSession:true,detectSessionInUrl:false,autoRefreshToken:false},
  global:{fetch:async()=>{now+=31000;return new Response(null,{status:503});}},
 });
 const guard=createAuthSnapshotGuard(), captured=guard.capture();
 const event=deferred();
 const snapshot=client.auth.getSession();
 const {data:{subscription}}=client.auth.onAuthStateChange((name,session)=>{
  event.resolve({name,session,accepted:guard.acceptEvent(name,Boolean(session))});
 });
 t.after(()=>subscription.unsubscribe());
 const {data,error}=await snapshot;
 assert.equal(error?.name,'AuthRetryableFetchError');
 assert.equal(data.session,null);
 assert.deepEqual(await event.promise,{name:'INITIAL_SESSION',session:null,accepted:false});
 assert.ok(methods.length>0);
 for(const call of methods)assert.deepEqual(call,['RunnitSessionVault','readSession','sb-upgrade-auth-token']);
 const loadError=guard.isCurrent(captured)&&Boolean(error);
 assert.equal(launchDestination({pathname:'/',search:'',hash:''},{opening:true,loadError,playIntro:()=>false}),null);
});

// Start a fresh SDK and adapter on every boot. Only the synthetic 951 vault survives.
function refreshFixture(t){
 const base='https://upgrade.invalid',key='sb-upgrade-auth-token';
 const id='00000000-0000-4000-8000-000000000001',session_id='00000000-0000-4000-8000-000000000002';
 const session=(expires_at,refresh_token)=>{
  const claims=Buffer.from(JSON.stringify({sub:id,session_id,exp:expires_at})).toString('base64url');
  return {user:{id},access_token:'synthetic.'+claims+'.fixture',refresh_token,expires_at,expires_in:3600,token_type:'bearer'};
 };
 const expired=JSON.stringify(session(1,'original'));
 const vault=new Map([[key,expired]]),mutations=[];
 const previous=Object.getOwnPropertyDescriptor(globalThis,'window');
 t.after(()=>{
  if(previous)Object.defineProperty(globalThis,'window',previous);
  else delete globalThis.window;
 });
 let now=Date.now();
 t.mock.method(Date,'now',()=>now);
 t.mock.method(console,'error',()=>{});
 // Freeze the SDK's periodic ticker and its initial zero-delay tick.
 t.mock.timers.enable({apis:['setTimeout','setInterval']});
 const renewed=()=>session(Math.floor(now/1000)+3600,'rotated');
 async function boot(reply=()=>Response.json(renewed()),exerciseVisibility){
  globalThis.window={location:{href:'capacitor://localhost/'},Capacitor:{
   async nativePromise(plugin,method,{key,value}){
    assert.equal(plugin,'RunnitSessionVault');
    if(method==='readSession')return {value:vault.get(key)??null};
    mutations.push([method,key]);
    if(method==='writeSession')return void vault.set(key,value);
    if(method==='removeSession')return void vault.delete(key);
    assert.fail('Unexpected vault operation');
   }
  }};
  let visibility;
  if(exerciseVisibility){
   // Only this case starts with a still-valid login, then suspends the WebView.
   vault.set(key,JSON.stringify(session(Math.floor(now/1000)+3600,'original')));
   for(const [name,value] of [['document',{visibilityState:'visible'}],['BroadcastChannel',undefined]]){
    const original=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{
     if(original)Object.defineProperty(globalThis,name,original);
     else delete globalThis[name];
    });
   }
   t.mock.method(console,'warn',()=>{});
   window.addEventListener=(name,fn)=>{if(name==='visibilitychange')visibility=fn;};
   window.removeEventListener=(name,fn)=>{if(name==='visibilitychange'&&fn===visibility)visibility=undefined;};
  }
  const requests=[],events=[],initial=deferred();
  const transport=createAccountAuthTransport(async(url,init)=>{
   // Exhaust this request's backoff window without sleeping.
   now+=31000;
   requests.push([url,init.method,JSON.parse(init.body)]);
   return reply(renewed(),init.signal);
  },base,undefined,()=>nativeSessionVault().getItem(key));
  const {auth}=createClient(base,'synthetic',{
   auth:{storage:nativeAuthStorageForWindow(),persistSession:true,detectSessionInUrl:false,autoRefreshToken:true},
   global:{fetch:transport.fetch},
  });
  const {data:{subscription}}=auth.onAuthStateChange((event,session)=>{
   events.push([event,session?.user?.id??null]);
   if(event==='INITIAL_SESSION')initial.resolve();
  });
  try{
   assert.equal((await auth.initialize()).error,null);
   await initial.promise;
   if(exerciseVisibility)await exerciseVisibility(async(state,elapsed=0)=>{
    now+=elapsed;
    document.visibilityState=state;
    // Await the actual SDK listener before reading the vault. A getSession()
    // here could itself refresh and obscure the result of the visibility event.
    await visibility(new Event('visibilitychange'));
   },events,requests);
   const {data,error}=await auth.getSession();
   for(const request of requests)assert.deepEqual(request,[base+'/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:'original'}]);
   return {session:data.session,error,events,attempts:requests.length};
  }finally{
   subscription.unsubscribe();
   await auth.stopAutoRefresh();
  }
 }
 return {boot,expired,mutations,stored:()=>vault.get(key),replace:value=>vault.set(key,value),id};
}

for(const [kind,reply] of [
 ['429',()=>Response.json({message:'Too many requests'},{status:429,headers:{'Retry-After':'0'}})],
 ['500',()=>Response.json({message:'Temporary failure'},{status:500})],
 ['gateway HTML 403',()=>new Response('<html>Blocked</html>',{status:403})],
 ['truncated 400',()=>new Response('{',{status:400})],
 ['missing endpoint 404',()=>new Response('<html>Not found</html>',{status:404})],
 ['invalid API key 401',()=>Response.json({message:'Invalid API key'},{status:401})],
 ['unrelated error',()=>Response.json({code:'unexpected_failure'},{status:400})],
 ['conflicting codes',()=>Response.json({error_code:'session_expired',code:'unexpected_failure'},{status:400})],
 ['wrong status for rejection',()=>Response.json({code:'session_expired'},{status:409})],
 ['empty 200',()=>new Response(null)],
 ['truncated 200',()=>new Response('{"user":')],
 ['incomplete 200',()=>Response.json({})],
 ['missing refresh token',session=>Response.json({...session,refresh_token:undefined})],
 ['missing user',session=>Response.json({...session,user:undefined})],
 ['empty access token',session=>Response.json({...session,access_token:' '})],
 ['missing lifetime',session=>Response.json({...session,expires_in:undefined})],
 ['invalid expiry',session=>Response.json({...session,expires_at:'not a timestamp'})],
 ['wrong owner',session=>Response.json({...session,user:{id:'other'}})],
 ['changed login',session=>{
    const claims=Buffer.from(JSON.stringify({sub:session.user.id,session_id:'00000000-0000-4000-8000-000000000099'})).toString('base64url');
    return Response.json({...session,access_token:'header.'+claims+'.sig'});
 }],
 ['no content',()=>new Response(null,{status:204})],
 ['request timeout',()=>new Response(null,{status:408})],
 ['too early',()=>new Response(null,{status:425})],
]){
 test('951 vault survives refresh failure and recovers on restart: '+kind,async t=>{
  const f=refreshFixture(t);
  const first=await f.boot(reply);
  assert.ok(first.attempts>0);
  assert.deepEqual(f.mutations,[]);
  assert.equal(f.stored(),f.expired);
  assert.equal(first.session,null);
  assert.equal(first.error?.name,'AuthRetryableFetchError');
  assert.deepEqual(first.events,[['INITIAL_SESSION',null]]);
  const restart=await f.boot();
  assert.equal(restart.attempts,1);
  assert.equal(restart.error,null);
  assert.equal(restart.session.user.id,f.id);
  assert.equal(restart.session.refresh_token,'rotated');
  assert.deepEqual(JSON.parse(f.stored()),restart.session);
 });
}

for(const mode of ['headers','body'])test('a stalled '+mode+' refresh releases the 951 login for a later foreground recovery',async t=>{
 const f=refreshFixture(t);
 const stalled=deferred(),delayed=deferred();
 t.after(()=>delayed.resolve(new Response(null,{status:503})));
 // Advance the transport timer without also firing the SDK's independent
 // zero-delay startup and foreground refresh ticks inside its session lock.
 const schedule=globalThis.setTimeout;
 t.mock.method(globalThis,'setTimeout',(fn,ms,...args)=>schedule(fn,ms===0?60000:ms,...args));
 let slow=true;
 const result=await f.boot((session,signal)=>{
  if(!slow)return Response.json(session);
  if(mode==='headers'){
   stalled.resolve(signal);
   return delayed.promise;
  }
  const response=Response.json({code:'refresh_token_not_found'},{status:400});
  response.arrayBuffer=async()=>{
   stalled.resolve(signal);
   await delayed.promise;
   return new TextEncoder().encode(JSON.stringify({code:'refresh_token_not_found'})).buffer;
  };
  return response;
 },async(change,events,requests)=>{
  const original=f.stored(),before=events.slice();
  await change('hidden');
  const suspended=change('visible',3601000);
  const signal=await stalled.promise;
  t.mock.timers.tick(7999);
  assert.equal(signal?.aborted,false);
  t.mock.timers.tick(1);
  assert.equal(signal.aborted,true);
  await suspended;
  assert.equal(requests.length,1);
  assert.deepEqual(f.mutations,[]);
  assert.equal(f.stored(),original);
  assert.deepEqual(events,before);
  slow=false;
  await change('hidden');
  await change('visible');
  const recovered=f.stored();
  assert.equal(JSON.parse(recovered).refresh_token,'rotated');
  const writes=f.mutations.slice();
  delayed.resolve(Response.json({code:'refresh_token_not_found'},{status:400}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.stored(),recovered);
  assert.deepEqual(f.mutations,writes);
  assert.deepEqual(events,[...before,['TOKEN_REFRESHED',f.id]]);
 });
 assert.equal(result.error,null);
 assert.equal(result.attempts,2);
 assert.deepEqual(result.session,JSON.parse(f.stored()));
});

test('951 vault survives 425 on foreground and refreshes on the next return without restarting',async t=>{
 const f=refreshFixture(t);
 let early=true;
 const result=await f.boot(session=>early?new Response(null,{status:425}):Response.json(session),
  async(change,events,requests)=>{
   const original=f.stored();
   assert.deepEqual(events.at(-1),['INITIAL_SESSION',f.id]);
   assert.equal(requests.length,0);
   const before=events.slice();
   await change('hidden');
   await change('visible',3601000);
   assert.equal(requests.length,1);
   assert.deepEqual(f.mutations,[]);
   assert.equal(f.stored(),original);
   assert.deepEqual(events,before);
   early=false;
   await change('hidden');
   await change('visible');
   assert.equal(requests.length,2);
   assert.deepEqual(events,[...before,['TOKEN_REFRESHED',f.id]]);
   assert.equal(JSON.parse(f.stored()).refresh_token,'rotated');
  });
 assert.equal(result.error,null);
 assert.equal(result.attempts,2);
 assert.deepEqual(result.session,JSON.parse(f.stored()));
});

for(const [status,reason] of [
 [400,{error:'invalid_grant',error_code:'refresh_token_not_found'}],
 [400,{code:'refresh_token_already_used'}],
 [401,{code:'session_not_found'}],
 [403,{error_code:'session_expired',code:403}],
 [403,{code:'user_banned'}],
 [400,{code:'user_not_found'}],
])test('951 vault drops an explicitly rejected refresh token across restart: '+(reason.error_code??reason.code),async t=>{
 const f=refreshFixture(t);
 const first=await f.boot(()=>Response.json(reason,{status}));
 assert.equal(first.attempts,1);
 assert.equal(first.session,null);
 assert.ok(first.events.some(([event])=>event==='SIGNED_OUT'));
 assert.equal(f.stored(),undefined);
 assert.deepEqual(await f.boot(),{session:null,error:null,events:[['INITIAL_SESSION',null]],attempts:0});
});

for(const status of [200,400])test('late '+status+' during 951 refresh cannot overwrite or delete a new vault session',async t=>{
 const f=refreshFixture(t);
 let replacement;
 const result=await f.boot(renewed=>{
   const claims=Buffer.from(JSON.stringify({sub:f.id,session_id:'00000000-0000-4000-8000-000000000098'})).toString('base64url');
   replacement=JSON.stringify({...renewed,access_token:'header.'+claims+'.sig',refresh_token:'new-login'});
   f.replace(replacement);
   return Response.json(status===200?renewed:{code:'refresh_token_not_found'},{status});
 });
 assert.equal(result.attempts,1);
 assert.deepEqual(f.mutations,[]);
 assert.equal(f.stored(),replacement);
 assert.equal(result.session?.refresh_token,'new-login');
 assert.ok(!result.events.some(([event])=>event==='SIGNED_OUT'||event==='TOKEN_REFRESHED'));
});
