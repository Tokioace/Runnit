import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAccountMutationGuard,confirmMutationIdentity} from '../src/lib/accountMutationGuard.ts';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('account mutation guard rejects guest and other identities',()=>{
 const g=createAccountMutationGuard();
 assert.throws(()=>g.begin(null));g.setAccount('A');assert.throws(()=>g.begin('B'));
 const check=g.begin('A');g.setAccount('A');assert.doesNotThrow(check);
 g.setAccount('B');assert.throws(check);
});
test('logout and same-account relogin still invalidate a pending mutation',()=>{
 const g=createAccountMutationGuard();g.setAccount('A');const check=g.begin('A');
 g.setAccount(null);g.setAccount('A');assert.throws(check);assert.doesNotThrow(g.begin('A'));
});
test('identity preflight refuses stale UI before a write can begin',async()=>{
 const g=createAccountMutationGuard();g.setAccount('A');
 const check=g.begin('A');let release;
 const pending=confirmMutationIdentity('A',check,()=>new Promise(r=>{release=r;}));
 g.setAccount('B');release('A');await assert.rejects(pending);
 const b=g.begin('B');await assert.rejects(confirmMutationIdentity('B',b,async()=> 'A'));
 await assert.rejects(confirmMutationIdentity('B',b,async()=>null));
 await confirmMutationIdentity('B',b,async()=> 'B');
});
test('profile account switch remounts draft, history and password form state',()=>{
 const app=read('src/App.tsx'),screen=read('src/screens/ProfileScreen.tsx');
 assert.match(app,/<ProfileScreen key=\{auth\.user\?\.id \?\? 'guest'\} auth=\{auth\}/);
 assert.doesNotMatch(screen,/useSupabaseUser\(\)/);
 assert.match(screen,/const assertCurrent = beginAccountMutation\(\);\s*await confirmMutationIdentity\(user\.id, assertCurrent, async \(\) => \{\s*const \{ data, error \} = await supabase.auth.getUser\(\);\s*return error \? null : data.user\?\.id \?\? null;\s*\}\);\s*assertCurrent\(\);\s*const \{ data, error: saveError \} = await supabase.auth.updateUser/);
 assert.match(screen,/assertCurrent\(\);\s*if \(saveError \|\| data.user\?\.id !== user.id\)/);
 assert.match(screen,/assertCurrent\(\);\s*if \(updateError \|\| data\?\.leaderboard_opt_in !== next\)/);
});
test('password and name mutations verify identity before write and returned identity afterward',()=>{
 const hook=read('src/hooks/useSupabaseUser.ts');
 for(const [start,end] of [['const changePassword','const updateDisplayName'],['const updateDisplayName','const signOut']]){
  const block=hook.slice(hook.indexOf(start),hook.indexOf(end));
  assert.match(block,/confirmMutationIdentity\(user\?\.id \?\? null, assertCurrent/);
  assert.match(block,/assertCurrent\(\);\s*const \{ data, error \} = await supabase.auth.updateUser/);
  assert.match(block,/assertCurrent\(\);\s*if \(error\) throw error/);
  assert.match(block,/data.user(?:\?|)\.id !== user\?\.id/);
 }
});

test('auth mutations share the server identity reader without caching identity',()=>{
 const hook=read('src/hooks/useSupabaseUser.ts');
 assert.match(hook,/async function readAuthenticatedUserId\(\): Promise<string \| null> \{\s*const \{ data, error \} = await supabase.auth.getUser\(\);\s*return error \? null : data.user\?\.id \?\? null;/);
 assert.equal(hook.split('confirmMutationIdentity(user?.id ?? null, assertCurrent, readAuthenticatedUserId)').length-1,2);
});


test('account panel serializes password, name and logout actions and retires old form replies',async()=>{
 const src=read('src/components/profile/AccountDetailsPanel.tsx');
 const begin=src.slice(src.indexOf('const beginAction ='),src.indexOf('const [draftName,'));
 const rest=src.slice(src.indexOf('const save = async'),src.indexOf('const busy ='));
 const body=(begin+rest).replaceAll('event: FormEvent<HTMLFormElement>','event');
 for(const kind of ['password','name','logout']){
  for(const outcome of ['success','failure','retired-success','retired-failure','reopened']){
   let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
   const lifetime={current:createMeasurementLifetime()},submitting={current:false};
   lifetime.current.open();
   const calls=[],updates=[];
   const setter=name=>value=>updates.push([name,value]);
   const action=name=>(...args)=>{calls.push([name,...args]);return promise;};
   const api=new Function('lifetime','submitting','passwordPending','newPassword','confirmPassword',
    'setPasswordError','setPasswordMessage','setPasswordPending','changePassword','setNewPassword','setConfirmPassword','setPasswordEditing',
    'pending','confirmLogout','draftName','getAccountDisplayNameError','setError','setPending','setMessage','updateDisplayName','setEditing','signOut',
    body+'\nreturn {savePassword,save,logout};')(
     lifetime,submitting,false,'synthetic-password','synthetic-password',
     setter('passwordError'),setter('passwordMessage'),setter('passwordPending'),action('password'),setter('newPassword'),setter('confirmPassword'),setter('passwordEditing'),
     false,true,'Runner',()=>null,setter('error'),setter('pending'),setter('message'),action('name'),setter('editing'),action('logout'));
   const event={preventDefault(){}};
   const first=kind==='password'?api.savePassword(event):kind==='name'?api.save(event):api.logout();
   const snapshot=updates.slice();
   await api.savePassword(event);await api.save(event);await api.logout();
   assert.deepEqual(calls,[[kind,...(kind==='password'?['synthetic-password']:kind==='name'?['Runner']:[])]]);
   assert.deepEqual(updates,snapshot);
   const retired=outcome.startsWith('retired')||outcome==='reopened';
   if(retired)lifetime.current.close();
   if(outcome==='reopened'){lifetime.current.open();submitting.current=true;}
   if(outcome.endsWith('failure'))reject(Error('synthetic'));else resolve();
   await first;
   if(retired)assert.deepEqual(updates,snapshot);
   else if(outcome==='failure'){
    assert.ok(updates.some(([key,value])=>key===(kind==='password'?'passwordError':'error')&&typeof value==='string'));
    assert.deepEqual(updates.at(-1),[kind==='password'?'passwordPending':'pending',false]);
   }else if(kind==='logout'){
    // Success waits for the authoritative SIGNED_OUT event, not a local clear.
    assert.deepEqual(updates,snapshot);
   }else{
    assert.ok(updates.some(([key,value])=>key===(kind==='password'?'passwordMessage':'message')&&typeof value==='string'));
    assert.deepEqual(updates.at(-1),[kind==='password'?'passwordPending':'pending',false]);
   }
   assert.equal(submitting.current,retired||(kind==='logout'&&outcome==='success'));
  }
 }
 assert.match(src,/useLayoutEffect\(\(\) => \{\s*lifetime.current.open\(\);[\s\S]*?return \(\) => lifetime.current.close\(\);\s*\}, \[user.id\]\)/);
 assert.match(src,/const busy = pending \|\| passwordPending;/);
 assert.doesNotMatch(src,/disabled=\{(?:pending|passwordPending)\}/);
});
