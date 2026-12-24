import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { acquireRouteTrainingSlot, hasRouteDuel, RouteTrainingUnavailable } from '../src/db/routeTrainingSlot.ts';
import { createAuthSessionLifetime } from '../src/lib/authSessionLifetime.ts';

const user = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const session = (sub=user,session_id=user,suffix='sig') => ({
  user:{id:sub}, refresh_token:'fixture', expires_at:Math.floor(Date.now()/1000)+3600,
  access_token:'header.'+Buffer.from(JSON.stringify({sub,session_id})).toString('base64url')+'.'+suffix,
});
const ok = (ttl_ms,generation=8) => ({data:{ok:true,generation,ttl_ms},error:null,status:200});
const denied = {data:{ok:false,generation:null,ttl_ms:0},error:null,status:200};
const missing = {status:404,data:null,error:{code:'PGRST202',message:
  'Could not find the function public.route_training_slot(p_action, p_attempt_id, p_generation, p_user_id) in the schema cache'}};
const ordinaryFailure = error => error instanceof Error && !(error instanceof RouteTrainingUnavailable);
const flush = () => new Promise(resolve=>setImmediate(resolve));

function setup(t, answer=()=>undefined) {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1700000000000});
  let drift = 0;
  t.mock.method(performance,'now',()=>Date.now()-1700000000000+drift);
  const controller = new AbortController();
  const calls = [];
  const state = {session:session(),lost:0,drift(ms){ drift=ms; }};
  const login = createAuthSessionLifetime();
  const sessionSignal = login.update(state.session);
  const sdk = {
    auth:{getSession:async()=>({data:{session:state.session},error:null})},
    rpc(name,args) {
      const call = {name,...args};
      return {
        setHeader(key,value) {call[key]=value;return this;},
        async abortSignal(signal) {
          calls.push({...call,signal});
          return answer(call.p_action,state) ?? ok(['renew','claim'].includes(call.p_action)?60000:0);
        },
      };
    },
  };
  return {state,controller,login,calls,actions:()=>calls.map(c=>c.p_action),
    acquire:(id=user,scope=sessionSignal)=>acquireRouteTrainingSlot(sdk,id,scope,controller.signal,()=>state.lost++)};
}

test('expired or missing login lifetime cannot open a training reservation or clear a duel check',async t=>{
  const {acquire,state,calls,login,controller}=setup(t);
  const scope=login.update(state.session);
  let queries=0;
  const client={
    auth:{getSession:async()=>({data:{session:state.session},error:null})},
    from(){queries++;throw Error('expired read');},
  };
  for (const expires_at of [undefined,NaN,Infinity,'later',Date.now()/1000+0.5,Date.now()/1000,Date.now()/1000-1]) {
    state.session={...session(),expires_at};
    await assert.rejects(acquire(),ordinaryFailure);
    await assert.rejects(hasRouteDuel(client,user,scope,controller.signal),ordinaryFailure);
  }
  assert.equal(queries,0);
  assert.equal(calls.length,0);
});

for (const stage of ['claim','renew']) {
  test('release uses the refreshed credential of the same login during '+stage,async t=>{
    const fresh=session(user,user,'refreshed');
    const {acquire,state,calls,actions}=setup(t,(action,current)=>{
      if(action===stage)current.session=fresh;
    });
    const slot=await acquire();
    if(stage==='renew'){t.mock.timers.tick(15000);await flush();}
    assert.equal(slot.valid(),true);
    state.session=session(user,other);
    await slot.release();
    assert.deepEqual(actions(),stage==='renew'?['probe','claim','renew','release']:['probe','claim','release']);
    assert.equal(calls.at(-1).Authorization,'Bearer '+fresh.access_token);
    assert.equal(calls.at(-1).p_attempt_id,calls[1].p_attempt_id);
    assert.equal(state.lost,0);
  });

  test('expiry while awaiting '+stage+' retires that attempt once',async t=>{
    const {acquire,state,calls,actions}=setup(t,(action,current)=>{
      if(action===stage)current.session={...session(),expires_at:Date.now()/1000};
    });
    if(stage==='claim')await assert.rejects(acquire(),ordinaryFailure);
    else {
      const slot=await acquire();
      t.mock.timers.tick(15000);
      await flush();
      assert.equal(slot.valid(),false);
      await slot.release();
    }
    await flush();
    assert.equal(state.lost,stage==='claim'?0:1);
    assert.deepEqual(actions(),stage==='renew'?['probe','claim','renew','release']:['probe','claim','release']);
    assert.equal(calls.at(-1).p_attempt_id,calls[1].p_attempt_id);
  });
}

test('the first probe requires the login that opened training, even before Auth reports a change',async t=>{
  const {acquire,state,login,calls}=setup(t);
  state.session=session(user,other);
  await assert.rejects(acquire());
  state.session=session();
  await assert.rejects(acquire(user,new AbortController().signal));
  login.close();
  await assert.rejects(acquire());
  assert.equal(calls.length,0);
});

test('probe and unique claim bind a single attempt through renewal, refresh and one release', async t=>{
  const {acquire,state,calls,actions,controller}=setup(t);
  const slot = await acquire();
  assert.equal(slot.valid(),true);
  assert.deepEqual(actions(),['probe','claim']);
  state.session = session(user,user,'refreshed');
  t.mock.timers.tick(14999);
  assert.equal(calls.length,2);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(slot.valid(),true);
  controller.abort();
  assert.equal(slot.valid(),false);
  await Promise.all([slot.release(),slot.release()]);
  t.mock.timers.tick(60000);
  assert.deepEqual(actions(),['probe','claim','renew','release']);
  assert.deepEqual([calls[0].p_attempt_id,calls[0].p_generation],[null,null]);
  assert.match(calls[1].p_attempt_id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  for (const [i,c] of calls.entries()) {
    assert.equal(c.name,'route_training_slot');
    assert.equal(c.p_user_id,user);
    assert.equal(c.Authorization,'Bearer '+(i<2?session():state.session).access_token);
    if(i) assert.deepEqual([c.p_attempt_id,c.p_generation],[calls[1].p_attempt_id,8]);
  }
  assert.equal(state.lost,0);
});

test('only the exact missing training probe reports unavailable, with no claim, renewal or retry',async t=>{
  let reply = missing;
  const {acquire,actions,state}=setup(t,()=>reply);
  await assert.rejects(acquire(),RouteTrainingUnavailable);
  t.mock.timers.tick(61000);
  assert.deepEqual(actions(),['probe']);
  for (reply of [{...missing,status:500},{...missing,data:[]},{...missing,error:{...missing.error,code:'42501'}},
    {...missing,error:{...missing.error,message:'Function unavailable'}},
    {...missing,error:{...missing.error,message:missing.error.message.replace('p_generation','p_other')}}])
    await assert.rejects(acquire(),ordinaryFailure);
  assert.ok(actions().every(action=>action==='probe'));
  assert.equal(state.lost,0);
});

test('a late missing probe cannot classify a different login or cancelled attempt',async t=>{
  const late=Promise.withResolvers();
  const {acquire,controller,state,actions}=setup(t,()=>{
    if(actions().length===2)return late.promise;
    state.session=session(user,other);
    return missing;
  });
  await assert.rejects(acquire(),ordinaryFailure);
  state.session=session();
  const pending=acquire();
  await flush();
  assert.deepEqual(actions(),['probe','probe']);
  controller.abort();
  late.resolve(missing);
  await assert.rejects(pending,ordinaryFailure);
  await flush();
  assert.deepEqual(actions(),['probe','probe']);
});

test('a missing response after the probe stays an unconfirmed claim and fences the attempt',async t=>{
  const {acquire,actions}=setup(t,action=>action==='claim'?missing:undefined);
  await assert.rejects(acquire(),ordinaryFailure);
  await flush();
  assert.deepEqual(actions(),['probe','claim','release']);
});

test('missing RPC, invalid accounts, malformed generations and failed probes never admit',async t=>{
  let reply;
  const {acquire,state,controller,calls}=setup(t,()=>reply);
  for (const id of ['wrong',other,null]) await assert.rejects(acquire(id));
  assert.equal(calls.length,0);
  for (reply of [denied,{status:404,data:null,error:{code:'PGRST202'}},ok(0,0),ok(0,2**31),
    ok(0,1.5),ok(0,'8'),ok(0,null),ok(1),{...ok(0),data:[ok(0).data]},
    {...ok(0),data:{...ok(0).data,extra:1}},{...ok(0),error:{code:'42501'}}])
    await assert.rejects(acquire());
  controller.abort();
  await assert.rejects(acquire());
  assert.ok(calls.every(c=>c.p_action==='probe'));
  assert.equal(state.lost,0);
});

test('an unconfirmed claim is retired, never retried, even when the response is malformed',async t=>{
  let reply;
  const {acquire,calls,actions}=setup(t,action=>action==='claim'?reply:undefined);
  for(reply of [denied,ok(60000,9),ok(60001),ok(5000),ok(0),ok('60000'),ok(10000.25),
      {...ok(60000),status:201},{...ok(60000),data:{...ok(60000).data,ok:1}}]){
    await assert.rejects(acquire());
    await flush();
    assert.deepEqual(actions().slice(-3),['probe','claim','release']);
    assert.equal(calls.at(-1).p_attempt_id,calls.at(-2).p_attempt_id);
    assert.equal(calls.at(-1).p_generation,8);
  }
  const ids=calls.filter(c=>c.p_action==='claim').map(c=>c.p_attempt_id);
  assert.equal(new Set(ids).size,ids.length);
});

for (const reason of ['abort','logout','timeout']) test('late claim cannot start after '+reason,async t=>{
  const pending = Promise.withResolvers();
  const {acquire,controller,login,calls,actions,state}=setup(t,action=>action==='claim'?pending.promise:undefined);
  const rejected = assert.rejects(acquire());
  await flush();
  if(reason==='abort') controller.abort();
  else if(reason==='logout') login.close();
  else t.mock.timers.tick(10000);
  await rejected;
  pending.resolve(ok(60000));
  await flush();
  assert.deepEqual(actions(),['probe','claim','release']);
  assert.equal(calls[1].signal.aborted,true);
  assert.equal(calls[2].signal.aborted,false);
  assert.equal(calls[2].Authorization,'Bearer '+session().access_token);
  assert.equal(state.lost,0);
});

test('expiry counts request latency and stops the watchdog even during a late renewal',async t=>{
  const claim = Promise.withResolvers();
  const renew = Promise.withResolvers();
  const {acquire,actions,state}=setup(t,action=>({claim,renew})[action]?.promise);
  const acquiring = acquire();
  await flush();
  t.mock.timers.tick(8000);
  claim.resolve(ok(22000));
  const slot = await acquiring;
  t.mock.timers.tick(7000);
  await flush();
  assert.deepEqual(actions(),['probe','claim','renew']);
  t.mock.timers.tick(1999);
  assert.equal(slot.valid(),true);
  t.mock.timers.tick(1);
  assert.equal(slot.valid(),false);
  renew.resolve(ok(60000));
  await flush();
  t.mock.timers.tick(60000);
  assert.equal(state.lost,1);
  assert.deepEqual(actions(),['probe','claim','renew','release']);
});

test('a different session, including another login of the same account, cannot renew or receive cleanup',async t=>{
  const {acquire,calls,state}=setup(t);
  for (const replacement of [session(user,other),session(other),null]) {
    state.session=session();
    const slot = await acquire();
    state.session=replacement;
    t.mock.timers.tick(15000);
    await flush();
    assert.equal(slot.valid(),false);
    assert.equal(calls.at(-1).p_action,'release');
    assert.equal(calls.at(-1).Authorization,'Bearer '+session().access_token);
  }
  assert.equal(state.lost,3);
  assert.equal(calls.some(c=>c.p_action==='renew'),false);
});

test('a session replacement during claim prevents admission and fences the original attempt',async t=>{
  const {acquire,state,calls,actions}=setup(t,(action,current)=>{
    if(action==='claim') current.session=session(user,other);
  });
  await assert.rejects(acquire());
  await flush();
  assert.deepEqual(actions(),['probe','claim','release']);
  assert.equal(calls[2].Authorization,'Bearer '+session().access_token);
  assert.equal(calls[2].p_attempt_id,calls[1].p_attempt_id);
  assert.equal(state.lost,0);
});

test('cleanup is bounded and repeated cancellations cannot dispatch a second release',async t=>{
  const {acquire,state,calls,actions,controller}=setup(t,action=>action==='release'?new Promise(()=>{}):undefined);
  const slot = await acquire();
  const cleanup = slot.release();
  controller.abort();
  assert.equal(cleanup,slot.release());
  assert.equal(slot.valid(),false);
  await flush();
  t.mock.timers.tick(10000);
  await cleanup;
  assert.deepEqual(actions(),['probe','claim','release']);
  assert.equal(calls[2].signal.aborted,true);
  assert.equal(state.lost,0);
});

test('renewal denial and discontinuous clock stop synchronously, with one loss notification',async t=>{
  const {acquire,actions,state}=setup(t,action=>action==='renew'?denied:undefined);
  const first=await acquire();
  t.mock.timers.tick(15000);
  await flush();
  assert.equal(first.valid(),false);
  const second=await acquire();
  state.drift(1000);
  assert.equal(second.valid(),false);
  assert.equal(second.valid(),false);
  await second.release();
  assert.equal(state.lost,2);
  assert.deepEqual(actions(),['probe','claim','renew','release','probe','claim','release']);
});

test('a late GPS callback sees expiration even before suspended timers resume',async t=>{
  const {acquire,actions,state}=setup(t);
  const slot = await acquire();
  t.mock.timers.setTime(Date.now()+54999);
  assert.equal(slot.valid(),true);
  t.mock.timers.setTime(Date.now()+1);
  assert.equal(slot.valid(),false);
  await slot.release();
  t.mock.timers.tick(1000);
  assert.equal(state.lost,1);
  assert.deepEqual(actions(),['probe','claim','release']);
});

test('SDK request bearer stays bound through a storage switch before release',async()=>{
  let current=session();
  const actions=[];
  const client=createClient('https://training.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(current),setItem(){},removeItem(){}}},
    global:{fetch:async(url,init)=>{
      const action=JSON.parse(init.body).p_action;
      actions.push([action,new Headers(init.headers).get('authorization')===('Bearer '+session().access_token)]);
      return Response.json(ok(action==='claim'?60000:0).data);
    }},
  });
  const sessionSignal=createAuthSessionLifetime().update(current);
  const slot=await acquireRouteTrainingSlot(client,user,sessionSignal,new AbortController().signal,()=>assert.fail());
  current=session(other);
  await slot.release();
  assert.deepEqual(actions,[['probe',true],['claim',true],['release',true]]);
});

test('the SDK recognizes the missing training signature without contacting another endpoint',async()=>{
  const current=session(),calls=[];
  const client=createClient('https://training.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(current),setItem(){},removeItem(){}}},
    global:{fetch:async(url,init)=>{
      calls.push([new URL(url).pathname,JSON.parse(init.body).p_action]);
      return Response.json(missing.error,{status:404});
    }},
  });
  const scope=createAuthSessionLifetime().update(current);
  await assert.rejects(acquireRouteTrainingSlot(client,user,scope,new AbortController().signal,()=>assert.fail()),
    RouteTrainingUnavailable);
  assert.deepEqual(calls,[['/rest/v1/rpc/route_training_slot','probe']]);
});

test('only a counted empty participant read clears each route preflight, including SDK-normalized 404s',async()=>{
  let current=session(),reply;
  const calls=[];
  const client=createClient('https://training.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(current),setItem(){},removeItem(){}}},
    global:{fetch:async(url,init)=>{
      const {pathname,searchParams}=new URL(url);
      const headers=new Headers(init.headers);
      calls.push([pathname,Object.fromEntries(searchParams),headers.get('prefer'),
        headers.get('authorization')==='Bearer '+session().access_token]);
      return reply();
    }},
  });
  const scope=createAuthSessionLifetime().update(current);
  const signal=new AbortController().signal;
  const check=hint=>hasRouteDuel(client,user,scope,signal,hint);
  const count=n=>({'Content-Range':'*/'+n});
  for(const hint of [undefined,other]){
    reply=()=>Response.json([],{headers:count(0)});
    assert.equal(await check(hint),false);
    assert.deepEqual(calls.at(-1),['/rest/v1/duels',{
      select:'id',or:'(host_user_id.eq.'+user+',challenger_user_id.eq.'+user+')',limit:'1',
      ...hint?{id:'eq.'+hint}:{status:'in.(open,matched)'},
    },'count=exact',true]);
    reply=()=>Response.json([{id:other}],{headers:{'Content-Range':'0-0/1'}});
    assert.equal(await check(hint),true);
    for(const options of [{status:404,headers:count(0)},{},{headers:count(1)},{status:206,headers:count(0)}]){
      reply=()=>Response.json([],options);
      await assert.rejects(check(hint),ordinaryFailure);
    }
  }
  reply=()=>{current=session(user,other);return Response.json([],{headers:count(0)});};
  await assert.rejects(check(other),ordinaryFailure);
  const total=calls.length;
  await assert.rejects(check(),ordinaryFailure);
  assert.equal(calls.length,total,'A new login cannot perform a read for the retired session');
});
