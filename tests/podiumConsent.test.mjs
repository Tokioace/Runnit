import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import { pendingConsentWrite } from '../src/lib/rankingPrivacy.ts';
import { devicePodiumLook, requestPodiumLook } from '../src/db/podiumConsent.ts';
import { encodePodiumLook, podiumEnabled } from '../src/db/sprintPages.ts';
import { preferenceKey, teamLook } from '../src/street/motion/settings.ts';

const userId='00000000-0000-4000-8000-000000000001';
const look={...teamLook(1,false),face:8,hair:9};
const snapshot=encodePodiumLook(look);
const share={action:'share',look};
const response=value=>({status:200,error:null,data:{look:value}});
function login(last=2) {
  const claims={sub:userId,session_id:userId.slice(0,-1)+last};
  return {user:{id:userId},expires_at:Date.now()/1000+3600,
    access_token:'fixture.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture'};
}

function fixture(t) {
  const active=login(),auth=rivalLogin(active),screen=new AbortController();
  const scope={userId,session:auth.signal,screen:screen.signal,assertCurrent:()=>{}};
  const f={active,auth,scope,screen,calls:[],stored:look,reply:response(null)};
  const saved=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>{
    assert.equal(key,preferenceKey(userId,'runner'));
    return JSON.stringify(f.stored);
  }}});
  t.after(()=>{
    if(saved)Object.defineProperty(globalThis,'localStorage',saved);
    else delete globalThis.localStorage;
  });
  const client={
    auth:{
      getSession:async()=>({data:{session:f.active},error:null}),
      getUser:async token=>{
        assert.equal(token,active.access_token);
        return {data:{user:active.user},error:null};
      },
    },
    rpc(name,args){
      assert.equal(name,'runnit_podium_look');
      f.calls.push(args);
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+active.access_token);
        return {abortSignal:signal=>{assert.equal(signal.aborted,false);return f.reply;}};
      }};
    },
  };
  f.send=command=>requestPodiumLook(client,scope,command);
  return f;
}

test('the optional control is mounted only after a positive, settled results consent',()=>{
  assert.equal(podiumEnabled,false);
  const form=readFileSync(new URL('../src/screens/ProfileScreen.tsx',import.meta.url),'utf8');
  assert.match(form,/podiumEnabled && optedIn===true && !pending && !consentError && auth\.user\?\.sessionSignal && !auth\.user\.sessionSignal\.aborted &&\s*<PodiumConsent/);
});

test('the owner can publish only the exact saved snapshot, and revoke it even without local storage',async t=>{
  const f=fixture(t);
  assert.equal(await f.send({action:'read'}),undefined);
  assert.deepEqual(devicePodiumLook(userId),look);
  f.reply=response(snapshot);
  assert.deepEqual(await f.send(share),look);
  f.stored=null;
  assert.deepEqual(await f.send({action:'read'}),look);
  f.reply=response(null);
  assert.equal(await f.send({action:'remove'}),undefined);
  assert.deepEqual(f.calls,['read','share','read','remove'].map(p_action=>({
    p_user_id:userId,p_action,p_look:p_action==='share'?snapshot:null,
  })));
});

test('no automatic default, partial record, stale selection or new login may authorize a share',async t=>{
  const f=fixture(t);
  for (const invalid of [null,{face:1},{...look,hair:-1},{...look,name:'private'}]) {
    f.stored=invalid;
    assert.equal(devicePodiumLook(userId),undefined);
    await assert.rejects(f.send(share));
  }
  f.stored={...look,face:2};
  await assert.rejects(f.send(share));
  f.stored=look;
  f.active=login(3);
  await assert.rejects(f.send(share));
  assert.deepEqual(f.calls,[]);
});

test('a missing, malformed or different server snapshot cannot confirm a change or trigger a retry',async t=>{
  const f=fixture(t);
  for(const reply of [response(null),response([0]),response(encodePodiumLook(teamLook(0,false))),
    {...response(snapshot),status:500},{...response(snapshot),data:{look:snapshot,other:true}}]){
    f.reply=reply;
    await assert.rejects(f.send(share));
  }
  f.reply=response(snapshot);
  await assert.rejects(f.send({action:'remove'}));
  assert.deepEqual(f.calls.map(c=>c.p_action),['share','share','share','share','share','remove']);
});

test('a suspended screen or retired login prevents dispatch during identity verification',async t=>{
  const f=fixture(t);
  let visible=true;
  f.scope.assertCurrent=()=>{if(!visible)throw Error('suspended');};
  const request=f.send(share);
  visible=false;
  await assert.rejects(request);
  visible=true;
  const read=f.send({action:'read'});
  f.auth.abort();
  await assert.rejects(read);
  assert.deepEqual(f.calls,[]);
});

test('closing the form retires a late reply while keeping the consent lock through settlement',async t=>{
  const f=fixture(t);
  const hold=Promise.withResolvers();
  f.reply=hold.promise;
  const attempt=f.send(share);
  await new Promise(resolve=>setImmediate(resolve));
  f.screen.abort();
  assert.ok(pendingConsentWrite(f.scope.session));
  await assert.rejects(f.send(share));
  hold.resolve(response(snapshot));
  await assert.rejects(attempt);
  assert.equal(f.calls.length,1);
  assert.equal(pendingConsentWrite(f.scope.session),undefined);
});
