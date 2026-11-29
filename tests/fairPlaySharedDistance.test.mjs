import test from 'node:test';
import assert from 'node:assert/strict';
import {assessFairPlay} from '../src/lib/fairPlay.ts';
import {haversineMeters} from '../src/lib/sprintGps.ts';
test('FairPlay accumulates shared geodesic segments rather than endpoint displacement',()=>{
 const a={latitude:48,longitude:9,accuracyM:3,timestampMs:0};
 const b={...a,longitude:9.00005,timestampMs:1000};
 const c={...a,timestampMs:2000};
 const expected=haversineMeters(a,b)+haversineMeters(b,c);
 assert.ok(expected>0);
 assert.ok(Math.abs(assessFairPlay([a,b,c],[]).gpsDistanceM-expected)<1e-9);
 assert.equal(haversineMeters(a,c),0);
});
