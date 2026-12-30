import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createDuelRecoveryQueue} from '../src/lib/duelRecovery.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
import {listHostedOpenDuels} from '../src/db/cancelHostedDuel.ts';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

for(const [kind,section] of [['hosted','// Fetch only this authenticated host'],['regional','// A regional view']]){
 for(const street of [false,true])test((street?'street ':'account ')+kind+' map events stop in-flight and queued reads on logout before React cleanup',async()=>{
  const map=read('src/screens/MapScreen.tsx');
  const start=map.indexOf('useEffect(() => {',map.indexOf(section));
  const end=map.indexOf('\n  }, [authUser?.id',start);
  assert.ok(start>0&&end>start);
  const login=new AbortController(),signals=[],replies=[],published=[];
  const authUser={id:'11111111-1111-4111-8111-111111111111',sessionSignal:street?undefined:login.signal};
  const finishAccountRef={current:authUser.id};
  const query={select:()=>query,eq:()=>query,is:()=>query,order:()=>query,in:()=>query,gt:()=>query,limit:()=>query,
   abortSignal:signal=>{signals.push(signal);return new Promise(resolve=>replies.push(()=>resolve({data:[],error:null})));}};
  const document=Object.assign(new EventTarget(),{visibilityState:'visible'});
  const window=Object.assign(new EventTarget(),{setInterval:()=>1,clearInterval:()=>{}});
  const publish=()=>published.push('retired');
  const deps={window,document,authUser,finishAccountRef,street,sessionSignal:street?login.signal:undefined,wideMapView:true,plan:null,
   supabase:{from:()=>query},SPRINT_DISTANCES:[50,60,100],createDuelRecoveryQueue,withRequestDeadline,listHostedOpenDuels,
   requestHostedDiscoveryRef:{},requestRegionalDiscoveryRef:{},offerRevision:{current:0},hostedCreationRevisionRef:{current:0},
   setLoadingHosted:()=>{},setHostedOpenDuels:publish,setRegionalRuns:publish,setHostedDuelsLoadError:publish};
  const effect=stripTypeScriptTypes(map.slice(start+'useEffect('.length,end)+'\n}');
  const mount=new Function(...Object.keys(deps),'return ('+effect+')();');
  const cleanup=mount(...Object.values(deps));
  try{
   assert.equal(signals.length,1);
   window.dispatchEvent(new Event('online')); // queued behind the first request
   finishAccountRef.current=null;
   login.abort();
   const cancelled=signals[0].aborted;
   replies[0]();
   await new Promise(resolve=>setImmediate(resolve));
   document.dispatchEvent(new Event('visibilitychange'));
   assert.equal(signals.length,1,'no follow-up from the retired login');
   assert.ok(cancelled,'transport was cancelled immediately');
   assert.deepEqual(published,[]);
   mount(...Object.values(deps))?.();
   assert.equal(signals.length,1,'a late effect cannot start after logout');
  }finally{cleanup?.();}
 });
}
test('map has one authoritative auth source and account-keyed component lifetime',()=>{
 const app=read('src/App.tsx'),map=read('src/screens/MapScreen.tsx');
 assert.match(app, /<Route path="\/map" element=\{<MapScreen key=\{raceSessionKey\(auth\.user\)\} auth=\{auth\}/);
 assert.match(map,/MapScreen\(\{ auth, plan, onRematch, selectSolo, confirmedCity \}: \{ auth: UseSupabaseUserReturn; plan\?: SprintPlan; selectSolo\?: SelectSolo; onRematch\?:\(draft:DuelRematch\)=>void; confirmedCity\?: string \}\)/);
 assert.match(map,/const \{ user: authUser, signIn, signUp, signOut \} = auth;/);
 assert.doesNotMatch(map,/useSupabaseUser\(\)/);
});
test('retired map account is cleared at layout cleanup, not a later network response',()=>{
 const map=read('src/screens/MapScreen.tsx');
 assert.match(map,/React.useLayoutEffect\(\(\) => \{\s*finishAccountRef.current = authUser\?\.id \?\? null;\s*const session = authUser\?\.sessionSignal;/);
 for(const name of ['clearAbortedDuel','showCompletedDuel','closeCompletedDuel','applyMatchedDuel']){
  const start=map.indexOf('const '+name+' = React.useCallback');
  assert.ok(start>=0);
  assert.match(map.slice(start,map.indexOf('}, [authUser?.id,',start)),/finishAccountRef.current !== authUser.id/);
 }
});
test('late host preflight, join, ready and abort cannot transition an old instance',()=>{
 const map=read('src/screens/MapScreen.tsx');
 assert.match(map,/if \(finishAccountRef.current !== authUser.id\) return;\s*if \(activeCheckError\)/);
 for(const call of ['joinDuel(supabase, run.id, access)','abortMatchedDuel(supabase, duelId, access)','cancelHostedOpenDuel(supabase, run.id, authUser.id, access)']){
  assert.ok(map.includes('await '+call+';\n      if (finishAccountRef.current !== authUser.id) return;')||
    map.includes('await '+call+';\n    if (finishAccountRef.current !== authUser.id) return;'),call);
 }
 const start=map.indexOf('const confirmMatchReady =');
 const end=map.indexOf('// Joining and starting races',start);
 assert.ok(start>=0 && end>start);
 const ready=map.slice(start,end);
 assert.match(ready,/const stillCurrent = \(\) => finishAccountRef.current === authUser.id &&\s*activeDuelIdRef.current === matchedDuel.id &&\s*!endedDuelIdsRef.current.has\(matchedDuel.id\) &&\s*!completedDuelIdsRef.current.has\(matchedDuel.id\);/);
 assert.match(ready,/await readyForDuel\(supabase, matchedDuel\.id, access\);\s*if \(!stillCurrent\(\)\) return;/);
 // The local rhythm reader must obey the same account/terminal ownership.
 assert.match(map,/onFinish=\{\(endedAt, metrics, referenceReport, rhythmDiagnosticReader\) => \{\s*if \(finishAccountRef.current !== authUser.id \|\| endedDuelIdsRef.current.has\(race.duelId\)\) return;/);
 const finish=map.slice(map.indexOf('onFinish={(endedAt, metrics, referenceReport, rhythmDiagnosticReader) => {'),map.indexOf('<DuelFinishScreen'));
 const guard=finish.indexOf('finishAccountRef.current !== authUser.id');
 const local=finish.indexOf('rhythmDiagnosticReader: rhythmDiagnosticReader');
 assert.ok(guard>=0&&local>guard);
 assert.doesNotMatch(finish.slice(finish.indexOf('const payload: PendingFinish')),/rhythmDiagnosticReader|rhythm_diagnostic/);
});
test('retiring the map does not delete saved account-scoped finish or active race keys',()=>{
 const map=read('src/screens/MapScreen.tsx');
 const start=map.indexOf('React.useLayoutEffect(() => {\n    finishAccountRef');
 const end=map.indexOf('}, [authUser?.id, authUser?.sessionSignal]);',start);
 assert.ok(start>=0&&end>start);
 assert.doesNotMatch(map.slice(start,end),/forgetPendingFinish|forgetActiveDuelId|localStorage/);
});

test('same-account replacement retires the old map before React cleanup without touching a stored finish',async()=>{
 const {createAuthSessionLifetime,raceSessionKey}=await import('../src/lib/authSessionLifetime.ts');
 const {createAccountMutationGuard}=await import('../src/lib/accountMutationGuard.ts');
 const map=read('src/screens/MapScreen.tsx');
 const begin=map.indexOf('React.useLayoutEffect(() => {\n    finishAccountRef');
 const end=map.indexOf('const lobbyClockRef',begin);
 const bind=new Function('React','authUser','finishAccountRef',map.slice(begin,end));
 const lifetime=createAuthSessionLifetime(),mutations=createAccountMutationGuard();
 const id='runner';
 mutations.setAccount(id);
 const login=(n,seq=1)=>({user:{id},access_token:'header.'+Buffer.from(JSON.stringify({
   sub:id,session_id:'11111111-1111-4111-8111-11111111111'+n,iat:seq
 })).toString('base64url')+'.sig'});
 const scope=(n,seq)=>({id,sessionSignal:lifetime.update(login(n,seq))});
 const attach=user=>{
  let cleanup;
  const ref={current:null};
  bind({useLayoutEffect:fn=>{cleanup=fn();}},user,ref);
  return {ref,cleanup};
 };
 const first=scope(1);
 const current=attach(first);
 const check=mutations.begin(id,first.sessionSignal);
 const key=raceSessionKey(first);
 assert.equal(raceSessionKey(scope(1,2)),key);
 assert.doesNotThrow(check);
 assert.equal(current.ref.current,id);
 const next=scope(2);
 assert.notEqual(raceSessionKey(next),key);
 assert.equal(current.ref.current,null);
 // Execute the original UI handlers in the gap before React cleanup. No
 // storage mutation, lock acquisition or RPC is allowed past their guards.
 const closeStart=map.indexOf('const closeCompletedDuel = React.useCallback((duelId: string) => {');
 const closeEnd=map.indexOf('}, [authUser?.id,',closeStart);
 assert.ok(closeStart>0 && closeEnd>closeStart);
 const close=new Function('authUser','finishAccountRef','duelId','forgetPendingFinish','forgetActiveDuelId',
   map.slice(map.indexOf('=> {',closeStart)+4,closeEnd));
 assert.equal(close(first,current.ref,'race',assert.fail,assert.fail),undefined);
 const joinStart=map.indexOf('const handleJoinRun = async (run: OpenRun) => {');
 const joinEnd=map.indexOf('if (race.status',joinStart);
 assert.ok(joinStart>0 && joinEnd>joinStart);
 const join=new Function('authUser','finishAccountRef','requireRaceAccount','currentUser','joiningRunRef',
   map.slice(map.indexOf('=> {',joinStart)+4,joinEnd)+'return true;');
 assert.equal(join(first,current.ref,()=>true,first,{current:null}),undefined);
 assert.equal(join(next,{current:id},()=>true,next,{current:null}),true);
 assert.throws(check);
 assert.throws(()=>mutations.begin(id,first.sessionSignal));
 const stale=attach(first);
 assert.equal(stale.ref.current,null);
 stale.cleanup();
 const mounted=attach(next);
 current.cleanup();
 assert.equal(mounted.ref.current,id);
 assert.doesNotThrow(mutations.begin(id,next.sessionSignal));
 lifetime.close();assert.equal(mounted.ref.current,null);
 mounted.cleanup();
});
