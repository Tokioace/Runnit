import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { createAuthSessionLifetime } from '../src/lib/authSessionLifetime.ts';
import { isDeletionConfirmation, parseDeletionRequest } from '../src/lib/accountDeletionRequest.ts';
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
test('destructive request requires explicit confirmation',()=>{
 assert.equal(isDeletionConfirmation('LÖSCHEN'),true);
 for (const value of ['', 'löschen', 'JA', 'DELETE']) assert.equal(isDeletionConfirmation(value),false);
});
test('only server acknowledgement with a valid timestamp is recognized',()=>{
 assert.deepEqual(parseDeletionRequest({requested_at:'2026-11-25T12:00:00Z',email:'private'}),{requested_at:'2026-11-25T12:00:00Z'});
 assert.equal(parseDeletionRequest(null),null);assert.equal(parseDeletionRequest({requested_at:'invalid'}),null);
});
test('release gate hides unfinished feature; no direct admin deletion from browser',()=>{
 const panel=read('src/components/profile/AccountDetailsPanel.tsx');
 const db=read('src/db/accountDeletionRequest.ts');
 assert.match(panel,/VITE_ACCOUNT_DELETION_REQUESTS_ENABLED === 'true'/);
 assert.match(db,/data.user\?\.id !== userId/);
 assert.match(panel,/<AccountDeletionPanel key=\{raceSessionKey\(user\)\} userId=\{user.id\} session=\{user.sessionSignal\}/);
 assert.match(db,/await readAccountDeletionRequest\(userId, session, signal\)/);
 assert.doesNotMatch(db,/service_role|auth\.admin|deleteUser/);
});


test('deletion reads and writes reuse deadline and retire transport on panel cleanup',()=>{
 const db=read('src/db/accountDeletionRequest.ts'),panel=read('src/components/profile/AccountDeletionPanel.tsx');
 assert.match(db,/withRequestDeadline\(async request/);
 assert.equal((db.match(/\.setHeader\('Authorization', bearer\)\.abortSignal\(requestSignal\)/g)||[]).length,2);
 assert.match(panel,/controller\.abort\(\)/);
 assert.match(panel,/requestAccountDeletion\(userId, confirmation, session, controller\.signal\)/);
 assert.match(panel,/readAccountDeletionRequest\(userId, session, controller\.signal\)/);
});

// Exercise the real PostgREST builder and deadline. Replace only the singleton
// client so neither Auth nor the transport can reach an external service.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (context.parentURL?.endsWith('/db/accountDeletionRequest.ts') && name.startsWith('../lib/'))
      name += '.ts';
    return next(name, context);
  },
  load(url, context, next) {
    if (url.endsWith('/lib/supabaseClient.ts'))
      return {format:'module', shortCircuit:true, source:'export const supabase = {}'};
    return next(url, context);
  },
});
const { supabase } = await import('../src/lib/supabaseClient.ts');
const { requestAccountDeletion, readAccountDeletionRequest } = await import('../src/db/accountDeletionRequest.ts');
hooks.deregister();

const owner = '00000000-0000-4000-8000-000000000011';
const requested_at = '2026-12-17T09:30:00Z';
const row = { user_id:owner, requested_at };

function login(number=1, revision=0) {
  const session_id = '00000000-0000-4000-8000-00000000000'+number;
  const claims = Buffer.from(JSON.stringify({sub:owner,session_id})).toString('base64url');
  return {user:{id:owner},access_token:'synthetic.'+claims+'.'+revision,expires_at:Math.floor(Date.now()/1000)+3600};
}

function fixture(insert, read = () => Response.json([row])) {
  const calls = [];
  const client = createClient('https://runnit-preview.invalid', 'offline', {
    auth:{ persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
    global:{fetch:async (url, init) => {
      const {pathname,searchParams} = new URL(url);
      calls.push({path:pathname, query:Object.fromEntries(searchParams), method:init.method,
        authorization:new Headers(init.headers).get('authorization'),
        body:init.body && JSON.parse(init.body), signal:init.signal});
      return init.method === 'POST' ? insert() : read();
    }},
  });
  const auth = createAuthSessionLifetime();
  const state = {calls,user:owner,active:login(),verified:[],auth,session:auth.update(login())};
  supabase.from = client.from.bind(client);
  supabase.auth = {
    getSession:async () => ({data:{session:state.active},error:null}),
    getUser:async token => {
      state.verified.push(token);
      state.onVerify?.();
      return {data:{user:{id:state.user}},error:null};
    },
  };
  state.send = (signal=new AbortController().signal) => requestAccountDeletion(owner,'LÖSCHEN',state.session,signal);
  state.read = () => readAccountDeletionRequest(owner,state.session,new AbortController().signal);
  return state;
}
const methods = state => state.calls.map(call=>call.method);

test('one insert, then only the verified owner row confirms success after duplicate, gateway error or disconnect',async()=>{
  for (const insert of [
    () => new Response(null,{status:201}),
    () => Response.json({code:'23505'},{status:409}),
    () => Response.json({message:'gateway'},{status:503}),
    () => { throw Error('offline'); },
  ]) {
    const state = fixture(insert);
    assert.deepEqual(await state.send(),{requested_at});
    assert.deepEqual(methods(state),['POST','GET']);
    const [post,get] = state.calls;
    assert.equal(post.path,'/rest/v1/account_deletion_requests');
    assert.equal(get.path,post.path);
    assert.deepEqual(post.body,{user_id:owner});
    assert.deepEqual(get.query,{select:'user_id,requested_at',user_id:'eq.'+owner});
  }
});

test('timed out insert retires only its own signal and reads once, even if a late response arrives',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const late = Promise.withResolvers();
  const state = fixture(()=>late.promise);
  const pending = state.send();
  await setImmediate();
  assert.deepEqual(methods(state),['POST']);
  t.mock.timers.tick(15000);
  assert.deepEqual(await pending,{requested_at});
  assert.equal(state.calls[0].signal.aborted,true);
  assert.equal(state.calls[1].signal.aborted,false);
  late.resolve(new Response(null,{status:201}));
  await setImmediate();
  assert.deepEqual(methods(state),['POST','GET']);
});

test('failed, missing, malformed, duplicate or wrong-owner rows never confirm the request',async()=>{
  for (const read of [
    () => Response.json({message:'offline'},{status:503}),
    () => new Response(null,{status:204}),
    ...[[],null,[{...row,requested_at:'bad'}],[row,row],[{...row,user_id:'someone-else'}]].map(data=>()=>Response.json(data)),
  ]) {
    const state = fixture(()=>new Response(null,{status:201}),read);
    await assert.rejects(state.send());
    assert.deepEqual(methods(state),['POST','GET']);
  }
  const empty = fixture(null,()=>Response.json([]));
  assert.equal(await empty.read(),null);
});

test('a different account, missing confirmation or closing the panel prevents further requests',async()=>{
  const state = fixture(()=>{ state.user = 'other'; return new Response(null,{status:503}); });
  await assert.rejects(requestAccountDeletion(owner,'JA',state.session,new AbortController().signal));
  await assert.rejects(state.send(AbortSignal.abort()));
  assert.deepEqual(methods(state),[]);
  await assert.rejects(state.send(),/Account mismatch/);
  await assert.rejects(state.send(),/Account mismatch/);
  assert.deepEqual(methods(state),['POST']);
  const controller = new AbortController();
  const blocked = fixture(()=>new Promise(()=>{}));
  const pending = blocked.send(controller.signal);
  await setImmediate();
  controller.abort();
  await assert.rejects(pending,/aborted/);
  assert.equal(blocked.calls[0].signal.aborted,true);
  assert.deepEqual(methods(blocked),['POST']);
});

test('the first deletion read and insert reject another login to the same account, expired or unknown sessions',async()=>{
  for (const active of [login(2), {...login(),expires_at:1}, null, {...login(),access_token:'malformed'}]) {
    const state = fixture(null);
    state.active = active;
    await assert.rejects(state.read(),/Account mismatch/);
    await assert.rejects(state.send(),/Account mismatch/);
    assert.deepEqual(state.verified,[]);
    assert.deepEqual(methods(state),[]);
  }
});

test('same-owner login changes during verification, write or status response cannot authorize the next step',async()=>{
  const verifying = fixture(null);
  verifying.onVerify = () => { verifying.active = login(2); };
  await assert.rejects(verifying.send(),/Account mismatch/);
  assert.deepEqual(methods(verifying),[]);
  const writing = fixture(()=>{ writing.active = login(2); return new Response(null,{status:201}); });
  await assert.rejects(writing.send(),/Account mismatch/);
  assert.deepEqual(methods(writing),['POST']);
  const reading = fixture(null,()=>{ reading.active = login(2); return Response.json([row]); });
  await assert.rejects(reading.read(),/Account mismatch/);
  assert.deepEqual(methods(reading),['GET']);
});

test('the SDK sends the bearer verified for each query, including a refresh within one login',async()=>{
  const state = fixture(()=>{
    state.active = login(1,1);
    assert.equal(state.auth.update(state.active),state.session);
    return new Response(null,{status:201});
  });
  assert.deepEqual(await state.send(),{requested_at});
  assert.deepEqual(state.verified,[login().access_token,login(1,1).access_token]);
  assert.deepEqual(state.calls.map(call=>call.authorization),state.verified.map(token=>'Bearer '+token));
  assert.deepEqual(methods(state),['POST','GET']);
});

test('retiring the login aborts a pending insert and forbids readback even if the SDK ignores abort',async()=>{
  const late = Promise.withResolvers();
  const state = fixture(()=>late.promise);
  const pending = state.send();
  await setImmediate();
  state.auth.update(login(2));
  await assert.rejects(pending,/aborted/);
  assert.equal(state.calls[0].signal.aborted,true);
  late.resolve(new Response(null,{status:201}));
  await setImmediate();
  assert.deepEqual(methods(state),['POST']);
});

test('late verification after a deadline cannot start a write or its readback',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const state = fixture(null);
  const late = Promise.withResolvers();
  supabase.auth.getUser = ()=>late.promise;
  const pending = state.send();
  await setImmediate();
  t.mock.timers.tick(15000);
  await assert.rejects(pending,/deadline/);
  late.resolve({data:{user:{id:owner}},error:null});
  await setImmediate();
  assert.deepEqual(methods(state),[]);
});
