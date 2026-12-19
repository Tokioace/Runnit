import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { rivalDuelPlans, isCurrentRivalPlan } from '../src/db/rivalDuelPlans.ts';
import { rivalAttemptId, rivalDuelStart, rivalWithdrawal, RivalStartDenied, RivalStartUnavailable } from '../src/db/rivalDuelStart.ts';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1),peer={id:id(2),name:'Runner',state:'accepted',version:id(3)};
const now=Date.now(), hour=3600000;
const plan={id:id(4),revision:id(5),host_id:peer.id,distance:60,slots:[now],slot:now};
const arrive={action:'arrive',generation:5,attemptId:id(6)};
const leave={...arrive,action:'leave'};
const idle={ok:true,state:'idle',generation:5,ttl_ms:0,duel_id:null};
const waiting={...idle,state:'waiting',ttl_ms:90000};
const matched={...idle,state:'matched',generation:null,duel_id:id(8)};
const denied={...idle,state:'denied',generation:null,ok:false};
const reply=data=>({data,error:null,status:200});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function login(session=id(7),user=owner,rotation=0){
  return {user:{id:user},access_token:'fixture.'+Buffer.from(JSON.stringify({
    sub:user,session_id:session
  })).toString('base64url')+'.'+rotation,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+86400};
}
function scope(){
  const auth=rivalLogin(login()),screen=new AbortController();
  return {auth,screen,scope:{userId:owner,session:auth.signal,signal:screen.signal}};
}
function storage(t){
  const values=new Map();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'window');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{
    getItem:key=>values.get(key)??null,removeItem:key=>values.delete(key)
  }}});
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'window',previous);
    else delete globalThis.window;
  });
  return values;
}
async function setup(t){
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const f={...scope(),active:login(),raw:plan,answer:reply(idle),calls:[],storage:storage(t),drift:0};
  t.mock.method(performance,'now',()=>Date.now()-now+f.drift);
  f.client={
    auth:{
      getSession:async()=>({data:{session:f.active},error:null}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {data:{user:{id:owner}},error:null};
      }
    },
    rpc(name,args){
      const headers={};
      return {
        setHeader(key,value){headers[key]=value;return this},
        abortSignal(signal){
          assert.equal(signal.aborted,false);
          assert.equal(headers.Authorization,'Bearer '+f.active.access_token);
          if(name==='rival_duel_plans'){
            assert.equal(args.p_action,'list');
            return reply({ok:true,plan:f.raw});
          }
          assert.equal(name,'rival_duel_start');
          f.calls.push({args,headers,signal});
          return f.answer;
        }
      };
    }
  };
  f.refresh=async()=>{f.plan=await rivalDuelPlans(f.client,f.scope,peer)};
  f.run=command=>rivalDuelStart(f.client,f.scope,peer,f.plan,command);
  f.actions=()=>f.calls.map(c=>c.args.p_action);
  await f.refresh();
  return f;
}

test('951 allows a 60 m status probe but prevents arrival and preserves other distances',async t=>{
  globalThis.__RUNNIT_LEGACY_951__=true;
  t.after(()=>delete globalThis.__RUNNIT_LEGACY_951__);
  const f=await setup(t);
  assert.equal((await f.run()).state,'idle');
  await assert.rejects(f.run(arrive));
  assert.equal(rivalAttemptId(f.scope.session,peer,f.plan,5),undefined);
  assert.deepEqual(f.actions(),['probe']);
  for(const distance of [50,100]){
    f.raw={...plan,id:id(distance),distance};
    await f.refresh();
    f.answer=reply(idle);
    await f.run();
    f.answer=reply(waiting);
    assert.equal((await f.run(arrive)).state,'waiting');
    f.answer=reply({...idle,generation:6});
    assert.equal((await f.run(leave)).state,'idle');
  }
  assert.deepEqual(f.actions(),['probe','probe','arrive','leave','probe','arrive','leave']);
});

test('real SDK verifies and pins the bearer for one explicit start RPC at a time',async t=>{
  const {scope:scopeValue}=scope(), active=login(),calls=[];
  const fetch=async(url,init)=>{
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+active.access_token);
    const target=new URL(url);
    if(init.method==='GET'){
      assert.equal(target.pathname,'/auth/v1/user');
      calls.push('proof');
      return Response.json(active.user);
    }
    assert.equal(init.method,'POST');
    const args=JSON.parse(init.body);
    if(target.pathname==='/rest/v1/rpc/rival_duel_plans'){
      assert.equal(args.p_action,'list');
      return Response.json({ok:true,plan});
    }
    assert.equal(target.pathname,'/rest/v1/rpc/rival_duel_start');
    assert.equal(target.search,'');
    assert.equal(new Headers(init.headers).get('x-client-info'),'runnit/sprint-60-v1');
    calls.push(args);
    return Response.json(args.p_action==='probe'?idle:args.p_action==='arrive'?waiting:matched);
  };
  const client=createClient('https://plans.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch}
  });
  const accepted=await rivalDuelPlans(client,scopeValue,peer);
  storage(t);
  const act=cmd=>rivalDuelStart(client,scopeValue,peer,accepted,cmd);
  assert.equal((await act()).state,'idle');
  const response=await act(arrive);
  assert.ok(Object.isFrozen(response));
  assert.equal(response.state,'waiting');
  assert.ok(response.ttl_ms>0 && response.ttl_ms<=90000);
  // A concurrent match wins over a leave. No abort, ready or race RPC follows.
  assert.deepEqual(await act(leave),{state:'matched',generation:null,duel_id:id(8),ttl_ms:0});
  const base={p_user_id:owner,p_peer_id:peer.id,p_version:peer.version,p_plan_id:plan.id,p_revision:plan.revision};
  const write={...base,p_attempt_id:arrive.attemptId,p_generation:arrive.generation};
  assert.deepEqual(calls,['proof','proof',{...base,p_action:'probe',p_attempt_id:null,p_generation:null},
    'proof',{...write,p_action:'arrive'},'proof',{...write,p_action:'leave'}]);
});

test('only the latest accepted object can start and revoked plans cannot complete an outstanding RPC',async t=>{
  const f=await setup(t);
  const old=f.plan;
  assert.ok(isCurrentRivalPlan(f.client,f.scope,peer,old));
  await f.refresh();
  for(const candidate of [old,{...f.plan},plan,null])
    await assert.rejects(rivalDuelStart(f.client,f.scope,peer,candidate));
  for(const patch of [{state:'blocked'},{id:id(9)},{version:id(10)}])
    await assert.rejects(rivalDuelStart(f.client,f.scope,{...peer,...patch},f.plan));
  await assert.rejects(rivalDuelStart({...f.client},f.scope,peer,f.plan));
  await assert.rejects(rivalDuelStart(f.client,scope().scope,peer,f.plan));
  f.raw={...plan,slot:null,slots:[now+1000]};
  await f.refresh();
  await assert.rejects(f.run());
  assert.deepEqual(f.calls,[]);
  f.raw=plan;
  await f.refresh();
  await f.run();
  const delayed=Promise.withResolvers();
  f.answer=delayed.promise;
  const request=f.run(arrive);
  await flush();
  f.raw=null;
  await f.refresh();
  delayed.resolve(reply(matched));
  await assert.rejects(request);
  assert.deepEqual(f.actions(),['probe','arrive']);
});

test('fresh idle generation and exact local nonce fence writes, including leave before arrival',async t=>{
  const f=await setup(t);
  await assert.rejects(f.run(arrive));
  await f.run();
  for(const command of [null,{...arrive,generation:4},{...arrive,action:'renew'},
      {...arrive,attemptId:id(1).replace('4000','1000')},{...arrive,latitude:10}])
    await assert.rejects(f.run(command));
  await assert.rejects(f.run(leave)); // No local arrival to revoke.
  f.answer={status:502,data:null,error:{message:'fixture'}};
  await assert.rejects(f.run(arrive));
  f.answer=reply(idle);
  await f.run();
  assert.equal(rivalAttemptId(f.scope.session,peer,f.plan,5),arrive.attemptId);
  await assert.rejects(f.run({...leave,attemptId:id(9)}));
  f.answer=reply({...idle,generation:6});
  assert.equal((await f.run(leave)).generation,6);
  assert.equal(rivalAttemptId(f.scope.session,peer,f.plan,5),undefined);
  assert.equal(rivalAttemptId(f.scope.session,peer,f.plan,6),undefined);
  await assert.rejects(f.run(arrive));
  f.answer=reply({...waiting,generation:6});
  const next={...arrive,attemptId:id(9),generation:6};
  await f.run(next);
  await assert.rejects(f.run(next));
  await assert.rejects(f.run({...leave,generation:6}));
  t.mock.timers.tick(90001);
  await flush();
  assert.deepEqual(f.actions(),['probe','arrive','probe','leave','arrive']);
  f.answer=reply({...idle,generation:7});
  assert.equal((await f.run({...next,action:'leave'})).generation,7);
});

test('own waiting cannot be claimed or withdrawn by a device without the local nonce',async t=>{
  const f=await setup(t);
  f.answer=reply(waiting);
  assert.equal((await f.run()).state,'waiting');
  assert.equal(rivalWithdrawal(f.client,f.scope,peer,f.plan),undefined);
  await assert.rejects(f.run(arrive));
  await assert.rejects(f.run(leave));
  f.answer=reply(matched);
  assert.equal((await f.run()).duel_id,id(8));
  assert.deepEqual(f.actions(),['probe','probe']);
});

test('lost reply requires explicit recovery, never an automatic arrival, renewal or withdrawal',async t=>{
  const f=await setup(t);
  await f.run();
  f.answer={status:502,data:null,error:{message:'private info'}};
  await assert.rejects(f.run(arrive),/nicht bestätigt/);
  await assert.rejects(f.run(arrive));
  f.answer=reply(waiting);
  await f.run();
  f.answer=reply({...idle,generation:6});
  await f.run(leave);
  assert.deepEqual(f.actions(),['probe','arrive','probe','leave']);
  assert.equal(f.calls[3].args.p_attempt_id,arrive.attemptId);
});

test('lost arrival and denied probe still permit only an explicit withdrawal of the original attempt',async t=>{
  const f=await setup(t);
  const withdrawal=()=>rivalWithdrawal(f.client,f.scope,peer,f.plan);
  await f.run();
  assert.equal(withdrawal(),undefined);
  f.answer={status:502,data:null,error:{message:'fixture'}};
  await assert.rejects(f.run(arrive));
  assert.deepEqual(withdrawal(),leave);
  f.answer=reply(denied);
  await assert.rejects(f.run(),RivalStartDenied);
  const command=withdrawal();
  assert.deepEqual(command,leave);
  await assert.rejects(f.run(arrive));
  await assert.rejects(f.run({...command,generation:6}));
  await assert.rejects(f.run({...command,attemptId:id(9)}));
  assert.deepEqual(f.actions(),['probe','arrive','probe']);
  f.answer=reply({...idle,generation:6});
  assert.equal((await f.run(command)).generation,6);
  assert.equal(withdrawal(),undefined);
  await assert.rejects(f.run(command));
  assert.deepEqual(f.actions(),['probe','arrive','probe','leave']);
  assert.deepEqual(f.calls[3].args,{...f.calls[1].args,p_action:'leave'});
});

test('withdrawal is bound to the live login, contact and verified plan revision and ends on match',async t=>{
  const f=await setup(t);
  await f.run();
  f.answer=reply(waiting);
  await f.run(arrive);
  const withdrawal=()=>rivalWithdrawal(f.client,f.scope,peer,f.plan);
  assert.deepEqual(withdrawal(),leave);
  assert.equal(rivalWithdrawal(f.client,scope().scope,peer,f.plan),undefined);
  assert.equal(rivalWithdrawal(f.client,{...f.scope,userId:id(10)},peer,f.plan),undefined);
  assert.equal(rivalWithdrawal(f.client,f.scope,{...peer,version:id(10)},f.plan),undefined);
  assert.equal(rivalWithdrawal(f.client,f.scope,peer,{...f.plan}),undefined);
  f.raw={...plan,revision:id(11)};
  await f.refresh();
  assert.equal(withdrawal(),undefined);
  await assert.rejects(f.run(leave));
  f.raw=plan;
  await f.refresh();
  assert.deepEqual(withdrawal(),leave);
  f.answer=reply(matched);
  assert.equal((await f.run()).state,'matched');
  assert.equal(withdrawal(),undefined);
  assert.deepEqual(f.actions(),['probe','arrive','probe']);
});

test('idle after an ambiguous arrival only permits an explicit retry with the original nonce',async t=>{
  const f=await setup(t);
  await f.run();
  f.answer={status:502,data:null,error:{message:'fixture'}};
  await assert.rejects(f.run(arrive));
  f.answer=reply(idle);
  await f.refresh();
  assert.equal((await f.run()).generation,arrive.generation);
  await assert.rejects(f.run({...arrive,attemptId:id(9)}));
  assert.deepEqual(f.actions(),['probe','arrive','probe']);
  f.answer=reply(waiting);
  assert.equal((await f.run(arrive)).state,'waiting');
  assert.deepEqual(f.calls[3].args,f.calls[1].args);
});

test('a duel discovered during verification stops arrival but still allows recovery and withdrawal',async t=>{
  const f=await setup(t);
  const key='runnit:active-duel:v1:'+owner;
  await f.run();
  f.answer={status:502,data:null,error:{message:'fixture'}};
  await assert.rejects(f.run(arrive));
  f.answer=reply(idle);
  await f.run();
  f.client.auth.getUser=async()=>{
    f.storage.set(key,id(10));
    return {data:{user:{id:owner}},error:null};
  };
  await assert.rejects(f.run(arrive));
  assert.deepEqual(f.actions(),['probe','arrive','probe']);
  f.answer=reply(waiting);
  await f.run();
  f.answer=reply({...idle,generation:6});
  await f.run(leave);
  assert.deepEqual(f.actions(),['probe','arrive','probe','probe','leave']);
  assert.equal(f.storage.get(key),id(10));
});

test('a 60 m finish saved during identity verification still blocks arrival after a fresh probe',async t=>{
  const f=await setup(t);
  const key='runnit:pending-finish:v2:'+owner;
  const pending=JSON.stringify({userId:owner,duelId:id(10),startedAt:now-20000,timeMs:8200,targetDistanceM:60});
  await f.run();
  const verify=f.client.auth.getUser;
  f.client.auth.getUser=async token=>{
    f.storage.set(key,pending);
    return verify(token);
  };
  await assert.rejects(f.run(arrive));
  f.client.auth.getUser=verify;
  await f.run();
  await assert.rejects(f.run(arrive));
  assert.equal(f.storage.get(key),pending);
  assert.deepEqual(f.actions(),['probe','probe']);
  f.storage.delete(key);
  f.answer=reply(waiting);
  await f.run(arrive);
  assert.deepEqual(f.actions(),['probe','probe','arrive']);
});

test('a pending finish, unavailable storage or a time outside the open ±1h window prevents arrival',async t=>{
  const f=await setup(t);
  await f.run();
  const key='runnit:pending-finish:v1:'+owner;
  const pending=JSON.stringify({userId:owner,duelId:id(10),startedAt:now-20000,timeMs:12000,targetDistanceM:100});
  f.storage.set(key,pending);
  await assert.rejects(f.run(arrive));
  assert.equal(f.storage.get(key),pending);
  f.storage.clear();
  const get=window.localStorage.getItem;
  window.localStorage.getItem=()=>{throw Error('private')};
  await assert.rejects(f.run(arrive));
  window.localStorage.getItem=get;
  f.client.auth.getUser=async()=>{
    f.storage.set(key,pending);
    return {data:{user:{id:owner}},error:null};
  };
  await assert.rejects(f.run(arrive));
  assert.deepEqual(f.actions(),['probe']);
  f.client.auth.getUser=async()=>({data:{user:{id:owner}},error:null});
  f.storage.clear();
  f.raw={...plan,slot:now+hour,slots:[now+hour]};
  await f.refresh();
  await f.run();
  await assert.rejects(f.run(arrive));
  t.mock.timers.tick(2*hour);
  await assert.rejects(f.run(arrive));
  assert.deepEqual(f.actions(),['probe','probe']);
});

test('suspended, timed out and overlapping requests cannot deliver late success',async t=>{
  const f=await setup(t);
  for(const reason of ['timeout','screen','session']){
    f.scope.signal=new AbortController().signal;
    f.answer=reply(idle);
    await f.run();
    const delayed=Promise.withResolvers();
    f.answer=delayed.promise;
    const screen=new AbortController();
    f.scope.signal=screen.signal;
    const request=f.run(arrive);
    await flush();
    await assert.rejects(f.run());
    await assert.rejects(f.run(arrive));
    if(reason==='timeout')t.mock.timers.tick(10000);
    else if(reason==='screen')screen.abort();
    else f.auth.abort();
    await assert.rejects(request);
    assert.equal(f.calls.at(-1).signal.aborted,true);
    delayed.resolve(reply(matched));
    await flush();
  }
  assert.deepEqual(f.actions(),['probe','arrive','probe','arrive','probe','arrive']);
});

test('elapsed request time, clock discontinuities and expired server leases are accounted for',async t=>{
  const f=await setup(t);
  const delayed=Promise.withResolvers();
  f.answer=delayed.promise;
  const request=f.run();
  await flush();
  t.mock.timers.tick(1000);
  delayed.resolve(reply(waiting));
  assert.equal((await request).ttl_ms,89000);
  const short=Promise.withResolvers();
  f.answer=short.promise;
  const stale=f.run();
  await flush();
  t.mock.timers.tick(100);
  short.resolve(reply({...waiting,ttl_ms:100}));
  await assert.rejects(stale);
  const jump=Promise.withResolvers();
  f.answer=jump.promise;
  const drifted=f.run();
  await flush();
  f.drift=500;
  jump.resolve(reply(matched));
  await assert.rejects(drifted);
});

test('malformed, contradictory, unavailable and denied start responses are never successful',async t=>{
  const f=await setup(t);
  for(const value of [null,[],{...idle,token:'private'},{...idle,ok:1},{...idle,state:'active'},
      {...idle,generation:0},{...idle,generation:2**31},{...idle,ttl_ms:1},{...idle,duel_id:id(8)},
      {...waiting,generation:5.2},{...waiting,ttl_ms:0},{...waiting,ttl_ms:90001},{...waiting,ttl_ms:'9'},
      {...matched,duel_id:'not-uuid'},{...matched,generation:5},{...matched,ttl_ms:1},{...denied,ok:true}]){
    f.answer=reply(value);
    await assert.rejects(f.run(),/nicht bestätigt/);
  }
  for(const [response,reason] of [[reply(denied),RivalStartDenied],
      [{data:null,error:{code:'42501'},status:403},RivalStartDenied],
      [{data:null,error:{code:'PGRST202'},status:404},RivalStartUnavailable]]){
    f.answer=response;
    await assert.rejects(f.run(),reason);
  }
  for(const [command,response] of [[arrive,idle],[arrive,{...waiting,generation:6}],[leave,idle],[leave,waiting]]){
    f.answer=reply(idle);
    await f.run();
    f.answer=reply(response);
    await assert.rejects(f.run(command));
  }
});

test('token rotation is allowed between requests, another login of the same account cannot inherit the plan',async t=>{
  const f=await setup(t);
  f.active=login(id(7),owner,1);
  await f.run();
  f.active=login(id(10));
  await assert.rejects(f.run(arrive));
  assert.deepEqual(f.actions(),['probe']);
});

for(const distance of [50,60,100])test(distance+' m: only an explicit matching withdrawal survives a denied probe and blocked storage',async t=>{
  const f=await setup(t);
  f.raw={...plan,distance};
  await f.refresh();
  const verify=f.client.auth.getUser;
  const get=window.localStorage.getItem;
  let blocked;
  window.localStorage.getItem=key=>{
    if(key===blocked)throw new Error('Storage denied');
    return get(key);
  };
  for(const slot of ['active-duel:v1','pending-finish:v1','pending-finish:v2']){
    const key='runnit:'+slot+':'+owner;
    for(const late of [false,true]){
      await f.run();
      const before=f.actions();
      if(!late)blocked=key;
      f.client.auth.getUser=async token=>{blocked=key;return verify(token)};
      await assert.rejects(f.run(arrive));
      assert.deepEqual(f.actions(),before);
      assert.equal(rivalWithdrawal(f.client,f.scope,peer,f.plan),undefined);
      f.client.auth.getUser=verify;
      blocked=undefined;
    }
  }
  await f.run();
  const start=f.calls.length;
  f.answer={status:502,data:null,error:{message:'offline'}};
  await assert.rejects(f.run(arrive));
  blocked='runnit:active-duel:v1:'+owner;
  f.answer=reply(denied);
  await assert.rejects(f.run(),RivalStartDenied);
  const command=rivalWithdrawal(f.client,f.scope,peer,f.plan);
  assert.deepEqual(command,leave);
  f.answer=reply({...idle,generation:6});
  await f.run(command);
  assert.deepEqual(f.actions().slice(start),['arrive','probe','leave']);
  assert.equal(rivalWithdrawal(f.client,f.scope,peer,f.plan),undefined);
  assert.equal(f.storage.size,0);
});
