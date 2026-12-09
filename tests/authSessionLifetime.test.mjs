import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
const owner='00000000-0000-4000-8000-000000000051';
const other='00000000-0000-4000-8000-000000000053';
const s1='10000000-0000-4000-8000-000000000051';
const s2='10000000-0000-4000-8000-000000000052';
const session=(sid=s1,sub=owner,iat=1)=>({user:{id:sub},access_token:'e30.'+Buffer.from(JSON.stringify({sub,session_id:sid,iat})).toString('base64url')+'.sig'});
test('session scope survives token refresh but retires on a different session for the same owner',()=>{
 const guard=createAuthSessionLifetime();
 const first=guard.update(session()); assert.ok(first);assert.equal(first.aborted,false);
 assert.strictEqual(guard.update(session(s1,owner,2)),first);
 const next=guard.update(session(s2));assert.notStrictEqual(next,first);assert.equal(first.aborted,true);
 assert.equal(next.aborted,false);
 const third=guard.update(session(s1));assert.notStrictEqual(third,first);assert.equal(next.aborted,true);
 guard.close();assert.equal(third.aborted,true);assert.equal(guard.update(session()),undefined);
});
test('logout, different owner and malformed claims retire a previously valid session',()=>{
 for(const bad of [null,undefined,{user:{id:owner},access_token:'bad'},
  session('not-a-uuid'),{...session(),user:{id:other}},
  {user:{id:owner},access_token:'e30.bnVsbA.sig'}]){
  const guard=createAuthSessionLifetime();const first=guard.update(session());
  assert.equal(guard.update(bad),undefined);assert.equal(first.aborted,true);
  assert.notStrictEqual(guard.update(session()),first);guard.close();
 }
 const guard=createAuthSessionLifetime();const first=guard.update(session());
 const next=guard.update(session(s1,other));assert.equal(first.aborted,true);assert.equal(next.aborted,false);guard.close();
});
