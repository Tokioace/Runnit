import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
const nearby=map.slice(map.indexOf('// Guests have an empty real challenge feed'),map.indexOf('// A regional view'));
test('optional nickname lookup cannot discard confirmed open races',()=>{
  assert.match(nearby,/let hostUsers: Array<\{ id: string; username: string \}> = \[\];/);
  assert.match(nearby,/if \(hostIds.length > 0\) \{\s*try \{[\s\S]*?if \(!namesError && names\) hostUsers = names;\s*\} catch \{[\s\S]*?\}\s*\}/);
  assert.match(nearby,/hostUsername: hostById.get\(d.host_user_id\)\?\.username \|\| 'host'/);
  assert.ok(nearby.indexOf('mapped = data')>nearby.indexOf('A rejected nickname request'));
});
test('nearby transport rejection preserves the last feed and retired accounts cannot publish results',()=>{
  assert.match(nearby,/if \(!isActive \|\| error\) return;[^\n]*\n\s*if \(finishAccountRef.current !== authUser.id\) return;/);
  assert.match(nearby,/if \(!isActive \|\| finishAccountRef.current !== authUser.id\) return;/);
  assert.match(nearby,/if \(isActive && finishAccountRef.current === authUser.id\) setOpenRuns/);
  assert.match(nearby,/\} catch \{\s*\/\/ Preserve the last confirmed event feed on transport rejection.\s*\} finally \{/);
});

test('nearby timeout preserves confirmed races and optional nickname timeout permits confirmed markers',{timeout:3000},async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const {parseGeographyPoint}=await import('../src/lib/duelLocation.ts');
 const {reconcileOpenRaces}=await import('../src/lib/reconcileOpenRaces.ts');
 const db=readFileSync(new URL('../src/db/getNearbyDuels.ts',import.meta.url),'utf8');
 const js=db.slice(db.indexOf('export async function')).replace('export async function getNearbyDuels(supabase: SupabaseClient, { userLocation, radiusKm }: GetNearbyParams)','async function getNearbyDuels(supabase, { userLocation, radiusKm })');
 const bounded=fn=>withRequestDeadline(fn,25);
 const getNearbyDuels=new Function('withRequestDeadline',js+'return getNearbyDuels;')(bounded);
 const start=nearby.indexOf('(async () => {'),end=nearby.indexOf('    })();',start);
 assert.ok(start>=0&&end>start);
 const body=nearby.slice(start,end).replace('(async () => {','async function load() {')
  .replace('let mapped: OpenRun[]','let mapped')
  .replace('let hostUsers: Array<{ id: string; username: string }>','let hostUsers')
  .replaceAll('(d: any)','(d)').replace('new Map<string, any>','new Map')
  .replace('} as OpenRun;','};').replace('(run): run is OpenRun =>','(run) =>')+'} return load;';
 const setup=new Function('authUser','discoveryCoords','discoveryLoadedRef','setLoadingDuels','getNearbyDuels','supabase','finishAccountRef','withRequestDeadline','parseGeographyPoint','isOpenEventAvailable','reconcileOpenRaces','knownNonOpenRunIdsRef','setOpenRuns','let isActive = true;'+body);
 for(const scenario of ['nearby','names','retired']){
  const account={current:'runner'},loading=[],publications=[],calls=[],signals=[];
  const point={lat:48,lng:9},prior=[{id:'confirmed',hostUserId:'other'}];
  const row={id:'race',host_user_id:'rival',status:'open',target_distance_m:75,location:'SRID=4326;POINT(9 48)'};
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
  const load=setup({id:'runner'},point,loaded,v=>loading.push(v),getNearbyDuels,supabase,account,bounded,parseGeographyPoint,()=>true,reconcileOpenRaces,{current:new Set()},fn=>publications.push(fn(prior)));
  const pending=load();await started;
  if(scenario==='retired')account.current=null;
  await pending;
  assert.equal(signals.length,1);assert.equal(signals[0].aborted,true);
  assert.deepEqual(calls,scenario==='nearby'?['get_duels_nearby']:['get_duels_nearby','names']);
  assert.deepEqual(loading,[true,false]);assert.equal(loaded.current,true);
  if(scenario==='names'){
   assert.equal(publications.length,1);
   assert.equal(publications[0][0].id,'race');
   assert.equal(publications[0][0].hostUsername,'host');
   assert.equal(publications[0][0].targetDistanceM,75);
  }else assert.deepEqual(publications,[]);
  release({data:scenario==='nearby'?[row]:[{id:'rival',username:'late'}],error:null});
  await Promise.resolve();await Promise.resolve();
  assert.equal(publications.length,scenario==='names'?1:0);
  assert.deepEqual(prior,[{id:'confirmed',hostUserId:'other'}]);
 }
});
