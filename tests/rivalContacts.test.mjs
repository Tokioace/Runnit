import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { allowedRivalActions, rivalContacts, RivalContactsUnavailable } from '../src/db/rivalContacts.ts';

const id = n => '00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner = id(1), peer = id(2);
const row = {id:peer,name:'Runner',state:'available',version:null};
const reply = (...contacts) => ({data:{ok:true,contacts},status:200,error:null});
function session(sessionId=id(3), userId=owner, sequence=0) {
  const payload = Buffer.from(JSON.stringify({sub:userId, session_id:sessionId})).toString('base64url');
  return {user:{id:userId},access_token:'synthetic.'+payload+'.'+sequence,refresh_token:'fixture',
    expires_at:Math.floor(Date.now()/1000)+3600};
}
function fixture() {
  const screen = new AbortController(), auth = rivalLogin(session());
  const scope = {userId:owner,session:auth.signal,signal:screen.signal};
  const calls = [];
  const f = {active:session(), response:reply(row), calls, auth, screen, scope};
  f.client = {
    auth:{
      getSession:async()=>({data:{session:f.active},error:null}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {data:{user:{id:owner}},error:null};
      },
    },
    rpc(name,args) {
      assert.equal(name,'rival_contacts');
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+f.active.access_token);
        return {abortSignal(signal){
          assert.equal(signal.aborted,false);
          calls.push(args);
          return f.response;
        }};
      }};
    },
  };
  f.run=(action,contact)=>rivalContacts(f.client,scope,action,contact);
  return f;
}

test('a different login for the same account cannot authorize the first contact list',async()=>{
  const f=fixture();
  f.active=session(id(23));
  await assert.rejects(f.run());
  assert.equal(f.calls.length,0);
});

test('real SDK sends one verified bearer, actor and exact peer revision without public lookup',async()=>{
  const active=session();
  const observed=[];
  const request = async (url,init)=>{
    observed.push([new URL(url).pathname,init.method,new Headers(init.headers).get('authorization'),
      init.body && JSON.parse(init.body)]);
    if(init.method==='GET') return Response.json(active.user);
    return Response.json(reply(observed.length===2?row:{...row,state:'outgoing',version:id(4)}).data);
  };
  const client=createClient('https://contacts.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch:request},
  });
  const {scope}=fixture();
  const [available]=await rivalContacts(client,scope);
  const [outgoing]=await rivalContacts(client,scope,'request',available);
  assert.equal(outgoing.state,'outgoing');
  const bearer='Bearer '+active.access_token;
  const verify=['/auth/v1/user','GET',bearer,undefined];
  const rpc=(action,target)=>['/rest/v1/rpc/rival_contacts','POST',bearer,
    {p_user_id:owner,p_action:action,p_peer_id:target,p_version:null}];
  assert.deepEqual(observed,[verify,rpc('list',null),verify,rpc('request',peer)]);
});

test('each transition requires the last listed entry and a new confirmed revision',async()=>{
  const transitions={
    available:{request:'outgoing',block:'blocked'}, outgoing:{remove:'available',block:'blocked'},
    incoming:{accept:'accepted',decline:'available',block:'blocked'}, accepted:{remove:'available',block:'blocked'},
    blocked:{unblock:'available'},
  };
  for (const [state,allowed] of Object.entries(transitions)) {
    assert.deepEqual([...allowedRivalActions(state)].sort(),Object.keys(allowed).sort());
    for(const [action,next] of Object.entries(allowed)) {
      const f=fixture();
      f.response=reply({...row,state,version:id(4)});
      const [contact]=await f.run();
      assert.ok(Object.isFrozen(contact));
      await assert.rejects(f.run(action,{...contact}));
      await assert.rejects(f.run('search',contact));
      f.active=session(id(3),owner,1); // ordinary token refresh, same login
      f.response=reply({...row,state:next,version:id(5)});
      const [updated]=await f.run(action,contact);
      assert.equal(updated.state,next);
      assert.deepEqual(f.calls[1],{p_user_id:owner,p_action:action,p_peer_id:peer,p_version:id(4)});
      await assert.rejects(f.run(action,contact));
      assert.equal(f.calls.length,2);
    }
  }
});

test('missing, replaced or expired logins and retired screens cannot dispatch a mutation',async()=>{
  for (const change of ['empty','expired','foreign','replaced','rotated','wrong proof','logout','unmount']) {
    const f=fixture();
    const [available]=await f.run();
    f.client.auth.getUser=async()=>{
      if(change==='empty') f.active=null;
      if(change==='expired') f.active.expires_at=0;
      if(change==='foreign') f.active=session(id(9),peer);
      if(change==='replaced') f.active=session(id(9));
      if(change==='rotated') f.active=session(id(3),owner,2);
      if(change==='logout') f.auth.abort();
      if(change==='unmount') f.screen.abort();
      return {data:{user:{id:change==='wrong proof'?peer:owner}},error:null};
    };
    await assert.rejects(f.run('request',available));
    assert.equal(f.calls.length,1,change);
  }
  const f=fixture();
  const [available]=await f.run();
  f.active=session(id(8));
  await assert.rejects(f.run('request',available));
  assert.equal(f.calls.length,1);
});

test('lost, stale, inconsistent and overlapping replies never retry or reuse the prior action',async()=>{
  for (const result of [{status:503,error:null,data:null},{status:200,error:null,data:{ok:false,contacts:[]}},
    reply(),reply({...row,state:'accepted',version:id(5)}),reply({...row,state:'outgoing',version:id(4)}),null]) {
    const f=fixture();
    f.response=reply({...row,version:id(4)});
    const [contact]=await f.run();
    const pending=Promise.withResolvers();
    f.response=pending.promise;
    const mutation=f.run('request',contact);
    await assert.rejects(f.run('request',contact));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.calls.length,2);
    if(result) pending.resolve(result);
    else pending.reject(new Error('private details'));
    await assert.rejects(mutation,/Bitte lade die Liste erneut/);
    await assert.rejects(f.run('request',contact));
    assert.equal(f.calls.length,2);
    f.response=reply();
    assert.deepEqual(await f.run(),[]);
    assert.equal(f.calls.at(-1).p_action,'list');
  }
});

test('expired screen and replaced session suppress late contacts even when transport ignores abort',async()=>{
  for(const retire of ['session','screen','login']){
    const f=fixture();
    const pending=Promise.withResolvers();
    f.response=pending.promise;
    const loading=f.run();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.calls.length,1);
    if(retire==='session') f.auth.abort();
    if(retire==='screen') f.screen.abort();
    if(retire==='login') f.active=session(id(9));
    pending.resolve(reply(row));
    await assert.rejects(loading);
  }
});

test('malformed, duplicate, self or excessive fields cannot become actionable contacts',async()=>{
  const f=fixture();
  for(const response of [reply(row,row),reply({...row,id:owner}),reply({...row,name:23}),reply({...row,state:'incoming'}),reply({...row,version:'stale'}),
    reply({...row,state:'constructor'}),reply({...row,email:'unexpected'}),reply(null),
    {data:{...reply(row).data,extra:true},status:200,error:null}]){
    f.response=response;
    await assert.rejects(f.run());
  }
  f.response={status:404,data:null,error:{code:'PGRST202',
    message:'Could not find the function public.rival_contacts(p_action, p_peer_id, p_user_id, p_version) in the schema cache'}};
  await assert.rejects(f.run(),RivalContactsUnavailable);
  f.response.error.message='unrelated';
  await assert.rejects(f.run(),err=>!(err instanceof RivalContactsUnavailable));
});

test('SDK lock race cannot redirect a verified action to a replacement bearer or publish its result',async()=>{
  const original=session(), replacement=session(id(8),id(9));
  let active=original;
  const headers=[];
  const request = async (url,init)=>{
    if(init.method==='GET') return Response.json(original.user);
    headers.push(new Headers(init.headers).get('authorization'));
    return Response.json(reply(headers.length===1 ? row : {...row,state:'outgoing',version:id(4)}).data);
  };
  const client=createClient('https://contacts.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch:request},
  });
  const {scope}=fixture();
  const [available]=await rivalContacts(client,scope);
  const rpc=client.rpc.bind(client);
  client.rpc=(...args)=>{
    // Another tab swaps storage between final verification and the SDK's
    // own getAccessToken. The old operation must never act as that user.
    active=replacement;
    return rpc(...args);
  };
  await assert.rejects(rivalContacts(client,scope,'request',available));
  assert.deepEqual(headers,['Bearer '+original.access_token,'Bearer '+original.access_token]);
});

test('a malformed display name cannot lock out another runner or the contact stop',async()=>{
  for (const name of ['private@example.invalid','A'.repeat(25),'\u00a0OldName','a\u009fb','\u202eName','']) {
    const f=fixture();
    const other={...row,id:id(8),name:'AeroPilot'};
    f.response=reply({...row,name},other);
    const [first,second]=await f.run();
    assert.equal(first.name,'Runner');
    assert.equal(second.name,'AeroPilot');
    f.response=reply({...row,name,state:'blocked',version:id(5)},other);
    assert.equal((await f.run('block',first))[0].state,'blocked');
  }
});
