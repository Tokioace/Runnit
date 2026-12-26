import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { isCurrentCrew, rivalCrews } from '../src/db/rivalCrews.ts';
import {
  rivalCrewMessages, reportCrewMessage, RivalMessagesDenied, RivalMessagesUnavailable, RivalMessageLimit, validRivalText,
} from '../src/db/rivalCrewMessages.ts';
import * as direct from '../src/db/rivalMessages.ts';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const userId=id(1),other=id(2),third=id(3),guest=id(4);
const person=(id,state)=>({id,name:'Runner',state});
const owned={id:id(5),revision:id(6),title:'Night Run',role:'owner',
  members:[person(userId,'owner'),person(other,'member'),person(third,'member'),person(guest,'invited')]};
const member={id:id(7),revision:id(8),title:'Private Crew',role:'member',can_report:false,
  members:[person(other,'owner'),person(userId,'member')]};
const invited={id:id(9),revision:id(10),title:'Private Crew',role:'invited',members:[person(third,'owner')]};
const crews={ok:true,crews:[owned,member,invited]};
const send={clientId:id(11),text:'Wer läuft\nheute mit? 🏃'};
const ack={id:3,client_id:send.clientId,sender_id:userId,text:send.text,sent_at:'2026-12-14T12:34:56.789Z'};
// Same client UUID is permitted across different senders in the same crew.
const incoming={...ack,id:2,sender_id:other,text:'Gern!'};
const older={...ack,id:1,sender_id:third,text:'Morgen!'};
const ok=data=>({status:200,error:null,data});
const page=(messages,more=false)=>ok({ok:true,messages,more});
const generic=error=>error.name==='Error' && !error.message.includes('private');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function login(session_id=id(12),sub=userId,rotation=0){
  const claims=Buffer.from(JSON.stringify({sub,session_id})).toString('base64url');
  return {user:{id:sub},access_token:'fixture.'+claims+'.'+rotation,refresh_token:'fixture',
    expires_at:Math.floor(Date.now()/1000)+3600};
}
const scope=()=>({userId,session:rivalLogin(login()).signal,signal:new AbortController().signal});

async function fixture(){
  const auth=rivalLogin(login()),screen=new AbortController();
  const scope={userId,session:auth.signal,signal:screen.signal};
  const f={scope,auth,screen,active:login(),calls:[],answer:page([ack,incoming])};
  f.client={
    auth:{
      getSession:async()=>({data:{session:f.active},error:null}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {data:{user:{id:userId}},error:null};
      },
    },
    rpc(name,args){
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+f.active.access_token);
        return {abortSignal(signal){
          assert.ok(!signal.aborted);
          if(name==='rival_crews')return ok(crews);
          assert.ok(name==='rival_crew_messages' || name==='report_rival_crew_message');
          f.calls.push({name,args,signal});
          return f.answer;
        }};
      }};
    },
  };
  f.refresh=async()=>{[f.crew,f.member,f.invited]=await rivalCrews(f.client,scope)};
  f.run=(command,crew=f.crew)=>rivalCrewMessages(f.client,scope,crew,command);
  f.report=(message,reason='abuse',crew=f.crew)=>reportCrewMessage(f.client,scope,crew,message,reason);
  await f.refresh();
  return f;
}

test('real SDK pins each bearer and submits only the current crew revision, explicit command or foreign nonce',async()=>{
  const active=login(),seen=[],steps=[];
  const fetch=async(url,init)=>{
    const target=new URL(url);
    assert.equal(target.search,'');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+active.access_token);
    if(init.method==='GET'){
      assert.equal(target.pathname,'/auth/v1/user');
      steps.push('auth');
      return Response.json(active.user);
    }
    assert.equal(init.method,'POST');
    steps.push('rpc');
    if(target.pathname==='/rest/v1/rpc/rival_crews')return Response.json(crews);
    const args=JSON.parse(init.body);
    seen.push(args);
    if(target.pathname==='/rest/v1/rpc/report_rival_crew_message')return Response.json(true);
    assert.equal(target.pathname,'/rest/v1/rpc/rival_crew_messages');
    return Response.json(page(args.p_action==='send'?[ack]:args.p_before?[older]:[ack,incoming]).data);
  };
  const client=createClient('https://crew-chat.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch},
  });
  const s=scope(),[crew]=await rivalCrews(client,s);
  const input={...send},sending=rivalCrewMessages(client,s,crew,input);
  input.text='private';
  input.clientId=id(99);
  assert.deepEqual(await sending,{messages:[ack],more:false});
  const first=await rivalCrewMessages(client,s,crew);
  assert.deepEqual(first,{messages:[ack,incoming],more:false});
  const previous=await rivalCrewMessages(client,s,crew,{before:2});
  const row=previous.messages[0];
  assert.deepEqual(row,older);
  assert.ok(Object.isFrozen(row));
  assert.equal(await reportCrewMessage(client,s,crew,row,'threat'),true);
  await assert.rejects(reportCrewMessage(client,s,crew,row,'threat'),generic);
  const base={p_user_id:userId,p_crew_id:owned.id,p_revision:owned.revision};
  const read={...base,p_action:'list',p_before:null,p_client_id:null,p_text:null};
  assert.deepEqual(seen,[
    {...read,p_action:'send',p_text:send.text,p_client_id:send.clientId},read,{...read,p_before:2},
    {...base,p_sender_id:third,p_message_id:older.client_id,p_reason:'threat'},
  ]);
  assert.deepEqual(steps,Array(5).fill(['auth','rpc']).flat());
});

test('only exact active roster objects are eligible, independently of title reporting',async()=>{
  const f=await fixture(),stale=f.crew;
  await f.refresh();
  assert.ok(isCurrentCrew(f.client,f.scope,f.crew,f.active));
  assert.ok(isCurrentCrew(f.client,f.scope,f.member,f.active));
  for(const invalid of [null,owned,stale,f.invited,{...f.crew},(await fixture()).crew]){
    assert.equal(isCurrentCrew(f.client,f.scope,invalid),false);
    await assert.rejects(f.run(undefined,invalid),generic);
    await assert.rejects(f.run(send,invalid),generic);
  }
  await assert.rejects(rivalCrewMessages({...f.client},f.scope,f.crew),generic);
  await assert.rejects(rivalCrewMessages(f.client,scope(),f.crew),generic);
  await assert.rejects(rivalCrewMessages(f.client,{...f.scope,userId:other},f.crew),generic);
  assert.equal(f.calls.length,0);
  assert.deepEqual((await f.run(undefined,f.member)).messages,[ack,incoming]);
  const [fresh]=await rivalCrews(f.client,f.scope);
  assert.equal(isCurrentCrew(f.client,f.scope,fresh,login(id(77))),false);
  assert.equal(isCurrentCrew(f.client,f.scope,fresh,f.active),false);
});

test('commands reject unsolicited identifiers, malformed nonces, text and cursors before dispatch',async()=>{
  const f=await fixture();
  assert.equal(validRivalText,direct.validRivalText);
  for(const command of [null,{},[],{action:'list'},{before:0},{before:1.1},{before:2**53},
    {before:'3'},{before:2,crewId:id(4)},{...send,before:2},{...send,p_sender_id:other},
    {...send,text:' '},{...send,text:'\u202eprivate'},{...send,text:'🌙'.repeat(1001)},
    {...send,clientId:id(3).replace('4000','3000')},{...send,clientId:null}])
    await assert.rejects(f.run(command),generic);
  assert.equal(f.calls.length,0);
});

test('strict descending pages reject invited and unknown senders, malformed times and duplicate author nonces',async()=>{
  const f=await fixture();
  for(const patch of [{id:0},{id:2},{id:1.2},{id:2**53},{client_id:null},{client_id:id(1).replace('8000','7000')},
    {sender_id:id(99)},{sender_id:guest},{sender_id:other},{sent_at:'2026-02-30T01:02:03.456Z'},
    {sent_at:'2026-01-01'},{text:null},{text:'private\u0000'},{location:'private'}]){
    f.answer=page([incoming,{...older,...patch}]);
    await assert.rejects(f.run(),generic);
  }
  f.answer=page([incoming]);
  await assert.rejects(f.run({before:2}),generic);
  f.answer=page([older]);
  await assert.rejects(f.run(undefined,f.member),generic);
  const rows=Array.from({length:31},(_,i)=>({...incoming,id:31-i,client_id:id(30+i)}));
  f.answer=page(rows);
  await assert.rejects(f.run(),generic);
  f.answer=page(rows.slice(1),true);
  assert.deepEqual(await f.run(),{messages:rows.slice(1),more:true});
  for(const data of [null,[],{},true,{ok:true,messages:[],more:true},{ok:true,messages:null,more:false},
    {ok:true,messages:[],more:0},{ok:true,messages:[],more:false,extra:'private'},
    {ok:false,messages:[incoming],more:false}]){
    f.answer=ok(data);
    await assert.rejects(f.run(),generic);
  }
});

test('only an exact own receipt confirms a send and exact errors match direct messages',async()=>{
  const f=await fixture();
  for(const bad of [[],[ack,incoming],[{...ack,sender_id:other}],[{...ack,client_id:id(90)}],[{...ack,text:'private'}]]){
    f.answer=page(bad);
    await assert.rejects(f.run(send),generic);
  }
  f.answer=ok({ok:false,rate_limited:true});
  await assert.rejects(f.run(send),RivalMessageLimit);
  await assert.rejects(f.run(),generic);
  f.answer=ok({ok:false,messages:[],more:false});
  await assert.rejects(f.run(),RivalMessagesDenied);
  await assert.rejects(f.run(send),RivalMessagesDenied);
  const missing={status:404,data:null,error:{code:'PGRST202',
    message:'Could not find the function public.rival_crew_messages(p_action, p_before, p_client_id, p_crew_id, p_revision, p_text, p_user_id) in the schema cache'}};
  f.answer=missing;
  await assert.rejects(f.run(),RivalMessagesUnavailable);
  for(const bad of [{...missing,status:401},{...missing,error:{code:'PGRST202',message:'private'}},
    ok({ok:false,rate_limited:true,extra:'private'}),{...page([ack]),status:206}]){
    f.answer=bad;
    await assert.rejects(f.run(send),generic);
  }
});

test('a lost send is not repeated automatically and keeps its nonce for explicit retry after an authenticated read',async()=>{
  const f=await fixture(),lost=Promise.withResolvers();
  f.answer=lost.promise;
  const operation=assert.rejects(f.run(send),generic);
  await flush();
  await assert.rejects(f.run(send),generic);
  lost.reject(new Error('private'));
  await operation;
  assert.equal(f.calls.length,1);
  f.active=login(id(12),userId,1);
  f.answer=page([incoming]);
  await f.run();
  f.answer=page([ack]);
  assert.deepEqual(await f.run(send),{messages:[ack],more:false});
  assert.deepEqual(f.calls.map(c=>c.args.p_action),['send','list','send']);
  assert.deepEqual(f.calls[0].args,f.calls[2].args);
});

test('received originals from appended pages remain reportable until replacement, own rows and copies never are',async()=>{
  for(const position of [0,1,2]){
    const f=await fixture(),messages=[];
    for(const row of [incoming,older,{...older,id:1,client_id:id(50)}]){
      const next={...row,id:10-messages.length};
      f.answer=page([next]);
      messages.push((await f.run(messages.length?{before:next.id+1}:undefined)).messages[0]);
    }
    f.answer=ok(false);
    assert.equal(await f.report(messages[position]),false);
    await assert.rejects(f.report(messages[position]),generic);
    assert.equal(f.calls.filter(c=>c.name==='report_rival_crew_message').length,1);
  }
  const f=await fixture();
  const previous=(await f.run()).messages[1];
  f.answer=page([older]);
  const oldPage=(await f.run({before:2})).messages[0];
  f.answer=page([ack,incoming]);
  const [own,current]=(await f.run()).messages;
  for(const row of [undefined,null,previous,oldPage,own,incoming,{...current},(await (await fixture()).run()).messages[1]])
    await assert.rejects(f.report(row),generic);
  await assert.rejects(f.report(current,'spam',f.member),generic);
  await assert.rejects(reportCrewMessage(f.client,scope(),f.crew,current,'spam'),generic);
  for(const reason of [null,'','spam ','private',{},['abuse']])await assert.rejects(f.report(current,reason),generic);
  assert.equal(f.calls.length,3);
  await f.refresh();
  await assert.rejects(f.report(current),generic);
});

test('late proof, roster replacement, logout or expired session cannot send or reveal a page',async()=>{
  for(const event of ['proof','login','account','rotation','expired','screen','auth','roster','before']){
    const f=await fixture(),late=Promise.withResolvers();
    if(event==='proof')f.client.auth.getUser=async()=>({data:{user:{id:other}},error:null});
    if(event==='before')f.active=login(id(27));
    f.answer=late.promise;
    const pending=assert.rejects(f.run(event==='proof'||event==='before'?send:undefined),generic);
    await flush();
    if(event==='proof'||event==='before'){
      await pending;
      assert.equal(f.calls.length,0);
      continue;
    }
    if(event==='login')f.active=login(id(27));
    if(event==='account')f.active=login(id(27),other);
    if(event==='rotation')f.active=login(id(12),userId,2);
    if(event==='expired')f.active.expires_at=0;
    if(event==='roster')await f.refresh();
    if(event==='screen'||event==='auth'){
      f[event].abort();
      assert.ok(f.calls[0].signal.aborted);
    }
    late.resolve(page([incoming]));
    await pending;
  }
});

test('a report is single-use even on transport loss, malformed acknowledgements, timeout or changed roster',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const event of ['lost','malformed','gateway','roster','logout','timeout','login']){
    const f=await fixture(),row=(await f.run()).messages[1],late=Promise.withResolvers();
    f.answer=late.promise;
    const pending=assert.rejects(f.report(row,'spam'),generic);
    await flush();
    await assert.rejects(f.report(row,'other'),generic);
    await assert.rejects(f.run(),generic);
    if(event==='roster')await f.refresh();
    if(event==='logout')f.auth.abort();
    if(event==='login')f.active=login(id(27));
    if(event==='timeout'){
      t.mock.timers.tick(15001);
      await pending;
      assert.ok(f.calls[1].signal.aborted);
    }
    if(event==='lost')late.reject(new Error('private'));
    else if(event==='gateway')late.resolve({...ok(true),status:502});
    else if(event==='malformed')late.resolve(ok({ok:true}));
    else late.resolve(ok(true));
    await pending;
    await flush();
    await assert.rejects(f.report(row,'spam'),generic);
    assert.deepEqual(f.calls.map(c=>c.name),['rival_crew_messages','report_rival_crew_message']);
  }
});
