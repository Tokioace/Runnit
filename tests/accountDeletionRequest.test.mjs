import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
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
 assert.match(db,/await readAccountDeletionRequest\(userId, signal\)/);
 assert.doesNotMatch(db,/service_role|auth\.admin|deleteUser/);
});


test('deletion reads and writes reuse deadline and retire transport on panel cleanup',()=>{
 const db=read('src/db/accountDeletionRequest.ts'),panel=read('src/components/profile/AccountDeletionPanel.tsx');
 assert.equal((db.match(/withRequestDeadline\(/g)||[]).length,3);
 assert.match(db,/\.eq\('user_id', userId\)\.abortSignal\(requestSignal\)/);
 assert.match(db,/\.insert\(\{ user_id: userId \}\)\.abortSignal\(requestSignal\)/);
 assert.match(panel,/controller\.abort\(\)/);
 assert.match(panel,/requestAccountDeletion\(userId, confirmation, controller\.signal\)/);
 assert.match(panel,/readAccountDeletionRequest\(userId, controller\.signal\)/);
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

function fixture(insert, read = () => Response.json([row])) {
  const calls = [];
  const client = createClient('https://runnit-preview.invalid', 'offline', {
    auth:{ persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
    global:{fetch:async (url, init) => {
      const {pathname,searchParams} = new URL(url);
      calls.push({path:pathname, query:Object.fromEntries(searchParams), method:init.method,
        body:init.body && JSON.parse(init.body), signal:init.signal});
      return init.method === 'POST' ? insert() : read();
    }},
  });
  const state = {calls, user:owner};
  supabase.from = client.from.bind(client);
  supabase.auth = {getUser:async () => ({data:{user:{id:state.user}},error:null})};
  return state;
}
const send = signal => requestAccountDeletion(owner,'LÖSCHEN',signal);
const methods = state => state.calls.map(call=>call.method);

test('one insert, then only the verified owner row confirms success after duplicate, gateway error or disconnect',async()=>{
  for (const insert of [
    () => new Response(null,{status:201}),
    () => Response.json({code:'23505'},{status:409}),
    () => Response.json({message:'gateway'},{status:503}),
    () => { throw Error('offline'); },
  ]) {
    const state = fixture(insert);
    assert.deepEqual(await send(),{requested_at});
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
  const pending = send();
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
    await assert.rejects(send());
    assert.deepEqual(methods(state),['POST','GET']);
  }
  fixture(null,()=>Response.json([]));
  assert.equal(await readAccountDeletionRequest(owner),null);
});

test('a different account, missing confirmation or closing the panel prevents further requests',async()=>{
  const state = fixture(()=>{ state.user = 'other'; return new Response(null,{status:503}); });
  await assert.rejects(requestAccountDeletion(owner,'JA'));
  await assert.rejects(send(AbortSignal.abort()));
  assert.deepEqual(methods(state),[]);
  await assert.rejects(send(),/Account mismatch/);
  await assert.rejects(send(),/Account mismatch/);
  assert.deepEqual(methods(state),['POST']);
  const controller = new AbortController();
  const blocked = fixture(()=>new Promise(()=>{}));
  const pending = send(controller.signal);
  await setImmediate();
  controller.abort();
  await assert.rejects(pending,/aborted/);
  assert.equal(blocked.calls[0].signal.aborted,true);
  assert.deepEqual(methods(blocked),['POST']);
});
