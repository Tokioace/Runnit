import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { rivalCalendar, RivalCalendarDenied, RivalCalendarUnavailable } from '../src/db/rivalCalendar.ts';
import { isCurrentRivalPlan, rivalDuelPlans } from '../src/db/rivalDuelPlans.ts';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1);
const a={id:id(2),version:id(3),name:'Runner',state:'accepted'};
const b={id:id(4),version:id(5),name:'Runner',state:'accepted'};
const blocked={id:id(6),version:id(7),name:'Runner',state:'blocked'};
const contacts=[a,blocked,b];
const now=Date.now(),hour=3600000;
const slots=[now-hour,now+hour];
const incoming={id:id(8),revision:id(9),host_id:a.id,distance:60,slots,slot:null};
// The same plan ID in another pair is legitimate. One active plan per pair.
const agreed={...incoming,host_id:owner,revision:id(10),distance:100,slot:slots[1]};
const first={peer_id:a.id,version:a.version,plan:incoming};
const second={peer_id:b.id,version:b.version,plan:agreed};
const list={ok:true,entries:[second,first]};
const reply=data=>({status:200,error:null,data});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const generic=error=>error.name==='Error' && !error.message.includes('private');
function login(session_id=id(11),sub=owner,rotation=0){
  const claims=Buffer.from(JSON.stringify({sub,session_id})).toString('base64url');
  return {user:{id:sub},access_token:'fixture.'+claims+'.'+rotation,refresh_token:'fixture',
    expires_at:Math.floor(Date.now()/1000)+3600};
}

function fixture(){
  const auth=rivalLogin(login()),screen=new AbortController();
  const scope={userId:owner,session:auth.signal,signal:screen.signal};
  const f={active:login(),auth,screen,scope,calls:[],answer:reply(list)};
  f.client={
    auth:{
      getSession:async()=>({data:{session:f.active},error:null}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {data:{user:{id:owner}},error:null};
      },
    },
    rpc(name,args){
      assert.equal(name,'rival_calendar');
      assert.deepEqual(args,{p_user_id:owner});
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+f.active.access_token);
        return {abortSignal(signal){
          assert.ok(!signal.aborted);
          f.calls.push(signal);
          return f.answer;
        }};
      }};
    },
  };
  f.read=(rows=contacts)=>rivalCalendar(f.client,scope,rows);
  return f;
}

test('one verified SDK read sends only the owner, returns original contacts and grants no plan actions',async()=>{
  const {active,scope}=fixture(),calls=[];
  const fetch=async(url,init)=>{
    const target=new URL(url);
    assert.equal(target.search,'');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+active.access_token);
    calls.push([init.method,target.pathname]);
    if(init.method==='GET')return Response.json(active.user);
    assert.deepEqual(JSON.parse(init.body),{p_user_id:owner});
    return Response.json(list);
  };
  const client=createClient('https://calendar.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch},
  });
  const result=await rivalCalendar(client,scope,contacts);
  assert.deepEqual(result,[{peer:b,plan:agreed},{peer:a,plan:incoming}]);
  assert.equal(result[0].peer,b);
  assert.equal(result[1].peer,a);
  assert.ok(Object.isFrozen(result) && result.every(row=>
    Object.isFrozen(row) && Object.isFrozen(row.plan) && Object.isFrozen(row.plan.slots)));
  assert.equal(isCurrentRivalPlan(client,scope,b,result[0].plan),false);
  await assert.rejects(rivalDuelPlans(client,scope,a,{action:'accept',plan:result[1].plan,slot:slots[1]}));
  assert.deepEqual(calls,[['GET','/auth/v1/user'],['POST','/rest/v1/rpc/rival_calendar']]);
});

test('no partial calendar for unknown, blocked, duplicated or stale contacts',async()=>{
  const f=fixture();
  for(const row of [null,second,{...first,peer_id:owner},{...first,peer_id:id(18)},
    {...first,peer_id:blocked.id,version:blocked.version,plan:{...incoming,host_id:blocked.id}},
    {...first,version:null},{...first,version:b.version},{...first,name:'private'},{...first,plan:null}]){
    f.answer=reply({ok:true,entries:[second,row]});
    await assert.rejects(f.read(),generic);
  }
  f.answer=reply(list);
  for(const state of ['incoming','outgoing','available','blocked'])
    await assert.rejects(f.read([{...a,state},b]),generic);
  await assert.rejects(f.read([]),generic);
  f.answer=reply({ok:true,entries:[]});
  assert.deepEqual(await f.read([]),[]);
  assert.deepEqual(await f.read(contacts),[]);
  const before=f.calls.length;
  for(const bad of [null,{},[a,a],[a,{...a,state:'blocked'}],[{...a,id:owner}],[{...a,id:'bad'}],
    [{...a,version:null}],[{...a,version:id(7).replace('4000','1000')}]]){
    await assert.rejects(f.read(bad),generic);
  }
  assert.equal(f.calls.length,before);
});

test('shared plan validation rejects an invalid second row including retired 75 m and expired slots',async()=>{
  const f=fixture();
  for(const patch of [{id:'bad'},{revision:null},{host_id:b.id},{distance:75},{distance:'60'},
    {slots:[]},{slots:[...slots].reverse()},{slots:[now-hour]},{slots:[now+367*24*hour]},
    {slots:[now-2*hour,now+hour],slot:now-2*hour},{slot:now+1},{slot:'1'},{place:'private'}]){
    f.answer=reply({ok:true,entries:[second,{...first,plan:{...incoming,...patch}}]});
    await assert.rejects(f.read(),generic);
  }
  const live={...incoming,slots:[now-10000],slot:now-10000,distance:50};
  f.answer=reply({ok:true,entries:[{...first,plan:live}]});
  assert.deepEqual(await f.read(),[{peer:a,plan:live}]);
});

test('only exact denial or missing RPC responses are classified, all other errors are redacted',async()=>{
  const f=fixture();
  f.answer=reply({ok:false});
  await assert.rejects(f.read(),RivalCalendarDenied);
  const missing={status:404,data:null,error:{code:'PGRST202',
    message:'Could not find the function public.rival_calendar(p_user_id) in the schema cache'}};
  f.answer=missing;
  await assert.rejects(f.read(),RivalCalendarUnavailable);
  for(const bad of [null,[],{},true,{ok:1,entries:[]},{ok:true},{ok:false,entries:[]},
    {ok:true,entries:{}},{...list,extra:'private'}]){
    f.answer=reply(bad);
    await assert.rejects(f.read(),generic);
  }
  for(const bad of [{...missing,status:401},{...missing,error:{code:'PGRST202',message:'private'}},
    {...reply(list),status:206},{...reply(list),error:{message:'private'}}]){
    f.answer=bad;
    await assert.rejects(f.read(),generic);
  }
});

test('session, account, client and proof are checked before dispatch and after response',async()=>{
  for(const active of [null,login(id(23)),login(id(11),a.id),{...login(),expires_at:0},{...login(),access_token:'private'}]){
    const f=fixture();
    f.active=active;
    await assert.rejects(f.read(),generic);
    assert.equal(f.calls.length,0);
  }
  const f=fixture();
  await f.read();
  f.active=login(id(11),owner,1);
  await f.read();
  await assert.rejects(rivalCalendar({...f.client},f.scope,contacts));
  await assert.rejects(rivalCalendar(f.client,{...f.scope,userId:a.id},contacts));
  f.client.auth.getUser=async()=>({data:{user:{id:a.id}},error:null});
  await assert.rejects(f.read(),generic);
  f.client.auth.getUser=async()=>{
    f.active=login();
    return {data:{user:{id:owner}},error:null};
  };
  await assert.rejects(f.read(),generic);
  assert.equal(f.calls.length,2);
});

test('late replies after screen, contact, login or token changes are discarded without retry',async()=>{
  for(const event of ['screen','auth','login','account','token','version','blocked','replacement']){
    const f=fixture(),late=Promise.withResolvers(),rows=[{...a},b];
    f.answer=late.promise;
    const result=assert.rejects(f.read(rows),generic);
    await flush();
    await assert.rejects(f.read(),generic);
    if(event==='login')f.active=login(id(20));
    else if(event==='account')f.active=login(id(21),b.id);
    else if(event==='token')f.active=login(id(11),owner,1);
    else if(event==='version')rows[0].version=id(22);
    else if(event==='blocked')rows[0].state='blocked';
    else if(event==='replacement')rows[0]={...a};
    else {f[event].abort();assert.ok(f.calls[0].aborted);}
    late.resolve(reply(list));
    await result;
    if(event==='login' || event==='account'){
      f.active=login();
      await assert.rejects(f.read(),generic);
    }
    assert.equal(f.calls.length,1);
  }
});

test('a retired request cannot interfere with the replacement screen in the same session',async()=>{
  const f=fixture(),late=Promise.withResolvers();
  f.answer=late.promise;
  const retired=assert.rejects(f.read(),generic);
  await flush();
  f.screen.abort();
  f.answer=reply({ok:true,entries:[]});
  f.scope.signal=new AbortController().signal;
  const current=f.read();
  late.resolve(reply(list));
  await retired;
  assert.deepEqual(await current,[]);
  assert.equal(f.calls.length,2);
});

test('a stalled proof or RPC is bounded even for transports ignoring abort',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const stall of ['proof','rpc']){
    const f=fixture(),late=Promise.withResolvers();
    if(stall==='proof')f.client.auth.getUser=()=>late.promise;
    else f.answer=late.promise;
    const timedOut=assert.rejects(f.read(),generic);
    await flush();
    t.mock.timers.tick(15001);
    await timedOut;
    if(stall==='rpc')assert.ok(f.calls[0].aborted);
    late.resolve(stall==='proof'?{data:{user:{id:owner}},error:null}:reply(list));
    await flush();
    assert.equal(f.calls.length,stall==='rpc'?1:0);
  }
});
