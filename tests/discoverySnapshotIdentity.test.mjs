import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {retainRaceSnapshot,reconcileOpenRaces,upsertRealtimeOpenRace} from '../src/lib/reconcileOpenRaces.ts';
const regional={id:'a',location:{lat:48,lng:9},expiresAt:'future'};
const hosted={...regional,hostUserId:'host',createdAt:null,distanceMeters:50};
const open={...hosted,hostUsername:'Runner',createdAt:'created',targetDistanceM:50};
const copy=row=>({...row,location:row.location&&{...row.location}});
test('all three confirmed discovery feeds keep their existing array only for identical ordered snapshots',()=>{
 for(const item of [regional,hosted,open,{...hosted,location:null},{...hosted,location:undefined}]){
  const previous=Object.freeze([Object.freeze(item),Object.freeze({...item,id:'b'})]);
  const next=previous.map(copy);
  assert.strictEqual(retainRaceSnapshot(previous,next),previous);
  const reordered=[next[1],next[0]];
  assert.strictEqual(retainRaceSnapshot(previous,reordered),reordered);
  const removed=[next[1]];
  assert.strictEqual(retainRaceSnapshot(previous,removed),removed);
  const empty=[];
  assert.strictEqual(retainRaceSnapshot(previous,empty),empty);
  assert.strictEqual(retainRaceSnapshot(empty,[]),empty);
 }
});
test('all visible fields, including nullable hosted geometry and changed nicknames, invalidate stale snapshots',()=>{
 const previous=[open];
 for(const patch of [{id:'b'},{hostUserId:'other'},{hostUsername:'host'},{distanceMeters:75},
 {location:{lat:49,lng:9}},{location:{lat:48,lng:10}},{location:null},{location:undefined},
 {createdAt:null},{expiresAt:null},{targetDistanceM:100}]){
  const next=[{...open,...patch}];
  assert.strictEqual(retainRaceSnapshot(previous,next),next);
 }
 const absent=[{...hosted,location:undefined}],nullGeometry=[{...hosted,location:null}];
 assert.strictEqual(retainRaceSnapshot(absent,nullGeometry),nullGeometry);
 const own={...open,id:'mine',hostUserId:'self'};
 const feed=[own,open], refreshed=reconcileOpenRaces(feed,[copy(open)],'self');
 assert.strictEqual(retainRaceSnapshot(feed,refreshed),feed);
 assert.strictEqual(upsertRealtimeOpenRace(feed,copy(open)),feed);
});
test('map applies identity retention only after the existing confirmed snapshot guards',()=>{
 const s=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const nearby=s.slice(s.indexOf('// Guests have an empty real challenge feed'),s.indexOf('// A regional view'));
 assert.match(nearby,/if \(isActive && finishAccountRef.current === authUser.id\) setOpenRuns\(previous => retainRaceSnapshot\(previous, reconcileOpenRaces\(previous, mapped, authUser.id\)\s*\.filter\(run => !knownNonOpenRunIdsRef.current.has\(run.id\)\)/);
 assert.match(nearby,/const offers = data.filter[\s\S]*?!knownNonOpenRunIdsRef.current.has\(d.id\)[\s\S]*?const hostIds = Array.from\(new Set\(offers\s*\.filter\(\(d: any\) => isSprintDistance\(d.target_distance_m\)\)/);
 assert.match(nearby,/if \(hostIds.length > 0\)/);
 assert.match(s,/if \(!active \|\| error \|\| !Array.isArray\(data\)\) return;\s*if \(finishAccountRef.current !== authUser.id\) return;\s*const regional = data.flatMap/);
 assert.match(s,/setRegionalRuns\(previous => retainRaceSnapshot\(previous, regional\)\)/);
 assert.match(s,/if \(!hostedReadCurrent\(\)\) return;[\s\S]*?setHostedOpenDuels\(previous => retainRaceSnapshot\(previous, open\)\)/);
 assert.match(s,/return retainRaceSnapshot\(previous, \[\.\.\.restored, \.\.\.others\]\)/);
});
