import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { rivalMessages, validRivalText } from '../src/db/rivalMessages.ts';
import { dismissChat, isChatDismissed, newChatPreview } from '../src/lib/chatEntry.ts';
import {
  rivalInbox, markRivalSeen, RivalInboxDenied, RivalInboxUnavailable,
} from '../src/db/rivalInbox.ts';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1),peer={id:id(2),state:'accepted',version:id(3),name:'Runner'};
const thread={peer_id:peer.id,version:peer.version,unread:2,plan:true};
const planOnly={peer_id:id(4),version:id(5),unread:0,plan:true};
const summary={requests:1,plans:2,unread:2,threads:[]};
const list={...summary,threads:[thread,planOnly]};
const incoming={id:2,sender_id:peer.id,client_id:id(6),text:'Treffen?',sent_at:'2026-12-14T09:00:00.000Z'};
const older={...incoming,id:1,client_id:id(7)};
const own={...incoming,id:3,sender_id:owner,client_id:id(8)};
const chat={ok:true,messages:[own,incoming,older],more:false};
const reply=data=>({status:200,error:null,data});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const generic=error=>error.name==='Error' && !error.message.includes('private');
function login(session_id=id(9),sub=owner,rotation=0){
  const claims=Buffer.from(JSON.stringify({session_id,sub})).toString('base64url');
  return {user:{id:sub},access_token:'fixture.'+claims+'.'+rotation,refresh_token:'fixture',
    expires_at:Math.floor(Date.now()/1000)+3600};
}
function fixture(){
  const auth=rivalLogin(login()),screen=new AbortController();
  const scope={userId:owner,session:auth.signal,signal:screen.signal};
  const f={scope,auth,screen,calls:[],active:login(),answer:reply({ok:true})};
  f.client={
    auth:{
      getSession:async()=>({data:{session:f.active},error:null}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {data:{user:{id:owner}},error:null};
      },
    },
    rpc(name,args){
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+f.active.access_token);
        return {abortSignal(signal){
          assert.equal(signal.aborted,false);
          if(name==='rival_messages')return reply(chat);
          assert.equal(name,'rival_inbox');
          f.calls.push({args,signal});
          return f.answer;
        }};
      }};
    },
  };
  f.load=async()=>{f.rows=(await rivalMessages(f.client,scope,peer)).messages};
  f.read=mode=>rivalInbox(f.client,scope,mode);
  f.mark=(message=f.rows[1],contact=peer)=>markRivalSeen(f.client,scope,contact,message);
  return f;
}

test('a different login for the same account cannot authorize the first inbox summary',async()=>{
  const f=fixture();
  f.active=login(id(23));
  f.answer=reply({ok:true,...summary});
  await assert.rejects(f.read('summary'));
  assert.equal(f.calls.length,0);
});

test('real SDK verifies each bearer and sends only the requested mode or the foreign cursor',async()=>{
  const active=login(),calls=[],proofs=[];
  const fetch=async(url,init)=>{
    const target=new URL(url);
    assert.equal(target.search,'');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+active.access_token);
    if(init.method==='GET'){
      assert.equal(target.pathname,'/auth/v1/user');
      proofs.push('proof');
      return Response.json(active.user);
    }
    assert.equal(init.method,'POST');
    proofs.push('rpc');
    if(target.pathname==='/rest/v1/rpc/rival_messages')return Response.json(chat);
    assert.equal(target.pathname,'/rest/v1/rpc/rival_inbox');
    const args=JSON.parse(init.body);
    calls.push(args);
    return Response.json({ok:true,...{summary,list,seen:{}}[args.p_action]});
  };
  const client=createClient('https://inbox.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch},
  });
  const {scope}=fixture();
  assert.deepEqual(await rivalInbox(client,scope,'summary'),summary);
  const result=await rivalInbox(client,scope,'list');
  assert.deepEqual(result,list);
  assert.ok(Object.isFrozen(result)&&Object.isFrozen(result.threads)&&result.threads.every(Object.isFrozen));
  const page=await rivalMessages(client,scope,peer);
  assert.equal(await markRivalSeen(client,scope,peer,page.messages[1]),undefined);
  const base={p_user_id:owner,p_peer_id:null,p_version:null,p_through:null};
  assert.deepEqual(calls,[{...base,p_action:'summary'},{...base,p_action:'list'},
    {...base,p_action:'seen',p_peer_id:peer.id,p_version:peer.version,p_through:incoming.id}]);
  assert.deepEqual(proofs,Array(4).fill(['proof','rpc']).flat());
});

test('reads cannot write and a summary cannot expose thread metadata',async()=>{
  const f=fixture();
  for(const mode of [null,undefined,'seen','',{},['list'],{p_action:'list'}])await assert.rejects(f.read(mode));
  assert.deepEqual(f.calls,[]);
  f.answer=reply({ok:true,...list});
  await assert.rejects(f.read('summary'));
  const empty={requests:0,plans:0,unread:0,threads:[]};
  f.answer=reply({ok:true,...empty});
  assert.deepEqual(await f.read('summary'),empty);
  assert.deepEqual(await f.read('list'),empty);
  f.answer=reply({ok:true,requests:1,plans:1,unread:0,threads:[planOnly]});
  assert.equal((await f.read('list')).plans,1);
});

test('strict envelopes reject invalid counts, mismatched totals and unsolicited peer details',async()=>{
  const f=fixture();
  for(const patch of [
    {ok:1},{extra:true},{requests:'1'},{plans:-1},{unread:0.5},{requests:Infinity},
    {requests:NaN},{unread:2**53},{requests:Number.MAX_SAFE_INTEGER},{threads:null},{threads:{}},
    {plans:1},{unread:3},{threads:[null]},{threads:[thread,{...thread,version:id(10)}],unread:4},
    ...[{peer_id:owner},{peer_id:'bad'},{version:null},{version:id(9).replace('4000','1000')},
      {unread:Infinity},{unread:2**53},{unread:-1},{plan:1},{text:'private'},{name:'private'}]
      .map(extra=>({threads:[{...thread,...extra},planOnly]})),
    {threads:[{...thread,plan:false,unread:0}],plans:0,unread:0},
  ]){
    f.answer=reply({ok:true,...list,...patch});
    await assert.rejects(f.read('list'),generic);
  }
  for(const data of [null,[],{},true,{ok:true},{...summary},{...summary,ok:true,requests:-1}]){
    f.answer=reply(data);
    await assert.rejects(f.read('summary'),generic);
  }
});

test('only an incoming message from the latest verified page and exact pair may advance the cursor',async()=>{
  const f=fixture();
  await assert.rejects(f.mark(incoming));
  await f.load();
  const prior=f.rows[1];
  await f.load();
  for(const row of [null,prior,f.rows[0],incoming,{...f.rows[1]},{...incoming,id:Infinity},{...incoming,other:1}])
    await assert.rejects(f.mark(row));
  for(const patch of [{state:'blocked'},{state:'outgoing'},{id:owner},{id:id(12)},{version:id(13)},{version:null}])
    await assert.rejects(f.mark(f.rows[1],{...peer,...patch}));
  await assert.rejects(markRivalSeen({...f.client},f.scope,peer,f.rows[1]));
  await assert.rejects(markRivalSeen(f.client,fixture().scope,peer,f.rows[1]));
  assert.deepEqual(f.calls,[]);
  await f.mark();
  await f.load();
  await assert.rejects(f.mark());
  await assert.rejects(f.mark(f.rows[2]));
  assert.equal(f.calls.length,1);
});

test('an exact denial or missing RPC is distinct from an ambiguous or malformed response',async()=>{
  const f=fixture();
  await f.load();
  f.answer=reply({ok:false});
  await assert.rejects(f.mark(),RivalInboxDenied);
  await assert.rejects(f.read('list'),RivalInboxDenied);
  const missing={status:404,data:null,error:{code:'PGRST202',
    message:'Could not find the function public.rival_inbox(p_action, p_peer_id, p_through, p_user_id, p_version) in the schema cache'}};
  f.answer=missing;
  await assert.rejects(f.read('summary'),RivalInboxUnavailable);
  for(const value of [{...missing,status:401},{...missing,error:{code:'PGRST202',message:'private'}},
    {status:403,data:null,error:{code:'42501',message:'private'}},reply({ok:true,...summary}),
    reply({ok:false,info:'private'}),reply({ok:1}),reply(true),reply(null)]){
    f.answer=value;
    await assert.rejects(f.mark(),generic);
  }
});

test('proof changes, stale chat windows, expired sessions and logout stop dispatch',async()=>{
  for(const event of ['proof','switch','login','rotation','expired','missing','auth','screen','refresh']){
    const f=fixture();
    await f.load();
    const verify=f.client.auth.getUser;
    f.client.auth.getUser=async()=>{
      if(event==='refresh'){f.client.auth.getUser=verify;await f.load()}
      if(event==='auth'||event==='screen')f[event].abort();
      if(event==='expired')f.active.expires_at=0;
      if(event==='missing')f.active=null;
      if(event==='switch')f.active=login(id(10),peer.id);
      if(event==='login')f.active=login(id(10));
      if(event==='rotation')f.active=login(id(9),owner,1);
      return {data:{user:{id:event==='proof'?peer.id:owner}},error:null};
    };
    await assert.rejects(f.mark(),generic);
    assert.equal(f.calls.length,0,event);
  }
  const f=fixture();
  await f.load();
  f.active=login(id(10));
  await assert.rejects(f.mark());
  assert.deepEqual(f.calls,[]);
});

test('between reads a refreshed bearer retains the login, another login cannot inherit it',async()=>{
  const f=fixture();
  f.answer=reply({ok:true,...summary});
  await f.read('summary');
  f.active=login(id(9),owner,1);
  await f.read('summary');
  f.active=login(id(10));
  await assert.rejects(f.read('summary'));
  assert.equal(f.calls.length,2);
});

test('a cursor invalidates outstanding counts and a lost response never causes another write',async()=>{
  const f=fixture(),hold=Promise.withResolvers(),lost=Promise.withResolvers();
  await f.load();
  f.answer=hold.promise;
  const first=assert.rejects(f.read('summary')),second=assert.rejects(f.read('list'));
  await flush();
  assert.equal(f.calls.length,2);
  f.answer=lost.promise;
  const mark=assert.rejects(f.mark(),generic);
  await Promise.all([first,second]);
  assert.ok(f.calls.slice(0,2).every(call=>call.signal.aborted));
  await assert.rejects(f.mark());
  hold.resolve(reply({ok:true,...list}));
  lost.resolve({status:502,data:null,error:{message:'private'}});
  await mark;
  await flush();
  assert.deepEqual(f.calls.map(c=>c.args.p_action),['summary','list','seen']);
  f.answer=reply({ok:true,...summary});
  assert.deepEqual(await f.read('summary'),summary);
});

test('aborted screens, changed logins and chat refreshes suppress late responses',async()=>{
  for(const event of ['screen','auth','login','refresh']){
    const f=fixture(),late=Promise.withResolvers();
    await f.load();
    f.answer=late.promise;
    const operation=assert.rejects(f.mark(),generic);
    await flush();
    if(event==='refresh')await f.load();
    else if(event==='login')f.active=login(id(12));
    else {f[event].abort();assert.ok(f.calls[0].signal.aborted);}
    late.resolve(reply({ok:true}));
    await operation;
    assert.equal(f.calls.length,1);
  }
});

test('timeouts bound both a stalled identity proof and a transport ignoring cancellation',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const stall of ['proof','rpc']){
    const f=fixture(),late=Promise.withResolvers();
    await f.load();
    if(stall==='proof')f.client.auth.getUser=()=>late.promise;
    else f.answer=late.promise;
    const timedOut=assert.rejects(f.mark(),generic);
    await flush();
    t.mock.timers.tick(15001);
    await timedOut;
    if(stall==='rpc')assert.ok(f.calls[0].signal.aborted);
    late.resolve(stall==='proof'?{data:{user:{id:owner}},error:null}:reply({ok:true}));
    await flush();
    assert.equal(f.calls.length,stall==='rpc'?1:0);
  }
});

test('the notification clock is opt-in, cannot include peers and never counts as a receipt',async()=>{
  const f=fixture()
  const read=mode=>rivalInbox(f.client,f.scope,mode,true)
  const data={...summary,ok:true,latest_us:1798560000000001}
  f.answer=reply(data)
  assert.deepEqual(await read('summary'),{...summary,latestUs:data.latest_us})
  assert.deepEqual(f.calls[0].args,{p_user_id:owner,p_action:'activity',p_peer_id:null,p_version:null,p_through:null})
  f.answer=reply({...data,preview:'Sprint?'})
  assert.equal((await read('preview')).preview,'Sprint?')
  assert.equal(f.calls[1].args.p_action,'activity_preview')
  for(const change of [{preview:'Sprint?'},{threads:[thread]},{sender:peer.id},{unread:0},
    ...[undefined,null,0,-1,.1,2**53,'1'].map(latest_us=>({latest_us}))]){
    f.answer=reply({...data,...change})
    await assert.rejects(read('summary'),generic)
    assert.equal(f.calls.at(-1).args.p_action,'activity')
  }
  f.answer=reply({...data,latest_us:null,unread:0})
  assert.equal((await read('summary')).latestUs,0)
  f.answer=reply({ok:true,...list})
  assert.deepEqual(await read('list'),list)
  assert.equal(f.calls.at(-1).args.p_action,'list')
})

test('legacy inbox falls back once per session on an explicit unknown action only',async()=>{
  const f=fixture()
  const read=()=>rivalInbox(f.client,f.scope,'summary',true)
  const replies=[reply({ok:false}),reply({...summary,ok:true}),reply({...summary,ok:true})]
  Object.defineProperty(f,'answer',{get:()=>replies.shift()})
  assert.deepEqual(await read(),summary)
  assert.deepEqual(await read(),summary)
  assert.deepEqual(f.calls.map(c=>c.args.p_action),['activity','summary','summary'])
  const other=fixture()
  other.answer={status:403,error:{code:'42501'},data:null}
  await assert.rejects(rivalInbox(other.client,other.scope,'summary',true),generic)
  assert.deepEqual(other.calls.map(c=>c.args.p_action),['activity'])
})

test('a valid message cut at a non-breaking space still wakes the orb at the same unread count',async()=>{
  const f=fixture(),{session}=f.scope
  const latest_us=1798560000000001
  newChatPreview(session,{...summary,latestUs:latest_us-1})
  dismissChat(session)
  // Match rival_inbox's rtrim(left(body,56),E' \n') at a distance and unit.
  const prefix='🏁'+'a'.repeat(50)+' 100'
  const body=prefix+'\u00a0m'
  assert.ok(validRivalText(body))
  const preview=[...body].slice(0,56).join('').replace(/[ \n]+$/u,'')
  assert.equal(preview,prefix+'\u00a0')
  f.answer=reply({ok:true,...summary,latest_us,preview})
  const inbox=await rivalInbox(f.client,f.scope,'preview',true)
  assert.deepEqual(inbox,{...summary,latestUs:latest_us,preview:prefix})
  assert.equal(newChatPreview(session,inbox),true)
  assert.equal(isChatDismissed(session),false)
  assert.equal(newChatPreview(session,inbox),false)
  assert.deepEqual(f.calls.map(c=>c.args.p_action),['activity_preview'])
})

test('the separate in-app preview accepts only bounded text and an unread count',async()=>{
  const f=fixture();
  const data={...summary,ok:true,preview:'Noch 50 m?'};
  f.answer=reply(data);
  assert.equal((await f.read('preview')).preview,data.preview);
  await assert.rejects(f.read('summary'));
  for(const bad of [{preview:'a'.repeat(57)},{preview:'a'.repeat(56)+'\u00a0'},{preview:'a\u202eb'},
    {preview:'a\ufeff'},{preview:'a\t'},{preview:'a\r'},{preview:'a '},{preview:'a\n'},
    {unread:0},{threads:[thread]},{sender:peer.id}]){
    f.answer=reply({...data,...bad});
    await assert.rejects(f.read('preview'));
  }
  f.answer=reply({...data,preview:null});
  assert.deepEqual(await f.read('preview'),summary);
});
