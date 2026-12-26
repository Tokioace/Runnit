import {classifyDuelJoinError} from '../src/lib/duelJoinError.ts';
import {bindDuelAccess} from '../src/lib/duelWriteAccess.ts';
const requestDuelAccess = async () => ({signal:new AbortController().signal,preview:true});
import {legacySprint60} from '../src/lib/legacySprint60.ts';
import test from 'node:test';
import {isSprintDistance} from '../src/lib/sprintDistance.ts';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clearReadyRequest,readyRequestView} from '../src/lib/duelReadiness.ts';
const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('a pending Ready request and error belong only to their duel',()=>{
 const error={duelId:'a',message:'offline'};
 assert.deepEqual(readyRequestView('a',false,'a',error),{busy:true,error:'offline'});
 assert.deepEqual(readyRequestView('b',false,'a',error),{busy:false,error:null});
 assert.deepEqual(readyRequestView(null,false,'a',error),{busy:false,error:null});
 assert.deepEqual(readyRequestView('a',true,'a',error),{busy:false,error:null});
});
test('a retired Ready request cannot clear the busy indicator of a replacement duel',()=>{
 let pending='a';
 assert.equal(clearReadyRequest(pending,'b'),'a');
 pending='b';
 assert.equal(clearReadyRequest(pending,'a'),'b');
 assert.equal(clearReadyRequest(pending,'b'),null);
 assert.equal(clearReadyRequest(null,'a'),null);
});
test('MapScreen scopes Ready UI updates and keeps the server write gate',()=>{
 const a=map.indexOf('const confirmMatchReady ='),b=map.indexOf('// Joining and starting races',a);
 assert.ok(a>=0&&b>a);
 const ready=map.slice(a,b);
 assert.match(map,/readyRequestView\(\s*matchedDuel\?\.id \?\? null, ownReady, readyBusyDuelId, readyErrorForDuel\)/);
 assert.match(ready,/setReadyBusy\(matchedDuel.id\);/);
 assert.match(ready,/if \(stillCurrent\(\)\) setReadyError\(\{ duelId: matchedDuel.id,/);
 assert.match(ready,/finally \{\s*releaseWrite\(\);\s*if \(finishAccountRef.current === authUser.id\) \{\s*setReadyBusy\(previous => clearReadyRequest\(previous, matchedDuel.id\)\);/);
 assert.ok(ready.indexOf('tryAcquire(matchedDuel.id)')<ready.indexOf('setReadyBusy(matchedDuel.id)'));
 assert.match(map,/readyBusy=\{readyBusy\}\s*readyError=\{readyError\}/);
});

test('timed-out Ready releases its duel gate without a local start or stale UI update',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts');
 const db=readFileSync(new URL('../src/db/readyForDuel.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('export async function')).replace('export async function readyForDuel(supabase: SupabaseClient, duelId: string, access: DuelWriteAccess)','async function readyForDuel(supabase, duelId, access)');
 const readyForDuel=new Function('bindDuelAccess','withRequestDeadline',js+'return readyForDuel;')(bindDuelAccess,fn=>withRequestDeadline(fn,25));
 const block=map.slice(map.indexOf('const confirmMatchReady ='),map.indexOf('// Joining and starting races'));
 const setup=new Function('classifyDuelJoinError','requestDuelAccess','legacySprint60','matchedDuel','authUser','readyBusy','finishAccountRef','activeDuelIdRef','endedDuelIdsRef','completedDuelIdsRef','duelWriteGate','setReadyBusy','setReadyError','supabase','readyForDuel','applyMatchedDuel','requestMatchRecoveryRef','clearReadyRequest','isSprintDistance',block+'return confirmMatchReady;').bind(null,classifyDuelJoinError,requestDuelAccess,legacySprint60);
 for(const target of [50,60,100])for(const retire of [false,true]){
  const lobby={id:'race',hostUserId:'runner',challengerUserId:'rival',hostReady:false,challengerReady:false,startAt:null,targetDistanceM:target};
  const active={current:'race'},ended={current:new Set()},completed={current:new Set()},gate=createDuelWriteGate(),errors=[],reads=[],transitions=[],calls=[];
  let busy=null,release,signal;
  const row={id:'race',status:'matched',target_distance_m:target,host_user_id:'runner',challenger_user_id:'rival',host_ready:true,challenger_ready:true,start_at:'2026-12-08T21:15:00Z'};
  const supabase={rpc:(name,args)=>({abortSignal:s=>{signal=s;calls.push({name,args});return calls.length===1?new Promise(r=>{release=r;}):Promise.resolve({data:row,error:null});}})};
  const confirm=setup(lobby,{id:'runner'},false,{current:'runner'},active,ended,completed,{current:gate},v=>{busy=typeof v==='function'?v(busy):v;},v=>errors.push(v),supabase,readyForDuel,v=>transitions.push(v),{current:()=>reads.push(active.current)},clearReadyRequest,isSprintDistance);
  const first=confirm();await Promise.resolve();assert.equal(busy,'race');assert.ok(signal instanceof AbortSignal);
  assert.equal(gate.tryAcquire('race'),null);await confirm();assert.equal(calls.length,1);
  if(retire){completed.current.add('race');active.current='next';busy='next';}
  await first;
  assert.equal(signal.aborted,true);assert.equal(busy,retire?'next':null);
  assert.deepEqual(transitions,[]);assert.deepEqual(reads,retire?[]:['race']);
  assert.deepEqual(errors,retire?[null]:[null,{duelId:'race',check:lobby,message:'Bereitschaft noch nicht bestätigt. Rennstatus wird geprüft.'}]);
  assert.deepEqual(calls,[{name:'ready_for_duel',args:{p_duel_id:'race'}}]);
  const unlock=gate.tryAcquire('race');assert.ok(unlock);unlock();
  release({data:row,error:null});await Promise.resolve();await Promise.resolve();
  assert.deepEqual(transitions,[]);
  if(!retire){await confirm();assert.deepEqual(transitions,[row]);assert.equal(calls.length,2);}
  else {await confirm();assert.equal(calls.length,1);}
 }
});

test('a Ready acknowledgement must match the exact lobby before any countdown',async()=>{
 const block=map.slice(map.indexOf('const confirmMatchReady ='),map.indexOf('// Joining and starting races'))
 const lobby={id:'race',hostUserId:'host',challengerUserId:'peer',targetDistanceM:60}
 for(const target_distance_m of [undefined,null,0,'60',50,75,100,60]){
  const events=[]
  const scope={classifyDuelJoinError,requestDuelAccess,legacySprint60,matchedDuel:lobby,authUser:{id:'host'},readyBusy:false,finishAccountRef:{current:'host'},
   activeDuelIdRef:{current:'race'},endedDuelIdsRef:{current:new Set()},completedDuelIdsRef:{current:new Set()},
   duelWriteGate:{current:{tryAcquire:()=>()=>events.push('release')}},setReadyBusy:()=>{},setReadyError:()=>{},
   supabase:{},readyForDuel:async()=>({data:{id:'race',status:'matched',host_user_id:'host',challenger_user_id:'peer',
    target_distance_m,host_ready:true,challenger_ready:true,start_at:'2026-12-08T21:15:00Z'}}),
   applyMatchedDuel:()=>events.push('apply'),requestMatchRecoveryRef:{current:()=>events.push('reread')},isSprintDistance}
  await new Function(...Object.keys(scope),block+'return confirmMatchReady();')(...Object.values(scope))
  assert.deepEqual(events,[target_distance_m===60?'apply':'reread','release'])
 }
})

test('after a lost Ready response another gesture cannot start audio, motion or a second write',()=>{
 const controls=map.slice(map.indexOf('const archivedLobby ='),map.indexOf('const gpsSignal ='))
 const handler=map.slice(map.indexOf('onReady={() => {')+'onReady={'.length,map.indexOf('onSoundToggle=')).trim().slice(0,-1)
 for(const targetDistanceM of [50,60,100])for(const host of [true,false]){
  const lobby={id:'race',hostUserId:'host',challengerUserId:'peer',hostReady:false,challengerReady:false,targetDistanceM,startAt:null}
  const actions=[]
  const scope={street:false,matchedDuel:lobby,authUser:{id:host?'host':'peer'},ownReady:false,readyRequestError:'checking',
    readyErrorForDuel:{duelId:'race',message:'checking',check:lobby},isSprintDistance,legacySprint60,
    sessionChecking:false,sessionProblem:false,insecureContext:false,unsupported:false,locating:false,locationError:null,
    displayedGps:{issue:'ready'},gpsProblem:null,raceSoundEnabled:true,unlockRaceAudio:()=>actions.push('audio'),
    requestDuelMotionPermission:()=>actions.push('motion'),confirmMatchReady:()=>actions.push('write')}
  const tap=()=>new Function(...Object.keys(scope),controls+'('+handler+')(); return readyHold;')(...Object.values(scope))
  assert.equal(tap(),'Status wird geprüft')
  assert.deepEqual(actions,[])
  scope.readyErrorForDuel={duelId:'race',message:'login'}
  assert.equal(tap(),undefined)
  assert.deepEqual(actions,['audio','motion','write'])
 }
})

test('returning to the map in the same login retains an outstanding Ready, never a previous login',async()=>{
 const {readySessionFor}=await import('../src/lib/duelReadiness.ts')
 const login=new AbortController()
 const next=new AbortController()
 const lobby={id:'race',hostUserId:'host',challengerUserId:'guest',targetDistanceM:60,hostReady:false,challengerReady:false}
 const original=readySessionFor(login.signal)
 const seen=[]
 const remove=original.subscribe(()=>seen.push(original.snapshot().busy))
 original.setReadyBusy('race')
 remove()
 const returned=readySessionFor(login.signal)
 assert.equal(returned.snapshot().busy,'race')
 const updates=[]
 const dispose=returned.subscribe(()=>updates.push(returned.snapshot()))
 original.finishAway(lobby,true)
 assert.deepEqual(seen,['race'])
 assert.equal(updates.length,1)
 assert.equal(returned.snapshot().busy,null)
 assert.equal(returned.snapshot().error.check,lobby)
 const check=returned.snapshot().error
 assert.equal(readySessionFor(login.signal).snapshot().error,check)
 assert.equal(readySessionFor(next.signal).snapshot().error,null)
 assert.notEqual(readySessionFor(),readySessionFor())
 returned.setReadyError(e=>e===check?null:e)
 returned.setReadyBusy('next')
 original.finishAway(lobby,true)
 assert.equal(returned.snapshot().busy,'next')
 assert.equal(returned.snapshot().error,null)
 returned.finishAway({...lobby,id:'next'},false)
 assert.deepEqual(returned.snapshot(),{busy:null,error:null})
 returned.setReadyBusy('race')
 login.abort()
 original.finishAway(lobby,true)
 original.setReadyError(check)
 assert.deepEqual(returned.snapshot(),{busy:null,error:null})
 dispose()
})

test('leaving during authorization or a sent Ready retires the old map without enabling a blind retry',async()=>{
 const {readySessionFor}=await import('../src/lib/duelReadiness.ts')
 const {createDuelWriteGate}=await import('../src/lib/duelWriteGate.ts')
 const block=map.slice(map.indexOf('const confirmMatchReady ='),map.indexOf('// Joining and starting races'))
 for(const distance of [50,60,100])for(const exit of ['authorizing','success','lost','logout']){
  const login=new AbortController()
  const readySession=readySessionFor(login.signal)
  const finishAccountRef={current:'host'}
  const lobby={id:'race',hostUserId:'host',challengerUserId:'peer',hostReady:false,challengerReady:false,targetDistanceM:distance,startAt:null}
  const gate=createDuelWriteGate()
  const request=Promise.withResolvers()
  let writes=0,staleUpdates=0
  const scope={readySession,matchedDuel:lobby,authUser:{id:'host'},readyBusy:false,finishAccountRef,
    activeDuelIdRef:{current:'race'},endedDuelIdsRef:{current:new Set()},completedDuelIdsRef:{current:new Set()},
    duelWriteGate:{current:gate},supabase:{},setReadyBusy:readySession.setReadyBusy,setReadyError:readySession.setReadyError,
    requestDuelAccess:()=>exit==='authorizing'?request.promise:Promise.resolve({}),
    readyForDuel:()=>{writes++;return request.promise},applyMatchedDuel:()=>staleUpdates++,
    requestMatchRecoveryRef:{current:()=>staleUpdates++},classifyDuelJoinError,clearReadyRequest,isSprintDistance,legacySprint60}
  const result=new Function(...Object.keys(scope),block+'return confirmMatchReady();')(...Object.values(scope))
  await Promise.resolve()
  finishAccountRef.current=null
  const returned=readySessionFor(login.signal)
  assert.equal(returned.snapshot().busy,lobby.id)
  if(exit==='logout')login.abort()
  if(exit==='lost')request.reject(Error('offline'))
  else request.resolve({data:{id:lobby.id,status:'matched',host_user_id:'host',challenger_user_id:'peer',host_ready:true,
    challenger_ready:false,target_distance_m:distance,start_at:null}})
  await result
  assert.equal(staleUpdates,0)
  assert.equal(writes,exit==='authorizing'?0:1)
  assert.equal(returned.snapshot().busy,null)
  if(exit==='success'||exit==='lost')assert.equal(returned.snapshot().error.check,lobby)
  else assert.equal(returned.snapshot().error,null)
  assert.ok(gate.tryAcquire(lobby.id))
 }
})
