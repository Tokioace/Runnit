import {isSprintDistance} from '../src/lib/sprintDistance.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {removeRaceById,upsertRealtimeOpenRace} from '../src/lib/reconcileOpenRaces.ts';

const race={id:'a',hostUserId:'host-id',hostUsername:'host',distanceMeters:50,
 location:{lat:48,lng:9},createdAt:'created',expiresAt:'expiry',targetDistanceM:50};
const peer={...race,id:'b'};
const previous=[race,peer];
test('irrelevant and repeated retirement keep all three feed references',()=>{
 assert.strictEqual(removeRaceById(previous,'missing'),previous);
 const removed=removeRaceById(previous,'a');
 assert.deepEqual(removed,[peer]);assert.strictEqual(removed[0],peer);
 assert.strictEqual(removeRaceById(removed,'a'),removed);
 assert.deepEqual(removeRaceById([race,peer,race],'a'),[peer]);
 assert.deepEqual(previous,[race,peer]);
});
test('equivalent realtime marker snapshots retain state; every displayed field can still change',()=>{
 assert.strictEqual(upsertRealtimeOpenRace(previous,{...race,location:{...race.location}}),previous);
 const updates=[{hostUserId:'other'},{hostUsername:'new name'},{distanceMeters:75},
 {location:{lat:49,lng:9}},{location:{lat:48,lng:10}},
 {createdAt:'new created'},{expiresAt:'new expiry'},{targetDistanceM:75},{targetDistanceM:undefined}];
 for(const patch of updates){
  const updated={...race,...patch};
  const next=upsertRealtimeOpenRace(previous,updated);
  assert.notStrictEqual(next,previous);assert.strictEqual(next[0],updated);
  assert.strictEqual(next[1],peer);
 }
 const newcomer={...race,id:'c'};
 assert.deepEqual(upsertRealtimeOpenRace(previous,newcomer),[race,peer,newcomer]);
 assert.deepEqual(previous,[race,peer]);
});
test('realtime marker changes remain behind existing retirement expiry location and radius guards',()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const block=source.slice(source.indexOf('setOpenRuns((prev) => {'),source.indexOf('.subscribe(status =>'));
 assert.match(block,/knownNonOpenRunIdsRef.current.has\(row.id\)\) \{\s*return removeRaceById\(prev, row.id\)/);
 assert.match(block,/!isOpenEventAvailable\(row.expires_at\)\) \{\s*return removeRaceById\(prev, row.id\)/);
 assert.match(block,/if \(!location\) return target \? prev : removeRaceById\(prev, row.id\);/);
 assert.match(block,/haversineM\(gps.lat, gps.lng, location.lat, location.lng\) > 5_000\)\) \{\s*return removeRaceById\(prev, row.id\)/);
 assert.match(block,/return upsertRealtimeOpenRace\(prev, updated\)/);
 assert.doesNotMatch(block,/const copy = \[\.\.\.prev\]/);
});

test('realtime retires stale sprint markers when the target is missing or invalid and permits later valid updates',()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const block=source.slice(source.indexOf('setOpenRuns((prev) => {'),source.indexOf('.subscribe(status =>'))
  .split('\n        }\n      )')[0].replace('const updated: OpenRun','const updated');
 const update=new Function('isSprintDistance','removeRaceById','upsertRealtimeOpenRace','row','setOpenRuns',`
   const payload={eventType:'UPDATE'},knownNonOpenRunIdsRef={current:new Set()},isOpenEventAvailable=()=>true;
   const parseGeographyPoint=value=>value,authUser={id:'owner'},liveUserCoordsRef={current:row.location},haversineM=()=>0,street=false;
   `+block).bind(null,isSprintDistance,removeRaceById,upsertRealtimeOpenRace);
 const row={id:'a',status:'open',host_user_id:'rival',location:race.location,max_distance_km:0.06};
 for(const target_distance_m of [undefined,null,75,0,'60']){
  let snapshot=previous;
  const set=apply=>{snapshot=apply(snapshot)};
  update({...row,target_distance_m},set);assert.deepEqual(snapshot,[peer]);
  update({...row,target_distance_m,host_user_id:'owner'},set);
  assert.equal(snapshot[1].distanceMeters,0);assert.equal(snapshot[1].targetDistanceM,0);
  update({...row,target_distance_m:60},set);
  assert.equal(snapshot[1].distanceMeters,60);assert.equal(snapshot[1].targetDistanceM,60);
  update({...row,target_distance_m,location:null},set);assert.deepEqual(snapshot,[peer]);
 }
});

test('an incomplete open offer invalidates stale requests and schedules a coalesced replacement',()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const block=source.slice(source.indexOf('// An incomplete open update'),source.indexOf('// Do not invent a 3-second countdown'));
 const apply=new Function('row','offerRevision','isSprintDistance','setRegionalRuns','removeRaceById','setSelectedRunId','refreshOffers',block);
 const revision={current:0};
 let selected='a',regional=previous,queued=0;
 for(const target_distance_m of [60,undefined]){
  apply({status:'open',id:'a',target_distance_m},revision,isSprintDistance,
   f=>{regional=f(regional)},removeRaceById,f=>{selected=f(selected)},()=>queued++);
  const valid=target_distance_m===60;
  assert.equal(queued,valid?0:1);
  assert.equal(revision.current,queued);
  assert.equal(selected,valid?'a':null);
  assert.deepEqual(regional,valid?previous:[peer]);
 }
});
