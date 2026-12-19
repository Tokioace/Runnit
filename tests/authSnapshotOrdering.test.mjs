import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createClient} from '@supabase/supabase-js';
import {createNativeAuthStorage} from '../src/lib/nativeAuthStorage.ts';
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
