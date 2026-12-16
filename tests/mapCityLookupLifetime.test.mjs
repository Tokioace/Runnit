import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {requestedSprint} from '../src/lib/sprintDistance.ts';

const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');

test('legacy links use the regular map without replacing the requested sprint or list view',()=>{
 assert.doesNotMatch(source,/['"]classic['"]|classic=1/);
 assert.match(source,/const streetRace = true;/);
 assert.match(source,/streetMap=\{streetRace\}/);
 assert.match(source,/get\('view'\) === 'list'/);
 assert.ok(source.includes('defaultDistance={plan?.distance??requestedSprint(window.location.search)}'));
 for(const distance of [50,60,100]){
  assert.equal(requestedSprint('?classic=1&view=list&distance='+distance),distance);
 }
 assert.equal(requestedSprint('?distance=75&classic=1'),50);
});

test('the map uses a neutral overview until GPS is available without IP or reverse lookup',()=>{
 assert.doesNotMatch(source,/ipapi\.co|nominatim\.openstreetmap\.org|setIpCoords|setCityName/i);
 assert.match(source,/ipCoords=\{null\}/);
 assert.ok(source.includes('const cityName = confirmedCity?.trim() || null;'));
 assert.ok(source.includes("to={'/leaderboard?distance='+(plan?.distance ?? requestedSprint(window.location.search))}"));
 assert.match(source,/const center = userCoords \?\? defaultCenter;/);
 assert.match(source,/const initialZoom = userCoords \? 14 : 2;/);
});
