import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createClient} from '@supabase/supabase-js';
import {focusAfterSessionCheck, watchAuthPageCache} from '../src/lib/authPageCache.ts';
import {createAuthSnapshotGuard, shareSessionRead} from '../src/lib/authSnapshotGuard.ts';
import {createAuthSessionLifetime, raceSessionKey} from '../src/lib/authSessionLifetime.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';

const hook=readFileSync(new URL('../src/hooks/useSupabaseUser.ts',import.meta.url),'utf8');
const effect=hook.slice(hook.indexOf('  useEffect(() => {'),hook.indexOf('\n  const signIn ='));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function login(id='a',ordinal=1,version=1){
  const claims={sub:id,session_id:'00000000-0000-0000-0000-'+String(ordinal).padStart(12,'0')};
  return {user:{id},access_token:'test.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.'+version,
    expires_at:Math.ceil(Date.now()/1000)+300};
}
function mount(t,timeout=15000,preview=false,sdk){
  const state={user:null,loading:true,error:false,account:null},reads=[],retry={},logoutConflict={},events=[];
  const page=new EventTarget(),nodes={};
  const container={append(node){node.isConnected=true;}};
  const control=Object.assign(new EventTarget(),{isConnected:true,focus(){document.activeElement=control;}});
  const document={head:container,body:container,activeElement:control,querySelector(selector){
    return selector==='dialog.runnit-session-check[open]'&&nodes.dialog?.open?nodes.dialog:null;
  },createElement(tag){
    return nodes[tag]=Object.assign(new EventTarget(),{
      isConnected:false,style:{},setAttribute(){},open:false,
      showModal(){this.open=true;document.activeElement=this;events.push('block');},
      close(){this.open=false;document.activeElement=container;events.push('unblock');},
      remove(){if(this.isConnected)events.push('remove:'+tag);this.isConnected=false;},
    });
  }};
  let event,unmount;
  t.after(()=>unmount?.());
  for(const [key,value] of Object.entries({window:page,document,HTMLElement:EventTarget})){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>prior?Object.defineProperty(globalThis,key,prior):delete globalThis[key]);
  }
  const auth={
    getSession(){
      if(sdk)return sdk.getSession();
      return new Promise((resolve,reject)=>reads.push({
        finish:session=>resolve({data:{session},error:null}),fail:()=>reject(Error('SDK unavailable')),
      }));
    },
    onAuthStateChange(fn){
      event=fn;
      if(sdk)return sdk.onAuthStateChange(fn);
      return {data:{subscription:{unsubscribe(){}}}};
    }
  };
  const run=new Function('window','retry','logoutConflict','shareSessionRead','useEffect','createAuthSnapshotGuard',
    'createAuthSessionLifetime','withRequestDeadline','supabase','mutationGuard','setUser','toAuthUser',
    'setLoadError','setLoading','watchAuthPageCache','streetPreview',effect);
  run(page,retry,logoutConflict,shareSessionRead,fn=>{unmount=fn();},createAuthSnapshotGuard,createAuthSessionLifetime,
    (request,limit,parent)=>withRequestDeadline(request,Math.min(timeout,limit),parent),{auth},
    {current:{setAccount(id){state.account=id;}}},
    user=>{state.user=user;events.push('owner:'+(user?.id??'none'));},
    (user,sessionSignal)=>user?{...user,sessionSignal}:null,
    error=>{state.error=error;},loading=>{state.loading=loading;},watchAuthPageCache,preview);
  function fire(name,persisted=true){
    page.dispatchEvent(Object.assign(new Event(name),{persisted}));
  }
  return {state,reads,retry,logoutConflict,nodes,events,event,unmount,fire,control,document,
    cycle(){fire('pagehide');fire('pageshow');},
    async start(){reads[0].finish(login());await tick();return state.user.sessionSignal;}};
}

test('a conflicting global logout retires only its initiating login and offers a fresh retry', async t=>{
  const f=mount(t),signal=await f.start();
  const delayed=Promise.withResolvers();
  let requests=0;
  const block=hook.slice(hook.indexOf('const signOut = useCallback'),hook.indexOf('return { user, loading'));
  const logout=new Function('useCallback','user','beginAccountMutation','accountAuthTransport','supabase','logoutConflict',
    block+'\nreturn signOut;')(
    fn=>fn,f.state.user,()=>()=>{},
    {run:(id,scope,check,dispatch,action)=>{
      assert.equal(id,'a');assert.equal(scope,signal);assert.equal(action,'logout');
      return dispatch();
    }},
    {auth:{signOut:async options=>{
      assert.equal(options.scope,'global');
      if(++requests===1)await delayed.promise;
      return {error:{status:409}};
    }}},
    f.logoutConflict);
  const late=logout();
  await assert.rejects(logout(),{status:409});
  assert.ok(signal.aborted);
  assert.deepEqual(f.state,{user:null,loading:false,error:'logout',account:null});
  assert.equal(f.reads.length,1);
  f.retry.current();
  assert.equal(f.state.loading,true);
  assert.equal(f.state.error,false);
  f.reads[1].finish(login('b'));
  await tick();
  assert.equal(f.state.user.id,'b');
  assert.equal(f.state.account,'b');
  delayed.resolve();
  await assert.rejects(late,{status:409});
  assert.equal(f.state.user.id,'b');
  assert.equal(f.state.error,false);
  assert.equal(f.retry.current,undefined);
});

test('persisted return sees a missed logout and replaces the old owner before revealing the page',async t=>{
  const f=mount(t),signal=await f.start();
  f.fire('pagehide');
  assert.ok(f.nodes.style.isConnected);
  f.fire('pageshow');
  assert.ok(f.nodes.dialog.open);
  f.reads[1].finish(null);
  await tick();
  assert.deepEqual(f.state,{user:null,loading:false,error:false,account:null});
  assert.ok(signal.aborted);
  assert.deepEqual(f.events.slice(-4),['owner:none','unblock','remove:dialog','remove:style']);
  f.event('INITIAL_SESSION',login());
  assert.equal(f.state.user,null);
});

test('normal page events do not read again, same login preserves the race even with a refreshed token',async t=>{
  const f=mount(t),signal=await f.start(),key=raceSessionKey(f.state.user);
  f.fire('pagehide',false);
  f.fire('pageshow',false);
  assert.equal(f.reads.length,1);
  assert.equal(f.nodes.style.isConnected,false);
  assert.equal(f.document.activeElement,f.control);
  f.cycle();
  assert.equal(f.state.loading,false);
  f.reads[1].finish(login('a',1,2));
  await tick();
  assert.equal(f.state.user.sessionSignal,signal);
  assert.equal(raceSessionKey(f.state.user),key);
  assert.equal(signal.aborted,false);
  assert.equal(f.nodes.style.isConnected,false);
  assert.equal(f.document.activeElement,f.control);
  f.cycle();
  f.reads[2].finish(login('a',2));
  await tick();
  assert.ok(signal.aborted);
  assert.notEqual(raceSessionKey(f.state.user),key);
});

test('only the isolated street build accepts its owner-only session after a cache return',async t=>{
  const f=mount(t,15000,true);
  f.reads[0].finish({user:{id:'preview'}});
  await tick();
  f.cycle();
  f.reads[1].finish({user:{id:'preview'}});
  await tick();
  assert.equal(f.state.user.id,'preview');
  assert.equal(f.state.error,false);
  assert.equal(f.state.user.sessionSignal,undefined);
});

test('a page-cache read supersedes initial work and is itself superseded by a second restore or Auth event',async t=>{
  const f=mount(t);
  f.cycle();
  f.cycle();
  assert.equal(f.reads.length,3);
  f.reads[0].finish(login());
  f.reads[1].fail();
  await tick();
  assert.ok(f.nodes.dialog.open);
  assert.equal(f.state.user,null);
  f.reads[2].finish(login('b'));
  await tick();
  const signal=f.state.user.sessionSignal;
  f.cycle();
  f.event('SIGNED_OUT',null);
  f.reads[3].finish(login('b'));
  await tick();
  assert.equal(f.state.user,null);
  assert.ok(signal.aborted);
  f.cycle();
  f.event('SIGNED_IN',login('c'));
  f.reads[4].finish(login('b'));
  await tick();
  assert.ok(f.nodes.dialog.open);
  assert.equal(f.state.account,null);
  f.reads[5].finish(login('c'));
  await tick();
  assert.equal(f.state.account,'c');
  assert.equal(f.state.error,false);
  assert.equal(f.nodes.style.isConnected,false);
});

test('failed, expired and malformed restores drop the local account and provide a bounded retry',async t=>{
  const f=mount(t,30),signal=await f.start();
  for(const response of ['fail',{...login(),expires_at:1},{...login(),access_token:'broken'},'timeout']){
    f.cycle();
    const read=f.reads.at(-1);
    if(response==='timeout')await new Promise(resolve=>setTimeout(resolve,50));
    else if(response==='fail')read.fail();
    else read.finish(response);
    await tick();
    assert.ok(signal.aborted);
    assert.equal(f.state.user,null);
    assert.equal(f.state.error,true);
    assert.equal(f.state.account,null);
    assert.equal(f.nodes.dialog.open,false);
    assert.equal(typeof f.retry.current,'function');
  }
  f.reads.at(-1).finish(login());
  await tick();
  assert.equal(f.state.user,null);
  f.retry.current();
  f.reads.at(-1).finish(login('b'));
  await tick();
  assert.equal(f.state.user.id,'b');
  assert.equal(f.state.error,false);
});

test('unmount while checking removes both listeners and blocks late user restoration',async t=>{
  const f=mount(t),signal=await f.start();
  f.cycle();
  f.unmount();
  f.cycle();
  f.reads[1].finish(login('b'));
  await tick();
  assert.equal(f.reads.length,2);
  assert.equal(f.nodes.style.isConnected,false);
  assert.equal(f.nodes.dialog.open,false);
  assert.ok(signal.aborted);
  assert.equal(f.state.account,null);
});

test('expired sign-in and malformed refresh cannot reveal a cached account after vault removal',async t=>{
  const f=mount(t), prior=await f.start();
  f.cycle();
  f.event('SIGNED_IN',{...login(),expires_at:1});
  f.event('TOKEN_REFRESHED',{...login(),access_token:'broken'});
  assert.ok(f.nodes.dialog.open);
  assert.equal(f.reads.length,2);
  f.reads[1].finish(login());
  await tick();
  assert.ok(f.nodes.dialog.open);
  assert.equal(f.reads.length,3);
  f.reads[2].finish(null);
  await tick();
  assert.ok(prior.aborted);
  assert.equal(f.state.account,null);
  assert.equal(f.nodes.dialog.open,false);
});

test('a second change during the verification read fails closed without an endless refresh loop',async t=>{
  const f=mount(t), prior=await f.start();
  f.cycle();
  f.event('TOKEN_REFRESHED',login('b'));
  f.reads[1].finish(login());
  await tick();
  f.event('SIGNED_IN',login('c'));
  f.reads[2].finish(login('b'));
  await tick();
  assert.ok(prior.aborted);
  assert.equal(f.state.account,null);
  assert.ok(f.state.error);
  assert.equal(f.reads.length,3);
  assert.equal(typeof f.retry.current,'function');
});

test('late positive notifications after sign-out or a cache return cannot restore the retired account',async t=>{
  const f=mount(t), prior=await f.start();
  f.cycle();
  f.reads[1].finish(null);
  await tick();
  assert.ok(prior.aborted);
  for(const [event,data] of [['TOKEN_REFRESHED',{...login(),expires_at:1}],['SIGNED_IN',login()],['USER_UPDATED',login()]]){
    const count=f.reads.length;
    f.event(event,data);
    assert.equal(f.reads.length,count,'no SDK call inside the callback');
    await tick();
    assert.equal(f.reads.length,count+1);
    assert.equal(f.state.user,null);
    f.reads.at(-1).finish(null);
    await tick();
    assert.equal(f.state.account,null);
    f.event('SIGNED_OUT',null);
  }
  f.event('SIGNED_IN',login('b'));
  await tick();
  f.reads.at(-1).finish(login('b'));
  await tick();
  assert.equal(f.state.account,'b');
  f.event('SIGNED_IN',login());
  await tick();
  f.reads.at(-1).finish(login('b'));
  await tick();
  assert.equal(f.state.account,'b');
});

test('sign-out cancels both queued and pending confirmations even without a cache transition',async t=>{
  const f=mount(t), prior=await f.start();
  f.event('SIGNED_OUT',null);
  f.event('SIGNED_IN',login());
  f.event('SIGNED_OUT',null);
  await tick();
  assert.ok(prior.aborted);
  assert.equal(f.reads.length,1);
  f.event('SIGNED_IN',login('b'));
  await tick();
  assert.equal(f.reads.length,2);
  f.event('SIGNED_OUT',null);
  f.reads[1].finish(login('b'));
  await tick();
  assert.equal(f.state.account,null);
  assert.equal(f.state.user,null);
});

test('a late refresh after the restore deadline still needs a current unexpired vault session',async t=>{
  const f=mount(t,30);
  await f.start();
  f.cycle();
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(f.state.error,true);
  f.event('TOKEN_REFRESHED',login());
  await tick();
  assert.equal(f.state.user,null);
  f.reads[2].finish({...login(),expires_at:1});
  await tick();
  assert.equal(f.state.user,null);
  assert.equal(f.state.error,true);
  assert.equal(typeof f.retry.current,'function');
});

test('SDK password login after a missed logout survives delayed refreshes from the retired login',{timeout:5000},async t=>{
  const session=(id,n)=>({...login(id,n),refresh_token:'synthetic-'+n,token_type:'bearer',expires_in:300});
  const prior=session('a',1), next=session('b',2);
  const key='sb-upgrade-auth-token',vault=new Map([[key,JSON.stringify(prior)]]);
  const calls=[];
  const {auth}=createClient('https://upgrade.invalid','synthetic',{
    auth:{storageKey:key,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,
      storage:{getItem:k=>vault.get(k)??null,setItem:(k,v)=>{vault.set(k,v);},removeItem:k=>{vault.delete(k);}}},
    global:{fetch:async(url,options)=>{
      calls.push([options.method,String(url)]);
      return Response.json(next);
    }},
  });
  await auth.getSession();
  const f=mount(t,15000,false,auth);
  await tick();
  assert.equal(f.state.account,'a');
  const oldSignal=f.state.user.sessionSignal;
  f.fire('pagehide');
  assert.ok(vault.delete(key));
  f.fire('pageshow');
  await tick();
  assert.ok(oldSignal.aborted);
  assert.equal(f.state.account,null);
  f.events.length=0;
  f.event('TOKEN_REFRESHED',{...prior,expires_at:1});
  await tick();
  assert.equal(f.state.account,null);

  // The SDK saves the new session and publishes SIGNED_IN itself.
  const result=await auth.signInWithPassword({email:'b@example.invalid',password:'synthetic'});
  assert.equal(result.error,null);
  await tick();
  assert.equal(f.state.account,'b');
  const current=f.state.user.sessionSignal;
  f.event('TOKEN_REFRESHED',prior);
  await tick();
  assert.equal(f.state.account,'b');
  assert.equal(f.state.user.sessionSignal,current);
  assert.ok(!current.aborted);
  assert.ok(!f.events.includes('owner:a'));
  assert.deepEqual(calls,[['POST','https://upgrade.invalid/auth/v1/token?grant_type=password']]);
});

test('Ghost replacement returns focus after the account shield, only for the same login',async t=>{
  const f=mount(t),signal=await f.start();
  let calls=0;
  const trigger={isConnected:true,focus(options){
    assert.equal(f.nodes.dialog.open,false);
    assert.equal(f.nodes.style.isConnected,false);
    assert.ok(options.preventScroll);
    calls++;
  }};
  focusAfterSessionCheck(trigger,signal);
  assert.equal(calls,1);
  f.cycle();
  focusAfterSessionCheck(trigger,signal);
  assert.equal(calls,1);
  f.reads[1].finish(login());
  await tick();
  assert.equal(calls,2);
  f.cycle();
  focusAfterSessionCheck(trigger,signal);
  trigger.isConnected=false;
  f.reads[2].finish(login());
  await tick();
  assert.equal(calls,2);
  f.cycle();
  trigger.isConnected=true;
  focusAfterSessionCheck(trigger,signal);
  f.reads[3].finish(login('b'));
  await tick();
  assert.ok(signal.aborted);
  assert.equal(calls,2);
});

for(const [reason,session] of [
  ['different owner',{...login(),user:{id:'b'}}],
  ['missing session ID',{...login(),access_token:'test.'+Buffer.from('{"sub":"a"}').toString('base64url')+'.sig'}],
  ['missing user',{...login(),user:undefined}],
  ['empty owner',login('')],
  ['expired',{...login(),expires_at:1}],
  ['missing deadline',{...login(),expires_at:undefined}],
  ['string deadline',{...login(),expires_at:String(login().expires_at)}],
  ['infinite deadline',{...login(),expires_at:Infinity}],
]){
  test('cold start rejects '+reason+' in both SDK paths and allows a clean retry',async t=>{
    const f=mount(t);
    f.event('INITIAL_SESSION',session);
    assert.deepEqual(f.state,{user:null,loading:true,error:false,account:null});
    f.reads[0].finish(session);
    await tick();
    assert.deepEqual(f.state,{user:null,loading:false,error:true,account:null});
    assert.deepEqual(f.events,['owner:none']);
    f.retry.current();
    f.reads[1].finish(login('c'));
    await tick();
    assert.equal(f.state.account,'c');
    assert.ok(f.state.user.sessionSignal);
    assert.equal(f.state.error,false);
  });
}

test('bad initial event leaves the first valid SDK read in control',async t=>{
  const f=mount(t);
  f.event('INITIAL_SESSION',{...login('b'),access_token:'bad'});
  const signal=await f.start();
  assert.ok(signal);
  assert.deepEqual(f.events,['owner:a']);
  assert.equal(f.reads.length,1);
});

for(const event of ['SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED']){
  test('unusable '+event+' waits outside the SDK lock and cannot replace a live login',async t=>{
    const f=mount(t),signal=await f.start();
    f.event(event,{...login('b'),user:{id:'c'}});
    assert.equal(f.reads.length,1);
    assert.ok(!signal.aborted);
    await tick();
    assert.equal(f.reads.length,2);
    f.reads[1].finish(login('a',1,2));
    await tick();
    assert.equal(f.state.user.sessionSignal,signal);
    assert.deepEqual(f.events,['owner:a','owner:a']);
    f.event(event,{...login('b'),expires_at:1});
    await tick();
    f.event('SIGNED_OUT',null);
    f.reads[2].finish(login('b'));
    await tick();
    assert.ok(signal.aborted);
    assert.equal(f.state.account,null);
    assert.equal(f.state.user,null);
  });
}

test('a late valid-looking event cannot revive a missing login after a malformed refresh',async t=>{
  const f=mount(t),signal=await f.start();
  f.event('TOKEN_REFRESHED',{...login(),access_token:'broken'});
  await tick();
  f.reads[1].finish(null);
  await tick();
  assert.ok(signal.aborted);
  f.event('SIGNED_IN',login());
  assert.equal(f.state.user,null);
  await tick();
  assert.equal(f.reads.length,3);
  f.reads[2].finish(null);
  await tick();
  assert.deepEqual(f.events,['owner:a','owner:none','owner:none']);
});
