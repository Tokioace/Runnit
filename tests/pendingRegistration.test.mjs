import test from 'node:test';
import assert from 'node:assert/strict';
import { registrationPending, markRegistrationPending, clearRegistrationPending } from '../src/lib/pendingRegistration.ts';
import { readFileSync } from 'node:fs';
import { createMeasurementLifetime } from '../src/lib/measurementLifetime.ts';
function fixture() {
 const data=new Map();
 return {data,storage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
}
test('registration marker survives reload without storing identity or credentials',()=>{
 const {data,storage}=fixture(); const now=1700000000000;
 assert.equal(registrationPending(storage,now),false);
 markRegistrationPending(storage,now);
 assert.deepEqual([...data.values()],[String(now)]);
 assert.equal(registrationPending(storage,now+1000),true);
 clearRegistrationPending(storage);
 assert.equal(registrationPending(storage,now+1000),false);
});
test('expired, future and corrupt registration marker is retired',()=>{
 for(const raw of ['bad','Infinity','0','1e12','1700000000001','1699998200000']){
  const {data,storage}=fixture();markRegistrationPending(storage,1700000000000);
  data.set([...data.keys()][0],raw);
  assert.equal(registrationPending(storage,1700000000000),false);
  assert.equal(data.size,0);
 }
});
test('unavailable storage does not block signup or login',()=>{
 const storage={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}};
 assert.equal(registrationPending(storage),false);
 assert.doesNotThrow(()=>markRegistrationPending(storage));
 assert.doesNotThrow(()=>clearRegistrationPending(storage));
});
test('web signup explicitly requests the app callback while native avoids web redirect',()=>{
 const src=readFileSync(new URL('../src/hooks/useSupabaseUser.ts',import.meta.url),'utf8');
 const signup=src.slice(src.indexOf('const signUp ='),src.indexOf('const signInWithProvider ='));
 assert.match(signup,/emailRedirectTo: authCallbackUrl\(window\.location\.origin\)/);
 assert.match(signup,/!isNativeAuthRuntime\(\) \? \{ emailRedirectTo:/);
 assert.match(signup,/display_name: nickname/);
});
test('pending web registration restores only the register screen and can be explicitly left',()=>{
 const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 const panel=readFileSync(new URL('../src/components/profile/AccountAuthPanel.tsx',import.meta.url),'utf8');
 const welcome=readFileSync(new URL('../src/components/auth/WelcomeAuthScreen.tsx',import.meta.url),'utf8');
 assert.match(app,/!auth\.user && location\.pathname === '\/' && !isNativeAuthRuntime\(\) && hasPendingWebRegistration\(\)/);
 assert.match(app,/if \(auth\.user\) forgetWebRegistration\(\)/);
 assert.match(panel,/hideModeSwitch && initialMode === 'signup' && !isNativeAuthRuntime\(\) && hasPendingWebRegistration\(\)/);
 assert.match(welcome,/onClick=\{forgetWebRegistration\}/);
 assert.match(welcome,/initialMode === 'signup' \? forgetWebRegistration : undefined/);
});


test('retired registration responses cannot resurrect a marker and same-tick submissions are serialized',async()=>{
 const src=readFileSync(new URL('../src/components/profile/AccountAuthPanel.tsx',import.meta.url),'utf8');
 const start=src.indexOf('const submit = async');
 const end=src.indexOf('\n  return (',start);
 assert.ok(start>=0&&end>start);
 const body=src.slice(start,end).replace('event: FormEvent<HTMLFormElement>','event');
 for(const scenario of ['pending','session','retired','rejected','retired-rejection','reopened','signin','native','native-session','retired-native']){
  const lifetime={current:createMeasurementLifetime()},submitting={current:false};
  lifetime.current.open();
  let resolve,reject,calls=0,markers=0,submitted=0,errors=0,info=0,passwordClears=0;
  const deferred=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const mode=scenario==='signin'?'signin':'signup';
  const sign=()=>{calls++;return deferred;};
  const confirmations=[];
  const submit=new Function('lifetime','submitting','mode','email','password','displayName','hideModeSwitch',
   'getAccountDisplayNameError','setError','setInfo','setPending','signIn','signUp','setPassword',
   'isNativeAuthRuntime','rememberWebRegistration','setRegistrationSubmitted','setMode','publicAuthError','onConfirmation',
   body+'\nreturn submit;')(lifetime,submitting,mode,'  test@example.invalid  ','synthetic-password','Runner',true,
   ()=>null,e=>{if(e)errors++;},i=>{if(i)info++;},()=>{},sign,sign,()=>passwordClears++,
   ()=>scenario.includes('native'),()=>markers++,()=>submitted++,()=>{},()=> 'error',address=>confirmations.push(address));
  const event={preventDefault(){}};
  const first=submit(event);await submit(event);assert.equal(calls,1);
  if(scenario.startsWith('retired')||scenario==='reopened')lifetime.current.close();
  if(scenario==='reopened'){lifetime.current.open();submitting.current=true;}
  if(scenario.includes('rejection')||scenario==='rejected')reject(Error('synthetic failure'));
  else resolve({session:scenario.endsWith('session')?{}:null});
  await first;
  assert.equal(markers,scenario==='pending'?1:0);
  assert.deepEqual(confirmations,scenario==='native'?['test@example.invalid']:[]);
  assert.equal(submitted,scenario==='pending'?1:0);
  assert.equal(info,submitted);
  assert.equal(errors,scenario==='rejected'?1:0);
  assert.equal(passwordClears,['pending','session','native','native-session'].includes(scenario)?1:0);
  assert.equal(submitting.current,scenario.startsWith('retired')||scenario==='reopened');
 }
 assert.match(src,/useLayoutEffect\(\(\) => \{\s*lifetime.current.open\(\);[\s\S]*?return \(\) => lifetime.current.close\(\)/);
});
