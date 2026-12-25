import {legacySprint60} from '../src/lib/legacySprint60.ts';
import { isSprintDistance } from '../src/lib/sprintDistance.ts';
import { bindDuelAccess } from '../src/lib/duelWriteAccess.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
async function requestDuelAccess(authUser){
 assert.equal(authUser.id,'runner');
 return {signal:new AbortController().signal,preview:true};
}
const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('host dialog acquires a synchronous submission guard before rendering the busy state',()=>{
 const dialog=map.slice(map.indexOf('function HostRunDialog('),map.indexOf('// Authentication modal'));
 assert.match(dialog,/const submittingRef = useRef\(false\);/);
 assert.match(dialog,/const submitHost = async \(\) => \{\s*if \(unavailable\) return;\s*if \(submittingRef.current\) return;\s*submittingRef.current = true;\s*setSubmitting\(true\);/);
 assert.match(dialog,/await onHost\(distance\);\s*onClose\(\);/);
 assert.match(dialog,/finally \{\s*submittingRef.current = false;\s*setSubmitting\(false\);/);
});
test('host creation checks the account before preflight and after each network boundary',()=>{
 const host=map.slice(map.indexOf('const handleHostRun ='),map.indexOf('const handleCancelHostedRun ='));
 assert.match(host,/if \(!authUser \|\| finishAccountRef.current !== authUser.id\) \{/);
 assert.match(host,/await withRequestDeadline\(signal => supabase[\s\S]*?\.limit\(1\)\.abortSignal\(signal\)\);\s*if \(finishAccountRef.current !== authUser.id\) return;\s*if \(activeCheckError\)/);
 assert.match(host,/const access = await requestDuelAccess\(authUser\);\s*if \(finishAccountRef.current !== authUser.id\) return;\s*if \(hasConfirmedOrJoiningDuel\(\)\) throw new Error/);
 assert.ok(host.indexOf('await requestDuelAccess')<host.indexOf('const latestCoords'));
 assert.match(host,/targetDistanceM: distanceMeters,\s*\}, access\);\s*if \(finishAccountRef.current !== authUser.id\) return;/);
});
test('latest GPS radius is rechecked after successful preflight before inserting the event',()=>{
 const host=map.slice(map.indexOf('const handleHostRun ='),map.indexOf('const handleCancelHostedRun ='));
 assert.match(host,/const latestCoords = liveUserCoordsRef.current;\s*if \(!latestCoords \|\| !canHostAt\(latestCoords, hostLocation\)\) \{[\s\S]*?throw new Error\([^)]*\);\s*\}\s*awaitingCreation = true;\s*const \{ data, error \} = await createDuel/);
 assert.ok(host.indexOf('if (activeHosted.length)')<host.indexOf('const latestCoords'));
 assert.match(map,/liveUserCoordsRef.current = userCoords;/);
});

test('confirmed participant matches and pending joins block host setup and submission',()=>{
 const setup=map.slice(map.indexOf('const hasConfirmedOrJoiningDuel ='),map.indexOf('const handleHostRun ='));
 assert.match(setup,/const hasConfirmedOrJoiningDuel = \(\) => joiningRunRef.current !== null \|\| awaitingFinish\(\) \|\|\s*\(activeDuelIdRef.current !== null &&\s*activeDuelIdRef.current !== unconfirmedRecoveryHintRef.current\);/);
 assert.match(setup,/if \(race.status !== 'idle' \|\| hasConfirmedOrJoiningDuel\(\)\) \{[\s\S]*?return;\s*\}/);
 const host=map.slice(map.indexOf('const handleHostRun ='),map.indexOf('const handleCancelHostedRun ='));
 assert.match(host,/if \(race.status !== 'idle' \|\| hasConfirmedOrJoiningDuel\(\)\) \{\s*throw new Error/);
 const preflight=host.indexOf('if (activeCheckError)');
 const recheck=host.indexOf('if (hasConfirmedOrJoiningDuel())');
 const create=host.indexOf('await createDuel');
 assert.ok(preflight>=0 && recheck>preflight && create>recheck);
});

test('host creation owns a synchronous lock until all requests settle and joining respects it',()=>{
 const host=map.slice(map.indexOf('const handleHostRun ='),map.indexOf('const handleCancelHostedRun ='));
 const join=map.slice(map.indexOf('const handleJoinRun ='),map.indexOf('// Both views use the exact same secure callbacks'));
 assert.match(map,/const hostingRunPendingRef = useRef\(false\)/);
 assert.match(host,/if \(hostingRunPendingRef.current\) throw new Error\([^\n]+\);\s*hostingRunPendingRef.current = true;\s*try \{/);
 assert.ok(host.indexOf('hostingRunPendingRef.current = true;')<host.indexOf('await withRequestDeadline'));
 assert.match(host,/finally \{\s*hostingRunPendingRef.current = false;\s*\}/);
 assert.match(map,/const openHostRunAt = \(point: Coordinates\) => \{\s*if \(!requireRaceAccount\(\)\) return;\s*if \(hostingRunPendingRef.current\) return;/);
 assert.match(join,/if \(hostingRunPendingRef.current\) \{\s*setRaceNotice\([^\n]+\);\s*return;\s*\}/);
 assert.ok(join.indexOf('if (hostingRunPendingRef.current)')<join.indexOf('joiningRunRef.current = run.id;'));
});

test('failed creation reconciles owned events without retrying or claiming success',()=>{
 const host=map.slice(map.indexOf('const handleHostRun ='),map.indexOf('const handleCancelHostedRun ='));
 const recovery=host.slice(host.lastIndexOf('} catch (error) {'));
 assert.match(recovery,/if \(finishAccountRef.current === authUser.id\) \{\s*hostedCreationRevisionRef.current \+= 1;\s*if \(streetRace\) setHostRecheck\(hostedCreationRevisionRef.current\);\s*requestHostedDiscoveryRef.current\?\.\(\);[\s\S]*?if \(!street && streetRace && awaitingCreation\)[\s\S]*?RUNNIT_HOST_UNCONFIRMED[\s\S]*?\}\s*throw error;\s*\} finally \{\s*hostingRunPendingRef.current = false;/);
 assert.doesNotMatch(recovery,/createDuel\(|setOpenRuns\(|setHostedOpenDuels\(|setRaceNotice\(/);
 assert.equal((host.match(/await createDuel\(/g)??[]).length,1);
});

test('host preflight and creation timeouts release the lock without publishing or automatically retrying an event',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {toGeographyPoint}=await import('../src/lib/duelLocation.ts');
 const {canHostAt}=await import('../src/lib/mapHostPlacement.ts');
 const db=readFileSync(new URL('../src/db/createDuel.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('export async function')).replace('export async function createDuel(','async function createDuel(').replace('supabase: SupabaseClient','supabase').replace('}: CreateDuelParams','}').replace('access: DuelWriteAccess','access');
 const bounded=(fn,_timeout,parent)=>withRequestDeadline(fn,25,parent);
 const createDuel=new Function('withRequestDeadline','toGeographyPoint','isSprintDistance','bindDuelAccess',js+'return createDuel;')(bounded,toGeographyPoint,isSprintDistance,bindDuelAccess);
 const host=map.slice(map.indexOf('const handleHostRun ='),map.indexOf('const handleCancelHostedRun =')).replace('(distanceMeters: number)','(distanceMeters)').replace('const created: OpenRun','const created');
 const setup=new Function('isSprintDistance','legacySprint60','requestDuelAccess','requireRaceAccount','authUser','finishAccountRef','race','hasConfirmedOrJoiningDuel','userCoords','hostLocation','currentUser','canHostAt','hostingRunPendingRef','supabase','withRequestDeadline','liveUserCoordsRef','createDuel','knownNonOpenRunIdsRef','setDiscoveryRefreshTick','setRaceNotice','isOpenEventAvailable','hostedCreationRevisionRef','setOpenRuns','setHostedOpenDuels','setHostedDuelsLoadError','requestHostedDiscoveryRef','street','setSelectedRunId','setArcadeMapView','setHostRecheck','plan','window','streetRace','document','mapGpsQuality','hostFix',host+'return handleHostRun;').bind(null,isSprintDistance,legacySprint60,requestDuelAccess);
 for(const target of [50,60,100])for(const stalled of ['preflight','insert'])for(const retired of [false,true]){
  const account={current:'runner'},lock={current:false},revision={current:0},calls=[],writes=[],published=[],recoveries=[],notices=[];
  const point={lat:48,lng:9};
  const row={id:'race',host_user_id:'runner',status:'open',target_distance_m:target,created_at:'2026-12-08T21:30:00Z',expires_at:'2026-12-08T22:30:00Z'};
  let release,signal,markStarted;
  const started=new Promise(resolve=>{markStarted=resolve;});
  let stalledOnce=false;
  const query=(kind,s)=>{
   calls.push(kind);
   if(kind===stalled&&!stalledOnce){
    stalledOnce=true;signal=s;
    return new Promise(resolve=>{release=resolve;markStarted();});
   }
   return Promise.resolve({data:kind==='preflight'?[]:row,error:null});
  };
  const supabase={from:table=>{
   assert.equal(table,'duels');
   let kind='preflight',s;
   const q={select:()=>q,eq:()=>q,in:()=>q,limit:()=>q,insert:args=>{kind='insert';writes.push(args);return q;},abortSignal:value=>{s=value;return q;},single:()=>query(kind,s),then:(resolve,reject)=>query(kind,s).then(resolve,reject)};
   return q;
  }};
  const hostRun=setup(()=>true,{id:'runner'},account,{status:'idle'},()=>false,point,point,{username:'runner'},canHostAt,lock,supabase,bounded,{current:point},createDuel,{current:new Set()},()=>{},v=>notices.push(v),()=>true,revision,fn=>published.push(fn([])),fn=>published.push(fn([])),()=>{}, {current:()=>recoveries.push('read')},false,undefined,undefined,undefined,undefined,{location:{search:''}},false);
  const first=hostRun(target);
  await started;
  assert.equal(lock.current,true);assert.ok(signal instanceof AbortSignal);
  await assert.rejects(hostRun(target),/bereits gespeichert/);
  if(retired)account.current=null;
  await assert.rejects(first,/Request deadline exceeded/);
  assert.equal(signal.aborted,true);assert.equal(lock.current,false);
  assert.deepEqual(calls,stalled==='preflight'?['preflight']:['preflight','insert']);
  assert.equal(writes.length,stalled==='preflight'?0:1);
  assert.deepEqual(published,[]);assert.deepEqual(notices,[]);
  assert.deepEqual(recoveries,retired?[]:['read']);
  assert.equal(revision.current,retired?0:1);
  release({data:stalled==='preflight'?[]:row,error:null});
  await Promise.resolve();await Promise.resolve();
  assert.deepEqual(published,[]);assert.equal(writes.length,stalled==='preflight'?0:1);
  if(retired){await assert.rejects(hostRun(target),/Anmeldung erforderlich/);continue;}
  // Explicit retry still performs the existing server preflight; a successful
  // response may only publish the confirmed matching owner and distance.
  await hostRun(target);
  assert.equal(lock.current,false);assert.equal(published.length,2);
  assert.equal(published[0][0].id,'race');
  assert.equal(published[0][0].targetDistanceM,target);
  assert.deepEqual(writes.at(-1),{host_user_id:'runner',location:'SRID=4326;POINT(9 48)',max_distance_km:1,target_distance_m:target,status:'open'});
  if(stalled==='insert')assert.deepEqual(writes[0],writes[1]);
 }
});

test('host preflight, like Ghost preparation, requires a confirmed empty list before dispatching an insert', async () => {
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const host=map.slice(map.indexOf('const handleHostRun ='),map.indexOf('const handleCancelHostedRun =')).replace('(distanceMeters: number)','(distanceMeters)').replace('const created: OpenRun','const created');
 const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 assert.match(ghost,/if \(duelsError \|\| !Array\.isArray\(activeDuels\)\)/);
 assert.match(host,/if \(!Array\.isArray\(activeHosted\)\) throw new Error/);
 assert.ok(host.indexOf('if (!Array.isArray(activeHosted))')<host.indexOf('await createDuel'));
 const setup=new Function('isSprintDistance','legacySprint60','requestDuelAccess','requireRaceAccount','authUser','finishAccountRef','race','hasConfirmedOrJoiningDuel','userCoords','hostLocation','currentUser','canHostAt','hostingRunPendingRef','supabase','withRequestDeadline','liveUserCoordsRef','createDuel','knownNonOpenRunIdsRef','setDiscoveryRefreshTick','setRaceNotice','isOpenEventAvailable','hostedCreationRevisionRef','setOpenRuns','setHostedOpenDuels','setHostedDuelsLoadError','requestHostedDiscoveryRef','street','setSelectedRunId','setArcadeMapView','setHostRecheck','plan','window','streetRace','document','mapGpsQuality','hostFix',host+'return handleHostRun;').bind(null,isSprintDistance,legacySprint60,requestDuelAccess);
 for(const preview of [true,false])for(const target of [50,60,100]){
  const lock={current:false},point={lat:48,lng:9},writes=[],published=[],recoveries=[];
  let data;
  const q={select:()=>q,eq:()=>q,in:()=>q,limit:()=>q,abortSignal:()=>Promise.resolve({data,error:null})};
  const selection=[],views=[],rechecks=[];
  const location={search:''}, doc={hidden:false}, latest={current:point};
  let validFixes=Infinity;
  const inspect=fix=>({issue:fix===point && validFixes-->0?'ready':'stale'});
  const run=setup(()=>true,{id:'runner'},{current:'runner'},{status:'idle'},()=>false,point,point,{username:'runner'},()=>true,lock,{from:()=>q},withRequestDeadline,{current:point},async(_,args,access)=>{assert.equal(access.preview,true);assert.equal(access.signal.aborted,false);writes.push(args);return {data:{id:'race',status:'open',host_user_id:'runner',target_distance_m:target,expires_at:'2027-01-01T00:00:00Z'},error:null};},{current:new Set()},()=>{},()=>{},()=>true,{current:0},fn=>published.push(fn([])),fn=>published.push(fn([])),()=>{},{current:()=>recoveries.push('read')},preview,id=>selection.push(id),view=>views.push(view),n=>rechecks.push(n),undefined,{location},true,doc,inspect,latest);
  for(const invalid of [null,undefined,{},false,0,'']){
   data=invalid;
   await assert.rejects(run(target),/Aktive Rennen konnten nicht geprüft werden/);
   assert.equal(lock.current,false);
   assert.equal(writes.length,0);
   assert.deepEqual(published,[]);
  }
  data=[{id:'existing'}];
  await assert.rejects(run(target),/bereits ein aktives Event/);
  assert.equal(writes.length,0);
  assert.equal(recoveries.length,7);
  assert.deepEqual(rechecks,[1,2,3,4,5,6,7]);
  assert.deepEqual(selection,[]);
  assert.deepEqual(views,[]);
  data=[];
  if (!preview) {
   location.search='?private=1';
   await assert.rejects(run(target),/privater Termin/);
   location.search='';
   validFixes=0;
   await assert.rejects(run(target),/Aktualisiere GPS/);
   validFixes=1;
   await assert.rejects(run(target),/GPS erneut prüfen/);
   validFixes=Infinity;
   doc.hidden=true;
   await assert.rejects(run(target),/GPS erneut prüfen/);
   doc.hidden=false;
   assert.equal(writes.length,0);
   assert.equal(lock.current,false);
  }
  await run(target);
  assert.equal(rechecks.length,preview?7:9);
  assert.deepEqual(selection,['race']);
  assert.deepEqual(views,['list']);
  assert.equal(writes.length,1);
  assert.equal(published.length,2);
  assert.equal(lock.current,false);
 }
});
