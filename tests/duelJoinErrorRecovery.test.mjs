import {bindDuelAccess} from '../src/lib/duelWriteAccess.ts';
const requestDuelAccess = async () => ({signal:new AbortController().signal,preview:true});
import {legacySprint60} from '../src/lib/legacySprint60.ts';
import { isSprintDistance } from '../src/lib/sprintDistance.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classifyDuelJoinError} from '../src/lib/duelJoinError.ts';
import {removeRaceById} from '../src/lib/reconcileOpenRaces.ts';
test('structured PostgREST rejection messages are classified without instanceof Error',()=>{
 for(const message of ['Challenge expired or unavailable','Duel was already joined or expired','Duel not found']){
  assert.equal(classifyDuelJoinError({code:'23514',message}),'unavailable');
  assert.equal(classifyDuelJoinError(new Error(message)),'unavailable');
 }
 assert.equal(classifyDuelJoinError({code:'42501',message:'Host cannot join own duel'}),'permission');
 assert.equal(classifyDuelJoinError({code:'42501',message:'permission denied'}),'permission');
});
test('ambiguous transport failures do not imply an unavailable challenge',()=>{
 for(const error of [null,{},'Duel not found',new Error('Network unavailable'),new Error('Request deadline exceeded'),{message:'Service unavailable',code:'503'},{code:'23514',message:'Unknown constraint'}]){
  assert.equal(classifyDuelJoinError(error),'unknown');
 }
});
test('join guards account lifetime and confirmed races before writing and after a rejected response',()=>{
 const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const join=map.slice(map.indexOf('const handleJoinRun ='),map.indexOf('// Both views use the exact same secure callbacks'));
 assert.match(join,/finishAccountRef.current !== authUser.id\) return;\s*if \(race.status !== 'idle'/);
 assert.match(join,/activeDuelIdRef.current !== unconfirmedRecoveryHintRef.current/);
 assert.match(join,/catch \(e\) \{[\s\S]*?finishAccountRef.current !== authUser.id \|\|[\s\S]*?endedDuelIdsRef.current.has\(run.id\) \|\| completedDuelIdsRef.current.has\(run.id\)[\s\S]*?return;\s*const kind = classifyDuelJoinError\(e\);/);
 assert.match(join,/if \(kind === 'unavailable'\) \{\s*setOpenRuns/);
 assert.match(join,/else \{\s*setDiscoveryRefreshTick\(tick => tick \+ 1\);\s*setRaceNotice\('Beitritt nicht bestätigt/);
 assert.match(join,/finally \{\s*joiningRunRef.current = null;/);
});

test('stale event click cannot request a join after confirmed closure or local expiry',()=>{
 const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const join=map.slice(map.indexOf('const handleJoinRun ='),map.indexOf('// Both views use the exact same secure callbacks'));
 const guard=join.indexOf('if (knownNonOpenRunIdsRef.current.has(run.id)');
 const request=join.indexOf('joiningRunRef.current = run.id;');
 assert.ok(guard>=0 && request>guard);
 const preflight=join.slice(guard,request);
 assert.match(preflight,/if \(knownNonOpenRunIdsRef.current.has\(run.id\) \|\|\s*\(run.expiresAt && !isOpenEventAvailable\(run.expiresAt\)\)\) \{/);
 assert.match(preflight,/setOpenRuns\(previous => removeRaceById\(previous, run.id\)\)/);
 assert.match(preflight,/setHostedOpenDuels\(previous => removeRaceById\(previous, run.id\)\)/);
 assert.match(preflight,/setRegionalRuns\(previous => removeRaceById\(previous, run.id\)\)/);
 assert.match(preflight,/setSelectedRunId\(previous => previous === run.id \? null : previous\)/);
 assert.match(preflight,/setDiscoveryRefreshTick\(tick => tick \+ 1\);\s*setRaceNotice\([^\n]+\);\s*return;\s*\}/);
});

test('only an unavailable join rejection retires all discovery markers without retiring the duel itself',()=>{
 const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const join=map.slice(map.indexOf('const handleJoinRun ='),map.indexOf('// Both views use the exact same secure callbacks'));
 const unavailable=join.slice(join.indexOf("if (kind === 'unavailable')"),join.indexOf("} else if (kind === 'permission')"));
 assert.match(unavailable,/knownNonOpenRunIdsRef.current.add\(run.id\)/);
 assert.match(unavailable,/setRegionalRuns\(previous => removeRaceById\(previous, run.id\)\)/);
 assert.match(unavailable,/setHostedOpenDuels\(previous => removeRaceById\(previous, run.id\)\)/);
 assert.match(unavailable,/setSelectedRunId\(previous => previous === run.id \? null : previous\)/);
 assert.doesNotMatch(unavailable,/endedDuelIdsRef.current.add|completedDuelIdsRef.current.add|forgetActiveDuelId|forgetPendingFinish/);
 const other=join.slice(join.indexOf("} else if (kind === 'permission')"));
 assert.doesNotMatch(other,/knownNonOpenRunIdsRef.current.add|setRegionalRuns|setOpenRuns|setHostedOpenDuels/);
});

test('ambiguous or unavailable join rejection requests immediate serialized match recovery',()=>{
 const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const join=map.slice(map.indexOf('const handleJoinRun ='),map.indexOf('// Both views use the exact same secure callbacks'));
 const recovery=map.slice(map.indexOf('// Mobile Safari may suspend Realtime'),map.indexOf('// No Realtime subscription'));
 assert.match(map,/const requestMatchRecoveryRef = useRef<\(\(\) => void\) \| null>\(null\)/);
 assert.match(recovery,/requestMatchRecoveryRef.current = queue.request;/);
 assert.match(recovery,/if \(requestMatchRecoveryRef.current === queue.request\) \{\s*requestMatchRecoveryRef.current = null;/);
 assert.match(join,/if \(kind !== 'permission'\) requestMatchRecoveryRef.current\?\.\(\);\s*\} finally \{\s*joiningRunRef.current = null;/);
 assert.equal((join.match(/await joinDuel\(/g)??[]).length,1);
});

test('timed-out join releases its lock without retiring the marker or starting a race',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const db=readFileSync(new URL('../src/db/joinDuel.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('export async function')).replace('export async function joinDuel(supabase: SupabaseClient, duelId: string, access: DuelWriteAccess)','async function joinDuel(supabase, duelId, access)');
 const joinDuel=new Function('bindDuelAccess','withRequestDeadline',js+'return joinDuel;')(bindDuelAccess,fn=>withRequestDeadline(fn,25));
 const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const block=map.slice(map.indexOf('const handleJoinRun ='),map.indexOf('// Both views use the exact same secure callbacks')).replace('(run: OpenRun)','(run)');
 const setup=new Function('requestDuelAccess','legacySprint60','requireRaceAccount','currentUser','authUser','joiningRunRef','finishAccountRef','race','activeDuelIdRef','unconfirmedRecoveryHintRef','hostingRunPendingRef','knownNonOpenRunIdsRef','isOpenEventAvailable','setOpenRuns','setHostedOpenDuels','setRegionalRuns','setSelectedRunId','setDiscoveryRefreshTick','setRaceNotice','supabase','joinDuel','applyMatchedDuel','endedDuelIdsRef','completedDuelIdsRef','classifyDuelJoinError','requestMatchRecoveryRef','removeRaceById','isSprintDistance','awaitingFinish','checkingOffer',block+'return handleJoinRun;').bind(null,requestDuelAccess,legacySprint60);
 for(const target of [50,60,100])for(const retire of ['none','account','matched']){
  const run={id:'race',hostUserId:'host',targetDistanceM:target,distanceMeters:target};
  const account={current:'runner'},joining={current:null},active={current:null},known={current:new Set()},notices=[],calls=[],transitions=[],reads=[],markers=[];
  let release,signal;
  const row={id:'race',status:'matched',host_user_id:'host',challenger_user_id:'runner',target_distance_m:target,start_at:null};
  const supabase={rpc:(name,args)=>({abortSignal:s=>{
   signal=s;calls.push({name,args});
   return calls.length===1?new Promise(r=>{release=r;}):Promise.resolve({data:row,error:null});
  }})};
  const mutate=()=>markers.push('retired');
  const checkingOffer={current:null};
  const join=setup(()=>true,{}, {id:'runner'},joining,account,{status:'idle'},active,{current:null},{current:false},known,()=>true,mutate,mutate,mutate,mutate,()=>{},v=>notices.push(v),supabase,joinDuel,v=>transitions.push(v),{current:new Set()},{current:new Set()},classifyDuelJoinError,{current:()=>reads.push('recovery')},removeRaceById,isSprintDistance,()=>false,checkingOffer);
  for(const targetDistanceM of [75,undefined,null,'60',0,target===60?100:60]){
   await join({...run,targetDistanceM});
   assert.match(notices.pop(),/nicht gestartet/);
  }
  assert.equal(calls.length,0);assert.equal(joining.current,null);
  const update=new Function('row','checkingOffer','isOpenEventAvailable',
    map.split('// Realtime can arrive before React commits the updated marker list.')[1].split("if (payload.eventType === 'DELETE'")[0]);
  const original={id:run.id,status:'open',host_user_id:run.hostUserId,target_distance_m:target};
  for(const changed of [{target_distance_m:75},{target_distance_m:undefined},{target_distance_m:target===60?100:60},
    {host_user_id:'other'},{status:'matched'},{expires_at:'expired'}]){
    const attempt=join(run);
    assert.equal(checkingOffer.current,run);
    update({...original,...changed},checkingOffer,()=>false);
    update(original,checkingOffer,()=>true);
    await attempt;
    assert.equal(joining.current,null);
    assert.equal(calls.length,0);
    assert.deepEqual(notices.splice(0),['Beitritt wird geprüft …','Angebot geändert. Wähle dein Duell erneut.']);
  }
  const first=join(run);
  update({...original,id:'unrelated',target_distance_m:75},checkingOffer,()=>true);
  update(original,checkingOffer,()=>true);
  await Promise.resolve();assert.equal(joining.current,'race');assert.ok(signal instanceof AbortSignal);
  await join(run);assert.equal(calls.length,1);
  if(retire==='account')account.current=null;
  if(retire==='matched')active.current='race';
  await first;
  assert.equal(signal.aborted,true);assert.equal(joining.current,null);
  assert.deepEqual(markers,[]);assert.equal(known.current.size,0);
  assert.deepEqual(transitions,[]);assert.deepEqual(reads,retire==='none'?['recovery']:[]);
  assert.deepEqual(calls,[{name:'join_duel',args:{duel_id:'race'}}]);
  if(retire==='none')assert.match(notices.at(-1),/Beitritt nicht bestätigt/);
  else assert.deepEqual(notices,['Beitritt wird geprüft …']);
  release({data:row,error:null});await Promise.resolve();await Promise.resolve();
  assert.deepEqual(transitions,[]);
  if(retire==='none'){await join(run);assert.deepEqual(transitions,[row]);assert.equal(calls.length,2);}
  else {await join(run);assert.equal(calls.length,1);}
 }
});

test('a concurrent duel and an incompatible client do not retire a still-open challenge',()=>{
 for (const [message,kind] of [['Existing active duel','active'],['Update RUNNIT for 60 m','upgrade']]) {
  assert.equal(classifyDuelJoinError({code:'23514',message}),kind);
  assert.equal(classifyDuelJoinError({code:'503',message}),'unknown');
 }
});
