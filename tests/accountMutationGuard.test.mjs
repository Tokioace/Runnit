import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAccountMutationGuard,confirmMutationIdentity} from '../src/lib/accountMutationGuard.ts';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
import {createStatsGoalRequests} from '../src/lib/statsGoalRequests.ts';
const transport={run:(id,signal,current,update)=>{assert.equal(id,'A');current();return update();}};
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
 assert.match(app,/<ProfileScreen key=\{raceSessionKey\(auth\.user\)\} auth=\{auth\}/);
 assert.doesNotMatch(screen,/useSupabaseUser\(\)/);
 assert.match(screen,/const assertCurrent = beginAccountMutation\(\);\s*await confirmMutationIdentity\(user\.id, assertCurrent, async \(\) => \{\s*const \{ data, error \} = await supabase.auth.getUser\(\);\s*return error \? null : data.user\?\.id \?\? null;\s*\}\);\s*if \(!write.current\(\)\) return false;\s*assertCurrent\(\);\s*const \{ data, error: saveError \} = await accountAuthTransport\.run\(user\.id, user\.sessionSignal, \(\) => \{\s*assertCurrent\(\);\s*if \(!write\.current\(\)\) throw new Error\('Profile form closed'\);\s*\},\s*\(\) => supabase\.auth\.updateUser/);
 assert.match(screen,/if \(!write.current\(\)\) return false;\s*assertCurrent\(\);\s*if \(saveError \|\| data.user\?\.id !== user.id\)/);
 assert.match(screen,/assertCurrent\(\);\s*if \(updateError \|\| data\?\.id !== user\.id \|\| data\?\.leaderboard_opt_in !== next\)/);
});
test('password and name mutations verify identity before write and returned identity afterward',()=>{
 const hook=read('src/hooks/useSupabaseUser.ts');
 for(const [start,end] of [['const changePassword','const updateDisplayName'],['const updateDisplayName','const signOut']]){
  const block=hook.slice(hook.indexOf(start),hook.indexOf(end));
  assert.match(block,/confirmMutationIdentity\(user\?\.id \?\? null, assertCurrent/);
  assert.match(block,/assertCurrent\(\);\s*const \{ data, error \} = await accountAuthTransport\.run\(user\?\.id, user\?\.sessionSignal, assertCurrent,\s*\(\) => supabase\.auth\.updateUser/);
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


test('a timed-out account identity preflight cannot authorize a late write',async()=>{
 const src=read('src/lib/accountMutationGuard.ts');
 const block=src.slice(src.indexOf('export async function confirmMutationIdentity('));
 assert.match(block,/const actual = await withRequestDeadline\(\(\) => readIdentity\(\)\)/);
 // Execute the actual shared preflight, shortening only its caller deadline.
 const body=block.replace('export async function','async function')
  .replace('expected: string | null','expected')
  .replace('assertCurrent: () => void','assertCurrent')
  .replace('readIdentity: () => Promise<string | null>','readIdentity')
  .replace('): Promise<void> {',') {');
 const preflight=new Function('withRequestDeadline',body+'\nreturn confirmMutationIdentity;')(
  request=>withRequestDeadline(request,5));
 for(const scenario of ['timeout-success','timeout-error','switch','logout-relogin','mismatch','missing','failure','success','retired-before-dispatch']){
  const guard=createAccountMutationGuard();
  guard.setAccount('A');const check=guard.begin('A');
  let reads=0,writes=0,resolve,reject;
  const response=new Promise((yes,no)=>{resolve=yes;reject=no;});
  if(scenario==='retired-before-dispatch')guard.setAccount('B');
  const pending=(async()=>{
   await preflight('A',check,()=>{reads++;return response;});
   check();writes++;
  })();
  if(scenario==='switch'){guard.setAccount('B');resolve('A');}
  else if(scenario==='logout-relogin'){guard.setAccount(null);guard.setAccount('A');resolve('A');}
  else if(scenario==='mismatch')resolve('B');
  else if(scenario==='missing')resolve(null);
  else if(scenario==='failure')reject(Error('identity failure'));
  else if(scenario==='success')resolve('A');
  if(scenario==='success')await pending;
  else if(scenario.startsWith('timeout'))await assert.rejects(pending,/deadline exceeded/);
  else await assert.rejects(pending);
  assert.equal(reads,scenario==='retired-before-dispatch'?0:1);
  assert.equal(writes,scenario==='success'?1:0);
  if(scenario==='timeout-success')resolve('A');
  if(scenario==='timeout-error')reject(Error('late read failure'));
  for(let i=0;i<6;i++)await Promise.resolve();
  assert.equal(writes,scenario==='success'?1:0);
 }
});


test('profile metadata save excludes synchronous duplicates and retires preflight and write continuations',async()=>{
 const src=read('src/screens/ProfileScreen.tsx');
 const start=src.indexOf('  const saveProfile = useCallback');
 const end=src.indexOf('  async function submitProfile',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end).replace('next: RunnerProfile','next');
 assert.match(src,/const gate = profileRequests.current;\s*gate.open\(\);\s*setSaving\(false\);\s*return \(\) => gate.close\(\);/);
 for(const scenario of ['success','server-error','wrong-owner','rejection','retire-preflight','retire-write','retire-rejection','reopen-preflight','reopen-write','account-switch-preflight','account-switch-write','guest','invalid','loading','read-error']){
  const gate=createStatsGoalRequests();gate.open();
  const account=createAccountMutationGuard();account.setAccount('A');
  let identityResolve,writeResolve,writeReject;
  const identity=new Promise(yes=>{identityResolve=yes;});
  let writePromise;
  const calls=[],updates=[];
  const supabase={auth:{
   getUser:()=>{calls.push(['identity']);return identity;},
   updateUser:payload=>{calls.push(['write',payload]);writePromise=new Promise((yes,no)=>{writeResolve=yes;writeReject=no;});return writePromise;}
  }};
  const set=name=>value=>updates.push([name,value]);
  const user=scenario==='guest'?null:{id:'A'};
  const save=new Function('useCallback','user','validateProfile','saving','profileLoading','profileReadError','profileRequests','setSaving','setError','beginAccountMutation','confirmMutationIdentity','accountAuthTransport','supabase','setProfile','setDraft','setNotice',body+'\nreturn saveProfile;')(
   fn=>fn,user,()=>scenario==='invalid'?'invalid':null,false,scenario==='loading',scenario==='read-error',{current:gate},set('saving'),set('error'),()=>account.begin('A'),confirmMutationIdentity,transport,supabase,set('profile'),set('draft'),set('notice'));
  const next={avatar:'zak',bio:'Runner'},other={avatar:'zoe'};
  const pending=save(next);
  if(['guest','invalid','loading','read-error'].includes(scenario)){
   assert.equal(await pending,false);assert.deepEqual(calls,[]);continue;
  }
  assert.deepEqual(calls,[['identity']]);
  assert.equal(await save(other),false);
  assert.deepEqual(calls,[['identity']]);
  assert.deepEqual(updates,[['saving',true],['error',null]]);
  let successor;
  const retire=()=>{gate.close();if(scenario.startsWith('reopen')){gate.open();successor=gate.beginSave();}};
  if(scenario.endsWith('preflight')){
   if(scenario.startsWith('account-switch'))account.setAccount('B');
   else retire();
  }
  identityResolve({data:{user:{id:'A'}},error:null});
  for(let i=0;i<30;i++)await Promise.resolve();
  if(scenario.endsWith('preflight')){
   assert.equal(await pending,false);assert.deepEqual(calls,[['identity']]);
  }else{
   assert.deepEqual(calls,[['identity'],['write',{data:{runnit_profile_v1:next}}]]);
   assert.equal(await save(other),false);
   if(scenario.startsWith('retire')||scenario.startsWith('reopen'))retire();
   if(scenario==='account-switch-write')account.setAccount('B');
   if(scenario==='rejection'||scenario==='retire-rejection')writeReject(Error('network'));
   else writeResolve({data:{user:{id:scenario==='wrong-owner'?'B':'A'}},error:scenario==='server-error'?Error('server'):null});
   assert.equal(await pending,scenario==='success');
  }
  if(scenario.startsWith('retire')||scenario.startsWith('reopen')){
   assert.deepEqual(updates,[['saving',true],['error',null]]);
   if(successor){assert.ok(successor.current());successor.finish();}
  }else if(scenario==='success'){
   assert.deepEqual(updates,[['saving',true],['error',null],['profile',next],['draft',next],['notice','Profil gespeichert.'],['saving',false]]);
  }else{
   assert.deepEqual(updates,[['saving',true],['error',null],['error','Speichern konnte nicht bestätigt werden. Bitte prüfe deine Anmeldung.'],['saving',false]]);
  }
  if(!scenario.startsWith('retire'))assert.ok(gate.canRefresh());
 }
});


test('profile dialog transitions share the existing write gate and close only before releasing a successful submit',async()=>{
 const src=read('src/screens/ProfileScreen.tsx');
 const start=src.indexOf('  const changePane = useCallback');
 const end=src.indexOf('  const dialogRef =',start);
 const openStart=src.indexOf('  const open = (next:');
 const saveStart=src.indexOf('  const saveProfile = useCallback',openStart);
 const submitEnd=src.indexOf('  async function toggleGoal',saveStart);
 assert.ok(start>=0&&end>start&&openStart>end&&saveStart>openStart&&submitEnd>saveStart);
 const transitions=src.slice(start,end).replace('next: Pane','next')+src.slice(openStart,saveStart).replace('next: Exclude<Pane, null>','next').replace('next: RunnerProfile','next');
 const gate=createStatsGoalRequests();gate.open();
 const profile={avatar:'zak'},updates=[];
 const set=name=>value=>updates.push([name,value]);
 const api=new Function('useCallback','profileRequests','setPane','setDraft','setError','setNotice','profile',transitions+'\nreturn {changePane,open,editDraft};')(
  fn=>fn,{current:gate},set('pane'),set('draft'),set('error'),set('notice'),profile);
 api.open('editor');api.editDraft({avatar:'zoe'});
 assert.deepEqual(updates,[['pane','editor'],['draft',{avatar:'zak'}],['error',null],['notice',''],['draft',{avatar:'zoe'}]]);
 const write=gate.beginSave(),before=updates.slice();
 api.open('dna');api.open('editor');api.editDraft({avatar:'classic'});
 assert.equal(api.changePane('privacy'),false);
 assert.deepEqual(updates,before);
 assert.equal(api.changePane(null),true);
 assert.deepEqual(updates,[...before,['pane',null]]);
 write.finish();api.open('dna');api.editDraft({heightCm:'173'});
 assert.deepEqual(updates.slice(-5),[['pane','dna'],['draft',profile],['error',null],['notice',''],['draft',{heightCm:'173'}]]);
 const saveBody=src.slice(saveStart,submitEnd).replace('next: RunnerProfile','next').replace('event: FormEvent<HTMLFormElement>','event');
 for(const mode of ['submit-success','submit-failure','toggle-success','retired']){
  const request=createStatsGoalRequests();request.open();
  const states=[],calls=[];let resolve;
  const response=new Promise(yes=>{resolve=yes;});
  const setter=name=>value=>states.push([name,value,request.canRefresh()]);
  const api=new Function('useCallback','user','validateProfile','saving','profileLoading','profileReadError','profileRequests','setSaving','setError','beginAccountMutation','confirmMutationIdentity','accountAuthTransport','supabase','setProfile','setDraft','setNotice','setPane','draft',saveBody+'\nreturn {saveProfile,submitProfile};')(
   fn=>fn,{id:'A'},()=>null,false,false,false,{current:request},setter('saving'),setter('error'),()=>()=>{},async()=>{},transport,{auth:{updateUser:payload=>{calls.push(payload);return response;}}},setter('profile'),setter('draft'),setter('notice'),setter('pane'),profile);
  const pending=mode==='toggle-success'?api.saveProfile(profile):api.submitProfile({preventDefault(){}});
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(calls.length,1);assert.equal(request.canRefresh(),false);
  if(mode==='retired')request.close();
  resolve({data:{user:{id:'A'}},error:mode==='submit-failure'?Error('network'):null});await pending;
  assert.deepEqual(states.filter(v=>v[0]==='pane'),mode==='submit-success'?[['pane',null,false]]:[]);
  if(mode!=='retired')assert.equal(request.canRefresh(),true);
 }
 assert.match(src,/dialog\.showModal\(\);\s*return \(\) => dialog\.close\(\)/);
 assert.match(src,/onCancel=\{event => \{ event\.preventDefault\(\); changePane\(null\); \}\}/);
 assert.match(src,/if \(event.target === event.currentTarget\) changePane\(null\)/);
 assert.match(src,/aria-label="Dialog schließen" onClick=\{\(\) => changePane\(null\)\}/);
 assert.ok(src.includes("onClick={() => open('editor')}"));
 assert.ok(src.includes("onClick={() => editDraft({ ...draft, avatar: item })}"));
 assert.match(src,/disabled=\{saving\} onClick=\{\(\) => changePane\('privacy'\)\}/);
 assert.doesNotMatch(src,/on(?:Change|Click)=\{(?:event|\(\)) => setDraft\(/);
});
