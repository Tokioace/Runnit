import {isSprintDistance} from '../src/lib/sprintDistance.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('race projections track coordinates, ownership and event changes',()=>{
 assert.ok(source.includes('[openRuns,plan,conflict,authUser?.id]'));
 assert.ok(source.includes('run.reservedPost === plan.post && run.hostUserId === plan.host'));
 const block=source.split('const arcadeRuns: ArcadeMapEntry[] = useMemo(')[1].split('return (\n    <div')[0];
 assert.match(block,/haversineM\(userCoords.lat, userCoords.lng, run.location.lat, run.location.lng\)/);
 assert.ok(block.includes('joinBlocked: hasOpenOffer'));
 assert.ok(source.includes('const pending60 = legacySprint60(60)'));
 assert.ok(block.includes('trainingOnly: pending60 &&'));
 assert.ok(block.includes('[pending60, hasOpenOffer, shownRuns, userCoords?.lat, userCoords?.lng, authUser?.id, hostedOpenDuels]'));
 assert.ok(block.includes('...arcadeRuns[index]'));
 assert.ok(block.includes('location: run.location'));
 assert.ok(block.includes('[shownRuns, arcadeRuns]'));
 assert.ok(source.includes('runs={arcadeMapRuns}'));
});

test('only the host sees a retired offer to cancel it and valid distances stay joinable',()=>{
 const select=source.split('const shownRuns = useMemo(')[1].split(', [openRuns,')[0];
 const project=new Function('openRuns','authUser','plan','conflict','isSprintDistance','return ('+select+')()');
 const open=[50,60,75,100].map(distanceMeters=>({distanceMeters,targetDistanceM:distanceMeters,hostUserId:'host'}));
 const invalid=[undefined,null,75,50,'100',0].map(targetDistanceM=>({distanceMeters:100,targetDistanceM,hostUserId:'host'}));
 for(const viewer of [undefined,{id:'guest'}]) {
   assert.deepEqual(project([...open,...invalid],viewer,null,null,isSprintDistance).map(r=>r.distanceMeters),[50,60,100]);
 }
 assert.deepEqual(project(open,{id:'host'},null,null,isSprintDistance),open);
});
