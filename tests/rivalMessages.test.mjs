import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import {
  rivalMessages, validRivalText, RivalMessageLimit, RivalMessagesDenied, RivalMessagesUnavailable,
} from '../src/db/rivalMessages.ts';

const id = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1);
const peer={id:id(2),name:'Runner',state:'accepted',version:id(3)};
const sent_at='2026-12-14T00:05:00.000Z';
const send={text:'Morgen\nnoch ein Sprint? 🏃',clientId:id(4)};
const ack={id:2,sender_id:owner,client_id:send.clientId,text:send.text,sent_at};
const received={...ack,id:1,sender_id:peer.id,text:'Hallo!'};
const reply=(messages,more=false)=>({status:200,error:null,data:{ok:true,messages,more}});
const older={before:2};
function session(sessionId=id(8),userId=owner,refresh=0) {
  const payload=Buffer.from(JSON.stringify({sub:userId,session_id:sessionId})).toString('base64url');
  return {user:{id:userId},access_token:'synthetic.'+payload+'.'+refresh,refresh_token:'fixture',
    expires_at:Math.floor(Date.now()/1000)+3600};
}

function fixture(){
  const screen=new AbortController(),auth=rivalLogin(session());
  const scope={userId:owner,session:auth.signal,signal:screen.signal};
  const calls=[];
  const f={active:session(),response:reply([ack]),scope,auth,screen,calls};
  f.client={
    auth:{
      getSession:async()=>({data:{session:f.active},error:null}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {data:{user:{id:owner}},error:null};
      },
    },
    rpc(name,args){
      assert.equal(name,'rival_messages');
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+f.active.access_token);
        return {abortSignal(signal){
          assert.equal(signal.aborted,false);
          calls.push({args,signal});
          return f.response;
        }};
      }};
    },
  };
  f.run=(command,target=peer)=>rivalMessages(f.client,scope,target,command);
  return f;
}

test('a different login for the same account cannot authorize the first send',async()=>{
  const f=fixture();
  f.active=session(id(23));
  await assert.rejects(f.run(send));
  assert.equal(f.calls.length,0);
});

test('real SDK pins the verified bearer and sends only the pair, revision and explicit RPC arguments',async()=>{
  const {scope}=fixture();
  const active=session(),seen=[];
  const request=async(url,init)=>{
    const endpoint=new URL(url);
    assert.equal(endpoint.search,'');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+active.access_token);
    if(init.method==='GET'){
      assert.equal(endpoint.pathname,'/auth/v1/user');
      return Response.json(active.user);
    }
    assert.equal(init.method,'POST');
    assert.equal(endpoint.pathname,'/rest/v1/rpc/rival_messages');
    const args=JSON.parse(init.body);
    seen.push(args);
    return Response.json(reply(args.p_action==='send'?[ack]:args.p_before?[received]:[ack,received]).data);
  };
  const client=createClient('https://rivals.invalid','synthetic',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch:request},
  });
  const read=command=>rivalMessages(client,scope,peer,command);
  assert.deepEqual(await read(),{messages:[ack,received],more:false});
  assert.deepEqual(await read(older),{messages:[received],more:false});
  assert.deepEqual(await read(send),{messages:[ack],more:false});
  const args={p_user_id:owner,p_action:'list',p_peer_id:peer.id,p_version:peer.version,
    p_client_id:null,p_text:null,p_before:null};
  assert.deepEqual(seen,[args,{...args,p_before:2},{...args,p_action:'send',p_text:send.text,p_client_id:send.clientId}]);
});

test('only accepted versioned peers and well-formed commands reach the SDK',async()=>{
  const f=fixture();
  for(const state of ['incoming','outgoing','available','blocked','unknown'])
    await assert.rejects(f.run(send,{...peer,state}));
  for(const patch of [{id:owner},{id:''},{version:null},{version:'bad'}])
    await assert.rejects(f.run(send,{...peer,...patch}));
  for(const command of [null,{},[],{before:0},{before:2.2},{before:2**53},{before:null},
    {...send,before:9},{...send,name:'extra'},{...send,clientId:'invalid'},{...send,clientId:id(5).replace('4000','1000')}])
    await assert.rejects(f.run(command));
  for(const text of ['',null,[],1,' led','trail\n','a\rb','a\tb','a\u200bb','a\u202eb','a\u2069b','a\ufeffb',
    'a\ud800b','a\udfffb','\u3000x','🏃'.repeat(1001)]){
    assert.equal(validRivalText(text),false);
    await assert.rejects(f.run({...send,text}));
  }
  assert.equal(f.calls.length,0);
  assert.ok(validRivalText('🏃'.repeat(1000)));
  assert.ok(validRivalText('👩‍👧\nSprint!'));
});

test('exclusive descending pages reject foreign messages, invalid dates, duplicate sender IDs and malformed envelopes',async()=>{
  const f=fixture();
  const page=Array.from({length:30},(_,i)=>({...ack,id:31-i,client_id:id(10+i)}));
  f.response=reply(page,true);
  assert.deepEqual(await f.run({before:32}),{messages:page,more:true});
  await assert.rejects(f.run({before:31}));
  for(const rows of [[ack,ack],[received,ack],[ack,{...ack,id:1}],[...page,received],[null],
    ...[{id:0},{id:2**53},{id:1.2},{sender_id:id(9)},{client_id:'bad'},{text:'\t'},
      {sent_at:'2026-02-29T12:00:00.000Z'},{sent_at:'2026-12-14T10:00:00+01:00'},{name:'extra'}].map(extra=>[{...ack,...extra}])]){
    f.response=reply(rows);
    await assert.rejects(f.run());
  }
  f.response=reply([ack],true);
  await assert.rejects(f.run());
  f.response=reply([]);
  assert.deepEqual(await f.run(),{messages:[],more:false});
});

test('a send requires a single exact own receipt and snapshots parameters before auth awaits',async()=>{
  const f=fixture();
  for(const rows of [[],[ack,received],[received],[{...ack,client_id:id(6)}],[{...ack,text:'different'}]]){
    f.response=reply(rows);
    await assert.rejects(f.run(send));
  }
  const mutable={...send},contact={...peer};
  f.response=reply([ack]);
  const pending=f.run(mutable,contact);
  mutable.text='replacement';
  contact.id=id(9);
  await pending;
  assert.equal(f.calls.at(-1).args.p_text,send.text);
  assert.equal(f.calls.at(-1).args.p_peer_id,peer.id);
});

test('only an exact denial or missing signature has a specific safe error',async()=>{
  const f=fixture();
  f.response={status:200,error:null,data:{ok:false,messages:[],more:false}};
  await assert.rejects(f.run(send),RivalMessagesDenied);
  const unavailable={status:404,data:null,error:{code:'PGRST202',
    message:'Could not find the function public.rival_messages(p_action, p_before, p_client_id, p_peer_id, p_text, p_user_id, p_version) in the schema cache'}};
  f.response=unavailable;
  await assert.rejects(f.run(),RivalMessagesUnavailable);
  for(const response of [{...unavailable,status:401},{...unavailable,error:{code:'PGRST202',message:'private detail'}},
    {status:200,error:null,data:{ok:false,messages:[ack],more:false}},
    {status:200,error:null,data:{ok:false,messages:[],more:false,extra:true}}]){
    f.response=response;
    await assert.rejects(f.run(),e=>e.name==='Error'&&!e.message.includes('private detail'));
  }
});

test('expired or changed auth and stale screen lifetimes cannot authorize sending or publish late text',async()=>{
  for(const operation of ['logout','screen','expired','swapped','different login','missing','foreign proof','rotated']){
    const f=fixture();
    await f.run();
    f.client.auth.getUser=async()=>{
      if(operation==='logout') f.auth.abort();
      if(operation==='screen') f.screen.abort();
      if(operation==='expired') f.active.expires_at=0;
      if(operation==='swapped') f.active=session(id(7),peer.id);
      if(operation==='different login') f.active=session(id(7));
      if(operation==='missing') f.active=null;
      if(operation==='rotated') f.active=session(id(8),owner,1);
      return {data:{user:{id:operation==='foreign proof'?peer.id:owner}},error:null};
    };
    await assert.rejects(f.run(send));
    assert.equal(f.calls.length,1,operation);
  }
  for(const event of ['screen','auth','login']){
    const f=fixture(),replyLater=Promise.withResolvers();
    f.response=replyLater.promise;
    const pending=f.run();
    await new Promise(resolve=>setImmediate(resolve));
    if(event==='login') f.active=session(id(7));
    else {
      f[event].abort();
      assert.ok(f.calls[0].signal.aborted);
    }
    replyLater.resolve(reply([received]));
    await assert.rejects(pending);
  }
});

test('overlapping taps and a lost acknowledgement cause one write, explicit retry keeps its key',async()=>{
  const f=fixture(),lost=Promise.withResolvers();
  f.response=lost.promise;
  const pending=f.run(send);
  await assert.rejects(f.run(send));
  await new Promise(resolve=>setImmediate(resolve));
  lost.reject(new Error('private detail'));
  await assert.rejects(pending,/Nachrichtenstatus nicht bestätigt/);
  assert.equal(f.calls.length,1);
  f.response=reply([ack]);
  f.active=session(id(8),owner,1);
  await f.run(send);
  assert.deepEqual(f.calls[0].args,f.calls[1].args);
});

test('only an exact send quota response can preserve a conversation on rejection', async()=>{
  const f=fixture();
  f.response={status:200,error:null,data:{ok:false,rate_limited:true}};
  await assert.rejects(f.run(send),RivalMessageLimit);
  await assert.rejects(f.run(),error=>!(error instanceof RivalMessageLimit));
  f.response.data.extra='unexpected';
  await assert.rejects(f.run(send),error=>!(error instanceof RivalMessageLimit));
});
