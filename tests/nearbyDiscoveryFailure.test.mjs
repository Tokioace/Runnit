import {isSprintDistance} from '../src/lib/sprintDistance.ts';
import {bindDuelAccess} from '../src/lib/duelWriteAccess.ts';
const requestDuelAccess=async()=>({signal:new AbortController().signal,preview:true});
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {retainRaceSnapshot} from '../src/lib/reconcileOpenRaces.ts';
const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
const nearby=map.slice(map.indexOf('// Guests have an empty real challenge feed'),map.indexOf('// A regional view'));
test('optional nickname lookup cannot discard confirmed open races',()=>{
  assert.match(nearby,/let hostUsers: Array<\{ id: string; username: string \}> = \[\];/);
  assert.match(nearby,/if \(hostIds.length > 0\) \{\s*try \{[\s\S]*?if \(!namesError && Array\.isArray\(names\)\) hostUsers = names\.filter\([\s\S]*?\);\s*\} catch \{[\s\S]*?\}\s*\}/);
  assert.match(nearby,/hostUsername: hostById.get\(d.host_user_id\)\?\.username \|\| 'host'/);
  assert.ok(nearby.indexOf('mapped = offers')>nearby.indexOf('A rejected nickname request'));
});
test('nearby transport rejection preserves the last feed and retired accounts cannot publish results',()=>{
  assert.match(nearby,/if \(!isActive \|\| error \|\| !Array\.isArray\(data\)\) return;[^\n]*\n\s*if \(finishAccountRef.current !== authUser.id\) return;/);
  assert.match(nearby,/if \(!isActive \|\| finishAccountRef.current !== authUser.id\) return;/);
  assert.match(nearby,/if \(isActive && finishAccountRef.current === authUser.id\) setOpenRuns/);
  assert.match(nearby,/\} catch \{\s*\/\/ Preserve the last confirmed event feed on transport rejection.\s*\} finally \{/);
});

test('nearby timeout preserves confirmed races and optional nickname timeout permits confirmed markers',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {parseGeographyPoint}=await import('../src/lib/duelLocation.ts');
 const {reconcileOpenRaces}=await import('../src/lib/reconcileOpenRaces.ts');
 const db=readFileSync(new URL('../src/db/getNearbyDuels.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('export async function')).replace('export async function getNearbyDuels(supabase: SupabaseClient, { userLocation, radiusKm }: GetNearbyParams, parentSignal: AbortSignal, access: DuelWriteAccess)','async function getNearbyDuels(supabase, { userLocation, radiusKm }, parentSignal, access)');
 const bounded=(fn,_ms,parent)=>withRequestDeadline(fn,25,parent);
 const getNearbyDuels=new Function('bindDuelAccess','withRequestDeadline',js+'return getNearbyDuels;')(bindDuelAccess,bounded);
 const start=nearby.indexOf('(async () => {'),end=nearby.indexOf('    })();',start);
 assert.ok(start>=0&&end>start);
 const body=nearby.slice(start,end).replace('(async () => {','async function load() {')
  .replace('let mapped: OpenRun[]','let mapped')
  .replace('let hostUsers: Array<{ id: string; username: string }>','let hostUsers')
  .replaceAll('(d: any)','(d)').replace('new Map<string, any>','new Map')
  .replace('} as OpenRun;','};').replace('(run): run is OpenRun =>','(run) =>')+'} return load;';
 const setup=new Function('isSprintDistance','requestDuelAccess','bindDuelAccess','authUser','discoveryCoords','discoveryLoadedRef','setLoadingDuels','setDiscoveryFailed','getNearbyDuels','supabase','finishAccountRef','withRequestDeadline','parseGeographyPoint','isOpenEventAvailable','reconcileOpenRaces','retainRaceSnapshot','knownNonOpenRunIdsRef','setOpenRuns','const street=false; let isActive = true; const controller = new AbortController(), offerRevision={current:0}, revision=0, nearbyFlight={current:controller.signal};'+body);
 for(const scenario of ['nearby','names','retired']){
  const account={current:'runner'},loading=[],failed=[],publications=[],calls=[],signals=[];
  const point={lat:48,lng:9},prior=[{id:'confirmed',hostUserId:'other'}];
  const row={id:'race',host_user_id:'rival',status:'open',target_distance_m:60,location:'SRID=4326;POINT(9 48)'};
  let release,markStarted;
  const started=new Promise(resolve=>{markStarted=resolve;});
  const stall=signal=>{signals.push(signal);assert.ok(signal instanceof AbortSignal);return new Promise(resolve=>{release=resolve;markStarted();});};
  const supabase={rpc:(name,args)=>({abortSignal:signal=>{
   calls.push(name);assert.equal(name,'get_duels_nearby');assert.deepEqual(args,{lat:48,lng:9,radius_km:5});
   assert.ok(signal instanceof AbortSignal);
   return scenario==='nearby'?stall(signal):Promise.resolve({data:[row],error:null});
  }}),from:table=>{
   assert.equal(table,'users');calls.push('names');
   const q={select:()=>q,in:(key,ids)=>{assert.equal(key,'id');assert.deepEqual(ids,['rival']);return q;},abortSignal:stall};
   return q;
  }};
  const loaded={current:false};
  const load=setup(isSprintDistance,requestDuelAccess,bindDuelAccess,{id:'runner'},point,loaded,v=>loading.push(v),v=>failed.push(v),getNearbyDuels,supabase,account,bounded,parseGeographyPoint,()=>true,reconcileOpenRaces,retainRaceSnapshot,{current:new Set()},fn=>publications.push(fn(prior)));
  const pending=load();await started;
  if(scenario==='retired')account.current=null;
  await pending;
  assert.equal(signals.length,1);assert.equal(signals[0].aborted,true);
  assert.deepEqual(calls,scenario==='nearby'?['get_duels_nearby']:['get_duels_nearby','names']);
  assert.deepEqual(failed,scenario==='retired'?[]:[scenario==='nearby']);
  assert.deepEqual(loading,[true,false]);assert.equal(loaded.current,true);
  if(scenario==='names'){
   assert.equal(publications.length,1);
   assert.equal(publications[0][0].id,'race');
   assert.equal(publications[0][0].hostUsername,'host');
   assert.equal(publications[0][0].targetDistanceM,60);
  }else assert.deepEqual(publications,[]);
  release({data:scenario==='nearby'?[row]:[{id:'rival',username:'late'}],error:null});
  await Promise.resolve();await Promise.resolve();
  assert.equal(publications.length,scenario==='names'?1:0);
  assert.deepEqual(prior,[{id:'confirmed',hostUserId:'other'}]);
 }
});

test('only confirmed nearby lists replace markers; malformed optional nicknames fall back without losing races',async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {parseGeographyPoint}=await import('../src/lib/duelLocation.ts');
 const {reconcileOpenRaces}=await import('../src/lib/reconcileOpenRaces.ts');
 const start=nearby.indexOf('(async () => {'),end=nearby.indexOf('    })();',start);
 assert.ok(start>=0&&end>start);
 const body=nearby.slice(start,end).replace('(async () => {','async function load() {')
  .replace('let mapped: OpenRun[]','let mapped')
  .replace('let hostUsers: Array<{ id: string; username: string }>','let hostUsers')
  .replaceAll('(d: any)','(d)').replace('new Map<string, any>','new Map')
  .replace('} as OpenRun;','};').replace('(run): run is OpenRun =>','(run) =>')+'} return load;';
 const setup=new Function('isSprintDistance','requestDuelAccess','bindDuelAccess','authUser','discoveryCoords','discoveryLoadedRef','setLoadingDuels','setDiscoveryFailed','getNearbyDuels','supabase','finishAccountRef','withRequestDeadline','parseGeographyPoint','isOpenEventAvailable','reconcileOpenRaces','retainRaceSnapshot','knownNonOpenRunIdsRef','setOpenRuns','const street=false; let isActive = true; const controller = new AbortController(), offerRevision={current:0}, revision=0, nearbyFlight={current:controller.signal};'+body);
 const prior=[{id:'confirmed',hostUserId:'other'}];
 for(const target of [50,60,100]){
  const row={id:'race',host_user_id:'rival',status:'open',target_distance_m:target,location:'SRID=4326;POINT(9 48)'};
  let data,names,reads=0;
  const published=[],failed=[];
  const requested=[];
  const q={select:()=>q,in:(_,ids)=>{requested.push(ids);return q;},abortSignal:()=>Promise.resolve({data:names,error:null})};
  const load=setup(isSprintDistance,requestDuelAccess,bindDuelAccess,{id:'runner'},{lat:48,lng:9},{current:true},()=>{},v=>failed.push(v),async()=>({data,error:null}),{from:()=>{reads++;return q;}},{current:'runner'},withRequestDeadline,parseGeographyPoint,()=>true,reconcileOpenRaces,retainRaceSnapshot,{current:new Set()},fn=>published.push(fn(prior)));
  for(const invalid of [null,undefined,{},false,0,'']){
   data=invalid;await load();assert.equal(failed.pop(),true);assert.equal(published.length,0);assert.equal(reads,0);
  }
  data=[];await load();assert.equal(failed.pop(),false);assert.deepEqual(published.pop(),[]);
  data=[75,0,null,undefined,'60'].map((target_distance_m,i)=>({...row,id:'bad'+i,host_user_id:'unknown'+i,target_distance_m,max_distance_km:0.06}));
  await load();assert.equal(reads,0);assert.deepEqual(published.pop(),[]);
  data.push(row);await load();assert.deepEqual(requested,[['rival']]);assert.deepEqual(published.pop().map(r=>r.id),['race']);
  data=[row];
  for(const invalid of [null,{},'bad',[null,{id:'rival',username:7}]]){
   names=invalid;await load();const rows=published.pop();
   assert.equal(rows[0].id,'race');assert.equal(rows[0].hostUsername,'host');assert.equal(rows[0].targetDistanceM,target);
  }
  names=[null,{id:'rival',username:'Rival'}];await load();
  assert.equal(published.pop()[0].hostUsername,'Rival');
 }
});


test('retired nearby discovery aborts both transport stages without publishing or clearing successor loading',async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const db=readFileSync(new URL('../src/db/getNearbyDuels.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('export async function')).replace('export async function getNearbyDuels(supabase: SupabaseClient, { userLocation, radiusKm }: GetNearbyParams, parentSignal: AbortSignal, access: DuelWriteAccess)','async function getNearbyDuels(supabase, { userLocation, radiusKm }, parentSignal, access)');
 const getNearbyDuels=new Function('bindDuelAccess','withRequestDeadline',js+'return getNearbyDuels;')(bindDuelAccess,withRequestDeadline);
 const start=nearby.indexOf('  useEffect(() => {'),end=nearby.lastIndexOf('  }, [discoveryCoords');
 assert.ok(start>=0&&end>start);
 const close=nearby.indexOf(']);',end)+3;
 const body=nearby.slice(start,close)
  .replace('let mapped: OpenRun[]','let mapped')
  .replace('let hostUsers: Array<{ id: string; username: string }>','let hostUsers')
  .replaceAll('(d: any)','(d)').replace('new Map<string, any>','new Map')
  .replace('} as OpenRun;','};').replace('(run): run is OpenRun =>','(run) =>');
 assert.match(body,/return \(\) => \{ isActive = false; controller.abort\(\); \}/);
 assert.match(body,/getNearbyDuels\(supabase, \{ userLocation: discoveryCoords, radiusKm: 5 \}, controller.signal, access\)/);
 assert.match(body,/\.in\('id', hostIds\), access\).abortSignal\(signal\), undefined, controller.signal\)/);
 for(const stage of ['nearby','names']){
  const signals=[],calls=[],publications=[],failed=[],loading=[];
  let release,started,cleanup;
  const waiting=new Promise(resolve=>{started=resolve;});
  const row={id:'race',host_user_id:'rival',status:'open',target_distance_m:60,location:'SRID=4326;POINT(9 48)'};
  const stall=signal=>{signals.push(signal);return new Promise(resolve=>{release=resolve;started();});};
  const supabase={rpc:name=>({abortSignal:signal=>{calls.push(name);return stage==='nearby'?stall(signal):Promise.resolve({data:[row],error:null});}}),from:table=>{
   calls.push(table);const q={select:()=>q,in:()=>q,abortSignal:stall};return q;
  }};
  const loaded={current:false};
  new Function('isSprintDistance','requestDuelAccess','bindDuelAccess','useEffect','authUser','discoveryCoords','discoveryLoadedRef','setLoadingDuels','setDiscoveryFailed','getNearbyDuels','supabase','finishAccountRef','withRequestDeadline','parseGeographyPoint','isOpenEventAvailable','reconcileOpenRaces','retainRaceSnapshot','knownNonOpenRunIdsRef','setOpenRuns','discoveryRefreshTick','const street=false, offerRevision={current:0}, nearbyFlight={current:null}, lastNearbyRead={current:-Infinity};'+body)(
   isSprintDistance,requestDuelAccess,bindDuelAccess,fn=>{cleanup=fn();},{id:'runner'},{lat:48,lng:9},loaded,v=>loading.push(v),v=>failed.push(v),getNearbyDuels,supabase,{current:'runner'},withRequestDeadline,()=>({lat:48,lng:9}),()=>true,(_,rows)=>rows,retainRaceSnapshot,{current:new Set()},v=>publications.push(v),0);
  await waiting;cleanup();
  assert.equal(signals.length,1);assert.equal(signals[0].aborted,true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(failed,[]);
  assert.deepEqual(loading,[true]);assert.equal(loaded.current,false);
  assert.deepEqual(publications,[]);
  assert.deepEqual(calls,stage==='nearby'?['get_duels_nearby']:['get_duels_nearby','users']);
  release({data:stage==='nearby'?[row]:[{id:'rival',username:'late'}],error:null});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(publications,[]);assert.deepEqual(loading,[true]);
 }
});
