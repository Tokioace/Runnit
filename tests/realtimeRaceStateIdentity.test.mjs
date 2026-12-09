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
 assert.match(block,/if \(!location\) return prev;/);
 assert.match(block,/haversineM\(gps.lat, gps.lng, location.lat, location.lng\) > 5_000\)\) \{\s*return removeRaceById\(prev, row.id\)/);
 assert.match(block,/return upsertRealtimeOpenRace\(prev, updated\)/);
 assert.doesNotMatch(block,/const copy = \[\.\.\.prev\]/);
});
