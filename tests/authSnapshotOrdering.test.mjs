import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAuthSnapshotGuard} from '../src/lib/authSnapshotGuard.ts';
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
  if(guard.acceptEvent())state={user,loading:false,error:false};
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
 const init=hook.slice(hook.indexOf('const init = async'),hook.indexOf('void init()'));
 assert.equal((init.match(/if \(!guard\.isCurrent\(initialRevision\)\) return;/g)||[]).length,2);
 assert.match(init,/if \(guard\.isCurrent\(initialRevision\)\) setLoading\(false\)/);
 assert.match(hook,/onAuthStateChange\(\(_event, session\) => \{\s*if \(!guard.acceptEvent\(\)\) return;/);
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
 assert.match(effect,/withRequestDeadline\(\(\) => supabase.auth.getSession\(\), 15000, initialController.signal\)/);
 for(const scenario of ['timeout-success','timeout-error','event-first','closed','success','error','empty']){
  const request=deferred();
  let callback,cleanup,signal,unsubscribed=0,dispatches=0,settled;
  const state={user:null,account:null,loading:true,error:false};
  const session=id=>({user:{id}});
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
  new Function('useEffect','createAuthSnapshotGuard','createAuthSessionLifetime','withRequestDeadline','supabase',
   'mutationGuard','setUser','toAuthUser','setLoadError','setLoading',effect)(
    fn=>{cleanup=fn();},createAuthSnapshotGuard,createAuthSessionLifetime,bounded,supabase,
    {current:{setAccount:id=>{state.account=id;}}},
    u=>{state.user=u;},u=>u?.id??null,e=>{state.error=e;},v=>{state.loading=v;});
  assert.equal(dispatches,1);
  if(scenario==='event-first'){
   callback('SIGNED_IN',session('B'));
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
   callback('SIGNED_IN',session('B'));
   if(scenario==='timeout-error')request.reject(Error('late failure'));else request.resolve(response('A'));
  }else{
   if(scenario==='error')request.resolve({data:{session:null},error:Error('storage failure')});
   else request.resolve(response(scenario==='empty'?null:'A'));
   await settled;
  }
  for(let i=0;i<8;i++)await Promise.resolve();
  const id=scenario.startsWith('timeout')||scenario==='event-first'?'B':scenario==='success'?'A':null;
  assert.deepEqual(state,{user:id,account:id,loading:scenario==='closed',error:scenario==='error'});
  if(scenario!=='closed')cleanup();
  assert.equal(unsubscribed,1);
  assert.equal(state.account,null);
 }
});
