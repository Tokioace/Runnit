import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { rivalReportingAvailable, reportRivalMessage } from '../src/db/rivalReporting.ts';

const id = n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1), peer={id:id(2),name:'Runner',state:'accepted',version:id(3)};
const message={id:71,sender_id:peer.id,client_id:id(4),text:'Private message',sent_at:'2026-12-14T00:00:00.000Z'};
const success={status:200,error:null,data:true};
const missing={status:404,data:null,error:{code:'PGRST202',message:'private detail'}};
function login(sessionId=id(5),userId=owner,refresh=0) {
  const payload=Buffer.from(JSON.stringify({sub:userId,session_id:sessionId})).toString('base64url');
  return {user:{id:userId},access_token:'synthetic.'+payload+'.'+refresh,refresh_token:'fixture',
    expires_at:Math.floor(Date.now()/1000)+3600};
}

function fixture() {
  const auth=rivalLogin(login()),screen=new AbortController();
  const scope={userId:owner,session:auth.signal,signal:screen.signal};
  const f={auth,screen,scope,active:login(),calls:[],response:success};
  f.client={
    auth:{
      getSession:async()=>({error:null,data:{session:f.active}}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {error:null,data:{user:{id:owner}}};
      },
    },
    rpc(name,args){
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+f.active.access_token);
        return {abortSignal(signal){
          assert.equal(signal.aborted,false);
          f.calls.push({name,args,signal});
          return f.response;
        }};
      }};
    },
  };
  f.probe=()=>rivalReportingAvailable(f.client,scope);
  f.report=(target=peer,row=message,reason='spam')=>reportRivalMessage(f.client,scope,target,row,reason);
  return f;
}

test('a different login for the same account cannot authorize the first moderation check',async()=>{
  const f=fixture();
  f.active=login(id(23));
  await assert.rejects(f.probe());
  assert.equal(f.calls.length,0);
});

test('the real SDK posts only the foreign sender, revision, client UUID and reason with the verified bearer',async()=>{
  const {scope,active}=fixture(),seen=[];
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
    seen.push([endpoint.pathname,JSON.parse(init.body)]);
    return Response.json(true);
  };
  const client=createClient('https://rivals.invalid','synthetic',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch:request},
  });
  assert.equal(await rivalReportingAvailable(client,scope),true);
  const row={...message},target={...peer};
  const pending=reportRivalMessage(client,scope,target,row,'threat');
  row.client_id=id(9);
  target.version=id(10);
  assert.equal(await pending,true);
  assert.deepEqual(seen,['verified',['/rest/v1/rpc/rival_reporting_available',{}],
    'verified',['/rest/v1/rpc/report_rival_message',{
      p_rival_id:peer.id,p_revision:peer.version,p_message_id:message.client_id,p_reason:'threat',
    }]]);
});

test('capability is affirmative, bound to this login and revoked on unsuccessful refresh',async()=>{
  const f=fixture();
  await assert.rejects(f.report());
  assert.equal(f.calls.length,0);
  for(const response of [missing,{...success,data:false},{...success,data:1},{...success,data:'true'},{...success,status:401}]){
    f.response=success;
    assert.equal(await f.probe(),true);
    f.response=response;
    if(response===missing || response.data===false) assert.equal(await f.probe(),false);
    else await assert.rejects(f.probe());
    await assert.rejects(f.report());
  }
  assert.ok(f.calls.every(call=>call.name==='rival_reporting_available'));
  f.response=success;
  await f.probe();
  for(const scope of [{...f.scope,session:new AbortController().signal},{...f.scope,userId:id(8)}])
    await assert.rejects(reportRivalMessage(f.client,scope,peer,message,'spam'));
  await assert.rejects(reportRivalMessage(fixture().client,f.scope,peer,message,'spam'));
});

test('cannot report self, third parties, unaccepted contacts, invalid UUIDs or arbitrary reasons',async()=>{
  const f=fixture();
  await f.probe();
  for(const patch of [{id:owner},{id:'wrong'},{version:null},{version:id(9).replace('4000','1000')},
    ...['blocked','outgoing','incoming','available'].map(state=>({state}))])
    await assert.rejects(f.report({...peer,...patch},{...message,sender_id:patch.id??peer.id}));
  for(const patch of [{sender_id:owner},{sender_id:id(9)},{client_id:message.id},{client_id:id(9).replace('8000','7000')}])
    await assert.rejects(f.report(peer,{...message,...patch}));
  for(const reason of [null,'reason','spam ','Threat','__proto__',{},['spam']])
    await assert.rejects(f.report(peer,message,reason));
  assert.equal(f.calls.length,1);
  for(const reason of ['spam','abuse','threat','other']){
    const check=fixture();
    await check.probe();
    assert.equal(await check.report(peer,message,reason),true);
    assert.equal(check.calls[1].args.p_reason,reason);
  }
});

test('auth changes before dispatch cannot redirect reports, token refresh between calls is supported',async()=>{
  for(const change of ['screen','logout','expired','foreign','replaced','rotated','proof']){
    const f=fixture();
    await f.probe();
    f.client.auth.getUser=async()=>{
      if(change==='screen') f.screen.abort();
      if(change==='logout') f.auth.abort();
      if(change==='expired') f.active.expires_at=0;
      if(change==='foreign') f.active=login(id(7),id(9));
      if(change==='replaced') f.active=login(id(7));
      if(change==='rotated') f.active=login(id(5),owner,1);
      return {error:null,data:{user:{id:change==='proof'?id(9):owner}}};
    };
    await assert.rejects(f.report(),/Meldestatus nicht bestätigt/);
    assert.equal(f.calls.length,1,change);
  }
  const f=fixture();
  await f.probe();
  f.active=login(id(5),owner,1);
  assert.equal(await f.report(),true);
});

test('one report per tap, no automatic replay and no acknowledgement after a late account or screen change',async()=>{
  for(const change of ['logout','screen','login','lost']){
    const f=fixture(),gate=Promise.withResolvers();
    await f.probe();
    f.response=gate.promise;
    const pending=f.report();
    await assert.rejects(f.report());
    await new Promise(resolve=>setImmediate(resolve));
    if(change==='login') f.active=login(id(8));
    if(change==='logout') f.auth.abort();
    if(change==='screen') f.screen.abort();
    if(change==='logout' || change==='screen') assert.ok(f.calls[1].signal.aborted);
    if(change==='lost') gate.reject(new Error('private detail'));
    else gate.resolve(success);
    await assert.rejects(pending,e=>e.message==='Meldestatus nicht bestätigt.');
    assert.equal(f.calls.length,2);
  }
});

test('report accepts only explicit booleans and conceals database failures',async()=>{
  const f=fixture();
  await f.probe();
  for(const response of [missing,{...success,data:{ok:true}},{...success,data:1},
    {...success,data:'true'},{...success,error:{message:'private detail'}},{...success,status:201}]){
    f.response=response;
    await assert.rejects(f.report(),e=>e.message==='Meldestatus nicht bestätigt.');
  }
  f.response={...success,data:false};
  assert.equal(await f.report(),false);
});
