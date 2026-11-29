import test from 'node:test';
import assert from 'node:assert/strict';
import {isFreshStartFix} from '../src/lib/gpsField.ts';
import {inspectGhostGpsFix} from '../src/lib/ghostGpsReadiness.ts';
test('GPS readiness diagnosis agrees with start eligibility at unchanged boundaries',()=>{
 const now=10000;
 for(const accuracyM of [-1,0,15,15.01,NaN]){
  for(const timestampMs of [6999,7000,10000,10001,NaN]){
   const sample={latitude:0,longitude:0,accuracyM,timestampMs};
   assert.equal(inspectGhostGpsFix(sample,now).issue==='ready',isFreshStartFix(sample,now));
  }
 }
 assert.equal(inspectGhostGpsFix({latitude:0,longitude:0,accuracyM:16,timestampMs:6999},now).issue,'poor-accuracy');
});
