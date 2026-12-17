import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { rivalDuelPlans, RivalPlanDenied, RivalPlansUnavailable } from '../src/db/rivalDuelPlans.ts';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1), peer={id:id(2),name:'Runner',state:'accepted',version:id(3)};
const now=Date.now(), hour=3600000, horizon=366*24*hour;
const slots=[now+hour,now+2*hour];
const sent={id:id(4),revision:id(5),host_id:owner,distance:60,slots,slot:null};
const incoming={...sent,host_id:peer.id};
const accepted={...incoming,revision:id(6),slot:slots[1]};
const propose={action:'propose',id:sent.id,distance:60,slots};
const reply=plan=>({status:200,error:null,data:{ok:true,plan}});
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function login(session=id(7),user=owner,sequence=0){
  const claims=Buffer.from(JSON.stringify({session_id:session,sub:user})).toString('base64url');
  return {user:{id:user},access_token:'synthetic.'+claims+'.'+sequence,
    refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+86400};
}

function fixture(plan=null){
  const auth=rivalLogin(login()),screen=new AbortController();
  const scope={userId:owner,session:auth.signal,signal:screen.signal};
  const f={active:login(),calls:[],auth,screen,scope,response:reply(plan)};
  f.client={
    auth:{
      getSession:async()=>({error:null,data:{session:f.active}}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {error:null,data:{user:{id:owner}}};
      }
    },
    rpc(name,args){
      assert.equal(name,'rival_duel_plans');
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+f.active.access_token);
        return {abortSignal(signal){
          assert.ok(!signal.aborted);
          f.calls.push({args,signal});
          return f.response;
        }};
      }};
    }
  };
  f.run=(command,contact=peer)=>rivalDuelPlans(f.client,scope,contact,command);
  return f;
}

test('951 keeps 60 m plans readable and cancellable without sending proposals or acceptances',async t=>{
  globalThis.__RUNNIT_LEGACY_951__=true;
  t.after(()=>delete globalThis.__RUNNIT_LEGACY_951__);
  const f=fixture();
  await f.run();
  await assert.rejects(f.run(propose));
  assert.deepEqual(f.calls.map(c=>c.args.p_action),['list']);
  for(const distance of [50,100]){
    f.response=reply({...sent,distance});
    const plan=await f.run({...propose,distance});
    assert.equal(plan.distance,distance);
    f.response=reply(null);
    await f.run({action:'cancel',plan});
  }
  for(const raw of [sent,incoming,accepted]){
    f.response=reply(raw);
    const plan=await f.run();
    assert.deepEqual(plan,raw);
    if(raw===incoming)await assert.rejects(f.run({action:'accept',plan,slot:slots[1]}));
    f.response=reply(null);
    const action=raw===sent?'cancel':'decline';
    assert.equal(await f.run({action,plan}),null);
    assert.deepEqual(f.calls.slice(-2).map(c=>c.args.p_action),['list',action]);
  }
});

test('a different login for the same account cannot authorize the first plan read',async()=>{
  const f=fixture(accepted);
  f.active=login(id(23));
  await assert.rejects(f.run());
  assert.equal(f.calls.length,0);
});

test('Supabase transport posts only the verified pair, requested operation and applicable fields',async()=>{
  const {scope,active}=fixture(), seen=[];
  const request=async(url,init)=>{
    const endpoint=new URL(url);
    assert.equal(endpoint.search,'');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+active.access_token);
    if(init.method==='GET'){
      assert.equal(endpoint.pathname,'/auth/v1/user');
      seen.push('verified');
      return Response.json(active.user);
    }
    assert.equal(init.method,'POST');
    assert.equal(endpoint.pathname,'/rest/v1/rpc/rival_duel_plans');
    const args=JSON.parse(init.body);
    seen.push(args);
    return Response.json(reply(args.p_action==='propose'?sent:null).data);
  };
  const client=createClient('https://plans.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch:request}
  });
  assert.equal(await rivalDuelPlans(client,scope,peer),null);
  const input={...propose,slots:[...slots]}, target={...peer};
  const pending=rivalDuelPlans(client,scope,target,input);
  target.version=id(9);
  input.slots.reverse();
  input.distance=100;
  const plan=await pending;
  assert.deepEqual(plan,sent);
  assert.ok(Object.isFrozen(plan)&&Object.isFrozen(plan.slots));
  assert.equal(await rivalDuelPlans(client,scope,peer,{action:'cancel',plan}),null);
  const base={p_user_id:owner,p_peer_id:peer.id,p_version:peer.version,
    p_plan_id:null,p_revision:null,p_distance:null,p_slots:null,p_slot:null};
  assert.deepEqual(seen,[
    'verified',{...base,p_action:'list'},
    'verified',{...base,p_action:'propose',p_plan_id:sent.id,p_distance:60,p_slots:slots},
    'verified',{...base,p_action:'cancel',p_plan_id:sent.id,p_revision:sent.revision}
  ]);
});

test('only the recipient can accept one offered time, then decline at the new revision',async()=>{
  const f=fixture(incoming);
  const plan=await f.run();
  const accept={action:'accept',plan,slot:slots[1]};
  for(const cmd of [propose,{action:'cancel',plan},{...accept,slot:now+3*hour},{...accept,plan:{...plan}},
    {...accept,distance:100},{action:'list',plan}])await assert.rejects(f.run(cmd));
  await assert.rejects(f.run(accept,{...peer,version:id(9)}));
  await assert.rejects(f.run(accept,{...peer,id:id(9)}));
  assert.equal(f.calls.length,1);
  f.active=login(id(7),owner,2);
  f.response=reply(accepted);
  const updated=await f.run(accept);
  assert.deepEqual(updated,accepted);
  const args={p_user_id:owner,p_peer_id:peer.id,p_version:peer.version,p_distance:null,p_slots:null,p_plan_id:sent.id};
  assert.deepEqual(f.calls[1].args,{...args,p_action:'accept',p_revision:plan.revision,p_slot:slots[1]});
  await assert.rejects(f.run({...accept,plan:updated}));
  await assert.rejects(f.run({action:'decline',plan}));
  f.response=reply(null);
  assert.equal(await f.run({action:'decline',plan:updated}),null);
  assert.deepEqual(f.calls[2].args,{...args,p_action:'decline',p_revision:accepted.revision,p_slot:null});
  await assert.rejects(f.run({action:'decline',plan:updated}));
});

test('only the host can cancel, before or after acceptance',async()=>{
  for(const slot of [null,slots[0]]){
    const f=fixture({...sent,slot});
    const plan=await f.run();
    await assert.rejects(f.run({action:'accept',plan,slot:slots[0]}));
    await assert.rejects(f.run({action:'decline',plan}));
    f.response=reply(null);
    assert.equal(await f.run({action:'cancel',plan}),null);
    assert.equal(f.calls.length,2);
  }
});

test('only confirmed contacts, supported distances and one to four future UTC slots are actionable',async t=>{
  t.mock.timers.enable({apis:['Date'],now});
  const f=fixture();
  await assert.rejects(f.run(propose));
  for(const patch of [{id:owner},{id:'x'},{version:null},{version:id(8).replace('4000','3000')},
    ...['incoming','available','blocked','outgoing'].map(state=>({state}))])
    await assert.rejects(f.run(undefined,{...peer,...patch}));
  assert.equal(f.calls.length,0);
  await f.run();
  for(const values of [[],slots.toReversed(),[slots[0],slots[0]],[now],[now-1],[now+horizon+1],
    [now+1.1],[String(now+1)],new Array(2),[1,2,3,4,5].map(i=>now+i),null])
    await assert.rejects(f.run({...propose,slots:values}));
  for(const patch of [{id:'x'},{id:id(4).replace('8000','7000')},{distance:75},{distance:'60'},
    {action:'start'},{host_id:owner},{revision:null}])await assert.rejects(f.run({...propose,...patch}));
  assert.equal(f.calls.length,1);
  for(const distance of [50,60,100]){
    const draft={...propose,distance,slots:[now+1,now+2,now+3,now+horizon]};
    const g=fixture();
    await g.run();
    g.response=reply({...sent,distance,slots:draft.slots});
    assert.equal((await g.run(draft)).distance,distance);
  }
});

test('pending options expire individually, a confirmed slot lives for exactly one extra hour',async t=>{
  t.mock.timers.enable({apis:['Date'],now});
  const f=fixture({...incoming,slots:[now,slots[0]]});
  const plan=await f.run();
  await assert.rejects(f.run({action:'accept',plan,slot:now}));
  f.client.auth.getUser=async()=>{
    t.mock.timers.tick(hour);
    return {error:null,data:{user:{id:owner}}};
  };
  await assert.rejects(f.run({action:'accept',plan,slot:slots[0]}));
  assert.equal(f.calls.length,1);
  const g=fixture({...accepted,slot:slots[0]});
  t.mock.timers.tick(hour-1);
  const confirmed=await g.run();
  t.mock.timers.tick(1);
  await assert.rejects(g.run({action:'decline',plan:confirmed}));
  assert.equal(g.calls.length,1);
  await assert.rejects(g.run());
  g.response=reply(null);
  assert.equal(await g.run(),null);
});

test('stale, malformed or unrelated results never become a plan or an empty actionable list',async()=>{
  const f=fixture();
  for(const patch of [{id:'x'},{revision:null},{host_id:id(12)},{distance:75},{slot:slots[0]+1},
    {slot:'0'},{slots:[]},{slots:slots.toReversed()},{slots:[now-5000]},{slots:[now+horizon+hour]},
    {note:'private'}, {slots:[NaN]}]){
    f.response=reply({...sent,...patch});
    await assert.rejects(f.run());
    await assert.rejects(f.run(propose));
  }
  for(const data of [null,{},[],{ok:true},{ok:1,plan:null},{ok:false,plan:sent},{ok:true,plan:null,extra:1}]){
    f.response={...reply(null),data};
    await assert.rejects(f.run());
  }
  for(const result of [null,accepted,{...sent,id:id(9)},{...sent,distance:100},{...sent,slots:[slots[0]]}]){
    f.response=reply(null);
    await f.run();
    f.response=reply(result);
    await assert.rejects(f.run(propose));
    await assert.rejects(f.run(propose));
  }
  for(const result of [null,{...accepted,revision:incoming.revision},{...accepted,slot:slots[0]},
    {...accepted,distance:50},{...accepted,host_id:owner},{...accepted,slots:[slots[1]]}]){
    f.response=reply(incoming);
    const plan=await f.run();
    f.response=reply(result);
    await assert.rejects(f.run({action:'accept',plan,slot:slots[1]}));
  }
});

test('unavailable and denied responses differ from an ambiguous operation and leak no private errors',async()=>{
  const f=fixture();
  for(const [response,reason] of [
    [{status:404,data:null,error:{code:'PGRST202'}},RivalPlansUnavailable],
    [{status:403,data:null,error:{code:'42501'}},RivalPlanDenied],
    [{...reply(null),data:{ok:false,plan:null}},RivalPlanDenied],
    [{status:502,data:null,error:{message:'private input'}},/nicht bestätigt/],
    [{...reply(sent),status:201},/nicht bestätigt/]
  ]){
    f.response=response;
    await assert.rejects(f.run(),reason);
    await assert.rejects(f.run(propose));
  }
});

test('pending writes never overlap, timeout or lost acknowledgement needs manual readback',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const failure of ['timeout','network','unmount']){
    const f=fixture();
    await f.run();
    const waiting=Promise.withResolvers();
    f.response=waiting.promise;
    const pending=f.run(propose);
    await flush();
    assert.equal(f.calls.length,2);
    await assert.rejects(f.run(propose));
    await assert.rejects(f.run());
    if(failure==='timeout')t.mock.timers.tick(15000);
    if(failure==='network')waiting.reject(new Error('server details'));
    if(failure==='unmount')f.screen.abort();
    await assert.rejects(pending,/nicht bestätigt/);
    if(failure!=='network')assert.equal(f.calls[1].signal.aborted,true);
    f.scope.signal=new AbortController().signal;
    await assert.rejects(f.run(propose));
    assert.equal(f.calls.length,2);
    f.response=reply(sent);
    const plan=await f.run();
    waiting.resolve(reply(null));
    await flush();
    assert.deepEqual(plan,sent);
    await assert.rejects(f.run(propose));
    assert.deepEqual(f.calls.map(call=>call.args.p_action),['list','propose','list']);
  }
});

test('no write after logout, expired proof or login replacement and no result across an account switch',async()=>{
  for(const change of ['logout','expired','proof','replaced','rotation','retired']){
    const f=fixture();
    await f.run();
    f.client.auth.getUser=async()=>{
      if(change==='logout')f.auth.abort();
      if(change==='expired')f.active.expires_at=0;
      if(change==='replaced')f.active=login(id(8));
      if(change==='rotation')f.active=login(id(7),owner,2);
      if(change==='retired')f.screen.abort();
      return {error:null,data:{user:{id:change==='proof'?peer.id:owner}}};
    };
    await assert.rejects(f.run(propose));
    assert.equal(f.calls.length,1);
  }
  const f=fixture();
  await f.run();
  const waiting=Promise.withResolvers();
  f.response=waiting.promise;
  const pending=f.run(propose);
  await flush();
  f.active=login(id(8),peer.id);
  waiting.resolve(reply(sent));
  await assert.rejects(pending);
  assert.equal(f.calls.length,2);
});
