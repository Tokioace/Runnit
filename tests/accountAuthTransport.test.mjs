import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { accountRow } from '../src/lib/accountRow.ts';
import { createAccountAuthTransport } from '../src/lib/accountAuthTransport.ts';
import { createAuthSessionLifetime } from '../src/lib/authSessionLifetime.ts';
import { createAccountMutationGuard } from '../src/lib/accountMutationGuard.ts';

const id = '10000000-0000-4000-8000-000000000001';
const origin = 'https://account.invalid';
const endpoint = origin + '/auth/v1/user';
const renewal = origin + '/auth/v1/token?grant_type=refresh_token';

test('refresh throttling respects Retry-After without pausing sign-in, logout or other traffic',async t=>{
  const start = Date.UTC(2026,0,1);
  let now = start;
  t.mock.method(Date,'now',()=>now);
  for (const [status,after] of [[429,'3'],[503,new Date(start+3000).toUTCString()]]) {
    now=start;
    const calls=[];
    const transport=createAccountAuthTransport(async (url,init)=>{
      calls.push(url);
      if(url!==renewal)return new Response(null,{status:429});
      assert.equal(init.redirect,'error');
      assert.equal(init.cache,'no-store');
      if(now<start+3000)return new Response(null,{status,headers:{'Retry-After':after}});
      return Response.json({...login(),expires_in:3600});
    },origin);
    const post=url=>transport.fetch(url,{method:'POST'});
    assert.equal((await post(renewal)).status,503);
    now+=2999;
    assert.equal((await post(renewal)).status,503);
    assert.deepEqual(calls,[renewal]);
    for(const url of [renewal.replace('refresh_token','password'),renewal.replace(origin,'https://other.invalid'),origin+'/rest/v1/rpc/example']){
      assert.equal((await post(url)).status,429);
    }
    assert.equal((await post(origin+'/auth/v1/logout?scope=global')).status,409);
    now++;
    assert.deepEqual(await (await post(renewal)).json(),{...login(),expires_in:3600});
  }
});

function login(n = 1, iat = 1, owner = id) {
  const session_id = '20000000-0000-4000-8000-00000000000' + n;
  const claims = Buffer.from(JSON.stringify({sub:owner,session_id,iat})).toString('base64url');
  return {
    access_token:'synthetic.' + claims + '.fixture', refresh_token:'fixture',
    expires_at:Math.floor(Date.now()/1000)+3600, user:{id:owner,user_metadata:{favorite:60}},
  };
}

async function setup(t) {
  const auth = createAuthSessionLifetime();
  const account = createAccountMutationGuard();
  account.setAccount(id);
  const session = auth.update(login());
  const check = account.begin(id, session);
  const f = {auth, account, session, stored:login(), writes:0, events:0, logouts:0, signedOut:0};
  const transport = createAccountAuthTransport(async (url, init) => {
    if (url === origin + '/auth/v1/token?grant_type=password' && init.method === 'POST') {
      return Response.json({...login(2),expires_in:3600,token_type:'bearer'});
    }
    if (url === origin + '/auth/v1/logout?scope=global') {
      f.logouts++;
      assert.equal(init.method,'POST');
      assert.equal(init.redirect,'error');
      assert.ok(new Headers(init.headers).get('authorization') === 'Bearer ' + f.stored.access_token);
      return f.response ?? new Response(null,{status:204});
    }
    assert.equal(url, endpoint);
    const user = f.stored.user;
    if (init.method === 'GET') return f.identity?.(init) ?? Response.json(user);
    f.writes++;
    assert.equal(init.method, 'PUT');
    assert.equal(init.redirect, 'error');
    assert.ok(new Headers(init.headers).get('authorization') === 'Bearer ' + f.stored.access_token);
    if (f.response) return f.response;
    const {data} = JSON.parse(init.body);
    return Response.json({...user,user_metadata:{...user.user_metadata,...data}});
  }, origin, () => f.stored ? JSON.stringify(f.stored) : null);
  const sdk = createClient(origin, 'synthetic', {
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,storage:{
      getItem:async () => { if (f.read) await f.read(); return JSON.stringify(f.stored); },
      setItem:(_,s) => { f.stored = JSON.parse(s); }, removeItem:() => { f.stored = null; },
    }},
    global:{fetch:transport.fetch},
  });
  const {data} = sdk.auth.onAuthStateChange((event, current) => {
    auth.update(current);
    if (event === 'USER_UPDATED') f.events++;
    if (event === 'SIGNED_OUT') f.signedOut++;
  });
  t.after(() => { data.subscription.unsubscribe(); auth.close(); });
  assert.equal((await sdk.auth.getUser()).data.user.id, id);
  f.getUser = token => sdk.auth.getUser(token);
  f.getSession = () => sdk.auth.getSession();
  f.update = () => sdk.auth.updateUser({data:{display_name:'Runner'}});
  f.signIn = () => sdk.auth.signInWithPassword({email:'runner@example.invalid',password:'fixture'});
  f.run = () => transport.run(id, session, check, f.update);
  f.logout = () => transport.run(id, session, check, () => sdk.auth.signOut({scope:'global'}), 'logout');
  f.unbound = () => sdk.auth.signOut();
  return f;
}

const missingLogin = () => Response.json({error_code:'session_not_found',message:'Session missing'},{status:403});

for (const stage of ['headers','body']) test('stalled identity '+stage+' releases the SDK lock before another attempt',async t=>{
  const f=await setup(t);
  t.mock.timers.enable({apis:['setTimeout']});
  const pending=Promise.withResolvers(),entered=Promise.withResolvers();
  f.identity=async init=>{
    if(stage==='headers'){
      entered.resolve(init);
      return pending.promise;
    }
    return new Response(new ReadableStream({
      async pull(controller){
        entered.resolve(init);
        const late=await pending.promise;
        controller.enqueue(new Uint8Array(await late.arrayBuffer()));
        controller.close();
      }
    }),{status:403});
  };
  const initial=f.getUser();
  const init=await entered.promise;
  f.identity=undefined;
  let resumed=false;
  const next=f.getSession().then(result=>{resumed=true;return result;});
  try{
    t.mock.timers.tick(9999);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(resumed,false);
    t.mock.timers.tick(1);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(resumed,true);
    assert.equal(init.signal.aborted,true);
    assert.equal(init.cache,'no-store');
    assert.equal(init.redirect,'error');
    assert.equal((await initial).error.status,503);
    assert.equal((await next).data.session.user.id,id);
    assert.equal((await f.getUser()).data.user.id,id);
  }finally{pending.resolve(missingLogin());}
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.signedOut,0);
  assert.equal(f.stored.user.id,id);
});

test('a late identity rejection for an old bearer cannot clear a replacement login',async t=>{
  const f=await setup(t);
  for(const newer of [login(1,2),login(2)]){
    const obsolete=f.stored.access_token;
    f.stored=newer;
    f.identity=missingLogin;
    const result=await f.getUser(obsolete);
    assert.ok(result.error);
    assert.equal(f.signedOut,0);
    assert.equal(f.stored,newer);
  }
  const result=await f.getUser();
  assert.ok(result.error);
  assert.equal(f.signedOut,1);
  assert.equal(f.stored,null);
});

test('only a current identity rejection reaches Auth after a delayed native session read',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const headers={authorization:'Bearer '+login().access_token};
  for(const mode of ['current','replaced','locked','absent','timeout','cancel']){
    const entered=Promise.withResolvers(),pending=Promise.withResolvers();
    const transport=createAccountAuthTransport(async()=>Response.json({code:'session_not_found'},{
      status:403,headers:{'X-Supabase-Api-Version':'2024-01-01'},
    }),origin,undefined,async()=>{
      entered.resolve();
      return pending.promise;
    });
    const controller=new AbortController();
    const result=transport.fetch(new Request(endpoint,{headers,signal:controller.signal}));
    await entered.promise;
    if(mode==='timeout')t.mock.timers.tick(10000);
    if(mode==='cancel')controller.abort();
    if(mode==='locked')pending.reject(Error('Unavailable'));
    else if(mode==='absent')pending.resolve(null);
    else if(mode==='replaced')pending.resolve(JSON.stringify(login(2)));
    else if(mode==='current')pending.resolve(JSON.stringify(login()));
    const response=await result;
    pending.resolve(JSON.stringify(login()));
    assert.equal(response.status,mode==='current'?403:503,mode);
    if(mode==='current'){
      assert.equal(response.headers.get('X-Supabase-Api-Version'),'2024-01-01');
      assert.deepEqual(await response.json(),{code:'session_not_found'});
    }else assert.equal(await response.text(),'');
  }
});

test('global logout uses the refreshed bearer of the same login and expects SIGNED_OUT', async t => {
  const f = await setup(t);
  f.stored = login(1,2);
  assert.equal((await f.logout()).error,null);
  assert.equal(f.stored,null);
  assert.equal(f.session.aborted,true);
  assert.equal(f.logouts,1);
  assert.equal(f.signedOut,1);
});

for (const status of [204,205]) {
  test('successful browser logout with empty stream on '+status+' does not construct a forbidden body',async t=>{
    const f=await setup(t);
    // Chromium can expose an empty ReadableStream for an HTTP response
    // whose status forbids supplying a body to the Response constructor.
    const reply=new Response('');
    Object.defineProperty(reply,'status',{value:status});
    f.response=reply;
    assert.equal((await f.logout()).error,null);
    assert.equal(f.stored,null);
    assert.equal(f.signedOut,1);
  });
}

test('global logout cannot select a replacement login while waiting for SDK storage', async t => {
  const f = await setup(t);
  assert.equal((await f.unbound()).error?.status,409);
  for (const other of [login(2),login(1,1,'other')]) {
    const waiting = Promise.withResolvers(), resume = Promise.withResolvers();
    f.read = () => { waiting.resolve(); return resume.promise; };
    const pending = f.logout();
    await waiting.promise;
    await assert.rejects(f.run());
    f.stored = other;
    resume.resolve();
    assert.equal((await pending).error?.status,409);
    assert.equal(f.stored,other);
    assert.equal(f.session.aborted,false);
  }
  assert.equal(f.logouts,0);
  assert.equal(f.signedOut,0);
});

for (const status of [204,401,403,404]) {
  test('a late '+status+' logout cannot clear a newer SDK login',async t=>{
    const f = await setup(t);
    const waiting = Promise.withResolvers(), resume = Promise.withResolvers();
    f.response = status===204 ? resume.promise : new Response(new ReadableStream({
      pull(controller) { waiting.resolve(controller); },
    },{highWaterMark:0}),{status});
    const pending = f.logout();
    const stream = status===204 ? await new Promise(resolve=>setImmediate(resolve)) : await waiting.promise;
    assert.equal(f.logouts,1);
    assert.equal((await f.signIn()).error,null);
    assert.ok(f.session.aborted);
    if(status===204) resume.resolve(new Response(null,{status}));
    else {
      stream.enqueue(new TextEncoder().encode('{"message":"expired"}'));
      stream.close();
    }
    assert.equal((await pending).error?.status,409);
    assert.equal(f.signedOut,0);
    assert.ok(f.stored.access_token===login(2).access_token);
  });
}

for (const action of ['logout','update']) {
  test('a different tab can replace storage before its auth event during '+action,async t=>{
    const f=await setup(t);
    const reply=Promise.withResolvers();
    f.response=reply.promise;
    const pending=action==='logout'?f.logout():f.run();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.logouts+f.writes,1);
    const replacement=login(2,1,'another-runner');
    f.stored=replacement;
    // Do not emit SIGNED_IN. The original signal is still live.
    assert.equal(f.session.aborted,false);
    reply.resolve(action==='logout'?new Response(null,{status:204}):Response.json({user:login().user}));
    assert.equal((await pending).error?.status,409);
    assert.equal(f.stored,replacement);
    assert.equal(f.signedOut+f.events,0);
  });
}

test('logout and update permits cannot be exchanged, reused or redirected',async()=>{
  const session=createAuthSessionLifetime().update(login());
  const target=origin+'/auth/v1/logout?scope=global';
  const headers={authorization:'Bearer '+login().access_token};
  const post={method:'POST',headers};
  const calls=[];
  const transport=createAccountAuthTransport(async url=>{calls.push(url);return new Response(null,{status:204});},origin);
  const send=(url=target)=>transport.fetch(url,post);
  assert.equal((await transport.run(id,session,()=>{},()=>send())).status,409);
  await transport.run(id,session,()=>{},async()=>{
    assert.equal((await transport.fetch(endpoint,{method:'PUT',headers})).status,409);
    assert.equal((await send(target.replace(origin,'https://other.invalid'))).status,409);
    assert.equal((await send(target+'&scope=local')).status,409);
    assert.equal((await send()).status,204);
    assert.equal((await send()).status,409);
  },'logout');
  const local=target.replace('global','local');
  assert.equal((await send(local)).status,409);
  const offline='https://runnit-preview.invalid';
  const simulator=createAccountAuthTransport(async url=>{calls.push(url);return new Response(null,{status:204});},offline);
  assert.equal((await simulator.fetch(local,post)).status,409);
  const rehearsal=local.replace(origin,offline);
  assert.equal((await simulator.fetch(rehearsal,post)).status,409);
  await simulator.run(id,session,()=>{},async()=>{
    assert.equal((await simulator.fetch(rehearsal.replace('local','global'),post)).status,409);
    assert.equal((await simulator.fetch(rehearsal,post)).status,204);
  },'logout-local');
  assert.deepEqual(calls,[target,rehearsal]);
});

test('the SDK keeps its normal metadata, storage and event flow after token refresh', async t => {
  const f = await setup(t);
  f.stored = login(1,2);
  assert.equal(f.auth.update(f.stored), f.session);
  assert.equal((await f.run()).error, null);
  assert.equal(f.writes, 1);
  assert.equal(f.events, 1);
  assert.deepEqual(f.stored.user.user_metadata, {favorite:60,display_name:'Runner'});
});

test('the SDK cannot dispatch an unbound update or use a replacement login before its auth event', async t => {
  const f = await setup(t);
  assert.ok((await f.update()).error);
  for (const other of [login(2), login(1,1,'other')]) {
    f.stored = other;
    assert.ok((await f.run()).error);
    assert.equal(f.session.aborted, false);
    assert.equal(f.stored, other);
  }
  assert.equal(f.writes, 0);
  assert.equal(f.events, 0);
});

test('the dispatch guard reruns after SDK storage waits and refuses overlapping actions', async t => {
  const f = await setup(t);
  const waiting = Promise.withResolvers(), resume = Promise.withResolvers();
  f.read = () => { waiting.resolve(); return resume.promise; };
  const pending = f.run();
  await waiting.promise;
  await assert.rejects(f.run());
  f.account.setAccount(null);
  resume.resolve();
  await assert.rejects(pending);
  assert.equal(f.writes, 0);
  assert.equal(f.events, 0);
});

test('a late response cannot restore a retired login or send another update', async t => {
  const f = await setup(t);
  const delayed = Promise.withResolvers();
  f.response = delayed.promise;
  const pending = f.run();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.writes, 1);
  f.stored = login(2);
  f.auth.update(f.stored);
  delayed.resolve(Response.json(login().user));
  await assert.rejects(pending);
  assert.equal(f.writes, 1);
  assert.equal(f.events, 0);
  assert.ok(f.stored.access_token === login(2).access_token);
});

test('a second sign-in while the SDK waits for the PUT body survives the old response', async t => {
  const f = await setup(t);
  const reading = Promise.withResolvers();
  f.response = new Response(new ReadableStream({
    pull(controller) { reading.resolve(controller); },
  }, {highWaterMark:0}));
  const pending = f.run();
  const stream = await reading.promise;
  assert.equal((await f.signIn()).error, null);
  assert.equal(f.session.aborted, true);
  assert.ok(f.stored.access_token === login(2).access_token);
  stream.enqueue(new TextEncoder().encode(JSON.stringify(login().user)));
  stream.close();
  await assert.rejects(pending);
  assert.equal(f.writes, 1);
  assert.equal(f.events, 0);
  assert.ok(f.stored.access_token === login(2).access_token);
});

test('only the exact Auth update is gated, and its permit can be used once', async () => {
  const session = createAuthSessionLifetime().update(login());
  let calls = 0;
  const transport = createAccountAuthTransport(async () => { calls++; return Response.json({}); }, origin);
  const put = {method:'PUT',headers:{authorization:'Bearer ' + login().access_token}};
  const run = fn => transport.run(id, session, () => {}, fn);
  await transport.fetch(endpoint);
  await transport.fetch(origin + '/auth/v1/token', {method:'POST'});
  await transport.fetch(origin + '/storage/v1/object/assets/auth/v1/user', put);
  assert.equal(calls, 3);
  const request = new Request(endpoint + '?redirect_to=ignored', put);
  await run(async () => {
    assert.ok((await transport.fetch(request)).ok);
    assert.ok(!(await transport.fetch(request)).ok);
  });
  for (const authorization of ['', 'Bearer malformed', 'Basic fixture']) {
    assert.ok(!(await run(() => transport.fetch(endpoint, {method:'put',headers:{authorization}}))).ok);
  }
  await assert.rejects(transport.run(id, undefined, () => {}, assert.fail), /Account update unavailable/);
  await assert.rejects(transport.run(undefined, session, () => {}, assert.fail), /Account update unavailable/);
  assert.equal(calls, 4);
});

test('nickname and ranking consent cannot migrate to a later login during PostgREST dispatch',async t=>{
  const auth=createAuthSessionLifetime(), session=auth.update(login());
  const controller=new AbortController();
  const writes=[];
  let stored=login(1,2);
  const sdk=createClient(origin,'synthetic',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,storage:{
      getItem:()=>JSON.stringify(stored),setItem:()=>{},removeItem:()=>{},
    }},
    global:{fetch:async(url,init)=>{
      const target=new URL(url);
      assert.equal(target.pathname,'/rest/v1/users');
      assert.equal(target.searchParams.get('id'),'eq.'+id);
      assert.equal(init.method,'PATCH');
      assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+login(1,2).access_token);
      const data=JSON.parse(init.body);
      writes.push(data);
      return Response.json({id,...data});
    }},
  });
  t.after(()=>auth.close());
  for(const payload of [{username:'Sky'},{leaderboard_opt_in:true}]){
    stored=login(1,2);
    const update=await accountRow(sdk,id,session,controller.signal);
    stored=login(2);
    const result=await update(payload).select('id').single();
    assert.equal(result.error,null);
    await assert.rejects(accountRow(sdk,id,session,controller.signal));
  }
  assert.deepEqual(writes,[{username:'Sky'},{leaderboard_opt_in:true}]);
  stored=login();
  const update=await accountRow(sdk,id,session,controller.signal);
  auth.update(login(2));
  assert.throws(()=>update({username:'Stale'}));
  await assert.rejects(accountRow(sdk,id,undefined,controller.signal));
  assert.equal(writes.length,2);
});

for (const status of [200,400]) test('changing the browser login during a streamed refresh '+status+' retires the old request',async()=>{
  const old=login(), body=JSON.stringify({refresh_token:old.refresh_token});
  const init={method:'POST',body};
  for (const change of [null,login(2),{...login(),refresh_token:'rotated'}]){
    let saved=old, calls=0;
    const streaming=Promise.withResolvers(), release=Promise.withResolvers();
    const transport=createAccountAuthTransport(async()=>{
      calls++;
      return new Response(new ReadableStream({
        async pull(controller) {
          streaming.resolve();
          await release.promise;
          controller.enqueue(new TextEncoder().encode(JSON.stringify(status===200
            ?{...login(1,2),expires_in:3600,refresh_token:'later'}:{code:'refresh_token_not_found'})));
          controller.close();
        }
      }),{status});
    },origin,()=>saved&&JSON.stringify(saved));
    const response=transport.fetch(renewal,init);
    await streaming.promise;
    saved=change;
    release.resolve();
    assert.equal((await response).status,503);
    if(change?.refresh_token!==old.refresh_token){
      assert.equal((await transport.fetch(renewal,init)).status,503);
      assert.equal(calls,1);
    }
  }
});

test('a late vault reply cannot dispatch a timed-out refresh or throttle the next attempt',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const saved=JSON.stringify(login());
  const init={method:'POST',body:JSON.stringify({refresh_token:'fixture'})};
  for(const phase of ['before','after']){
    let calls=0,reads=0;
    const pending=Promise.withResolvers(),waiting=Promise.withResolvers();
    const transport=createAccountAuthTransport(async()=>{
      calls++;
      if(phase==='after'&&calls===1)return new Response(null,{status:429,headers:{'Retry-After':'300'}});
      return Response.json({...login(),expires_in:3600});
    },origin,undefined,async()=>{
      if(++reads===(phase==='before'?1:2)){
        waiting.resolve();
        return pending.promise;
      }
      return saved;
    });
    const first=transport.fetch(renewal,init);
    await waiting.promise;
    t.mock.timers.tick(8000);
    assert.equal((await first).status,503);
    pending.resolve(saved);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls,phase==='before'?0:1);
    assert.equal((await transport.fetch(renewal,init)).status,200);
    assert.equal(calls,phase==='before'?1:2);
  }
});

test('a cancelled refresh cannot apply a late rate limit or block a new login',async()=>{
  for(const source of ['request','init']){
    const controller=new AbortController();
    const started=Promise.withResolvers(),pending=Promise.withResolvers();
    let calls=0;
    const transport=createAccountAuthTransport(async(_input,options)=>{
      if(++calls!==1)return Response.json({...login(2),expires_in:3600});
      started.resolve(options.signal);
      return pending.promise;
    },origin);
    const init={method:'POST',signal:controller.signal};
    const request=source==='request'?new Request(renewal,init):renewal;
    const send=()=>transport.fetch(request,source==='init'?init:undefined);
    const first=send();
    const signal=await started.promise;
    controller.abort();
    assert.equal(signal.aborted,true);
    assert.equal((await first).status,503);
    pending.resolve(new Response(null,{status:429,headers:{'Retry-After':'300'}}));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal((await send()).status,503);
    assert.equal(calls,1);
    assert.equal((await transport.fetch(renewal,{method:'POST'})).status,200);
  }
});

test('a late Retry-After cannot block a replacement login, and a failed vault read does not contact Auth',async()=>{
  let saved=login(),calls=0;
  const request=async()=>{
    if(++calls===1){
      saved={...login(2),refresh_token:'other'};
      return new Response(null,{status:429,headers:{'Retry-After':'300'}});
    }
    return Response.json({...saved,expires_in:3600});
  };
  const transport=createAccountAuthTransport(request,origin,()=>JSON.stringify(saved));
  const send=client=>client.fetch(renewal,{method:'POST',body:JSON.stringify({refresh_token:saved.refresh_token})});
  assert.equal((await send(transport)).status,503);
  assert.equal((await send(transport)).status,200);
  const locked=createAccountAuthTransport(request,origin,undefined,async()=>{throw Error('locked');});
  assert.equal((await send(locked)).status,503);
  assert.equal(calls,2);
});

test('Auth and transport share the same SDK login even when Web Storage reads succeed but writes fail',async t=>{
  const {browserAuthStorage}=await import('../src/lib/browserAuthStorage.ts');
  for(const mode of ['normal','full','denied']){
    const disk=new Map();
    let readOnly=mode==='full';
    const storage=browserAuthStorage(()=>{
      if(mode==='denied')throw Error('No access');
      return {
        getItem:key=>disk.get(key)??null,
        setItem:(key,value)=>{if(readOnly)throw Error('QuotaExceededError');disk.set(key,value);},
        removeItem:key=>disk.delete(key),
      };
    });
    assert.equal(disk.size,0);
    const key='sb-account-auth-token';
    let calls=0;
    const transport=createAccountAuthTransport(async url=>{
      calls++;
      if(url===renewal)return Response.json({...login(1,2),expires_in:3600,refresh_token:'renewed'});
      assert.equal(url,renewal.replace('refresh_token','password'));
      return Response.json({...login(),expires_in:3600});
    },origin,()=>storage.getItem(key));
    const {auth}=createClient(origin,'synthetic',{global:{fetch:transport.fetch},
      auth:{storage,storageKey:key,persistSession:true,detectSessionInUrl:false,autoRefreshToken:false}});
    t.after(()=>auth.stopAutoRefresh());
    const first=await auth.signInWithPassword({email:'runner@example.invalid',password:'fixture'});
    assert.equal(first.error,null);
    readOnly=false; // Storage becoming writable must not move this login.
    const {data,error}=await auth.refreshSession();
    assert.equal(error,null);
    assert.equal(calls,2);
    assert.equal(data.session.refresh_token,'renewed');
    assert.equal(JSON.parse(storage.getItem(key)).refresh_token,'renewed');
    assert.equal(disk.has(key),mode==='normal');
    storage.removeItem(key);
    assert.equal(storage.getItem(key),null);
  }
});

test('ambiguous REST 404s cannot confirm a 60 m submission or an empty result, duel or account list',async()=>{
  let reply;
  const paths=[];
  const transport=createAccountAuthTransport(async input=>{
    paths.push(new URL(input).pathname);
    return reply();
  },origin);
  const sdk=createClient(origin,'synthetic',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:transport.fetch},
  });
  const duel='20000000-0000-4000-8000-000000000060';
  const args={p_duel_id:duel};
  for(const body of ['', '[]', '[{}]', 'null', 'false', '<html>Gateway error</html>']){
    reply=()=>new Response(body,{status:404});
    const results=[
      await sdk.rpc('submit_duel_result',{...args,p_time_ms:8123,p_distance_m:60}),
      await sdk.rpc('get_duel_results',args),
      await sdk.from('duels').select('id').or('host_user_id.eq.'+id+',challenger_user_id.eq.'+id)
        .in('status',['open','matched']).limit(1),
      await sdk.from('account_deletion_requests').select('user_id,requested_at').eq('user_id',id),
    ];
    for(const result of results){
      assert.ok(result.error,'missing error for HTTP 404 '+body);
      assert.equal(result.data,null);
      assert.equal(result.status,0);
    }
    assert.deepEqual(paths.splice(0),['/rest/v1/rpc/submit_duel_result','/rest/v1/rpc/get_duel_results',
      '/rest/v1/duels','/rest/v1/account_deletion_requests']);
  }
  reply=()=>Response.json([]);
  const empty=await sdk.rpc('get_duel_results',args);
  assert.equal(empty.status,200);
  assert.equal(empty.error,null);
  assert.deepEqual(empty.data,[]);
  const missing={code:'PGRST202',message:'Missing function',details:null,hint:null};
  reply=()=>Response.json(missing,{status:404});
  const unavailable=await sdk.rpc('get_duel_results',args);
  assert.equal(unavailable.status,404);
  assert.equal(unavailable.data,null);
  assert.deepEqual(unavailable.error,missing);
  reply=()=>Response.json({...missing,details:'0 rows'},{status:404});
  const ambiguous=await sdk.from('duels').select('id').eq('id',duel).maybeSingle();
  assert.ok(ambiguous.error);
  assert.equal(ambiguous.status,0);
  reply=()=>new Response(null,{status:404});
  for(const url of [origin+'/auth/v1/user',origin+'/storage/v1/object',origin+'/rest/v10/list','https://other.invalid/rest/v1/duels']){
    assert.equal((await transport.fetch(url)).status,404);
  }
});
