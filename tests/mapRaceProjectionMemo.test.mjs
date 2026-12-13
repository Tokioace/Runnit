import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('race projections track coordinates, ownership and event changes',()=>{
 const block=source.split('const arcadeRuns: ArcadeMapEntry[] = useMemo(')[1].split('return (\n    <div')[0];
 assert.match(block,/haversineM\(userCoords.lat, userCoords.lng, run.location.lat, run.location.lng\)/);
 assert.ok(block.includes('joinBlocked: hasOpenOffer'));
 assert.ok(block.includes('[hasOpenOffer, openRuns, userCoords?.lat, userCoords?.lng, authUser?.id, hostedOpenDuels]'));
 assert.ok(block.includes('...arcadeRuns[index]'));
 assert.ok(block.includes('location: run.location'));
 assert.ok(block.includes('[openRuns, arcadeRuns]'));
 assert.ok(source.includes('runs={arcadeMapRuns}'));
});
