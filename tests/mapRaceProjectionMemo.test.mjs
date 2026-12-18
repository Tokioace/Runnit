import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('race projections track coordinates, ownership and event changes',()=>{
 assert.ok(source.includes('[openRuns,plan,conflict]'));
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
