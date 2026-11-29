import test from 'node:test';
import assert from 'node:assert/strict';
import {isFreshStartFix} from '../src/lib/gpsField.ts';
import {isFreshLiveGpsFix} from '../src/lib/sprintGps.ts';
test('start and live GPS share epoch freshness boundaries while start retains accuracy checks',()=>{
 const now=10000;
 for(const timestampMs of [6999,7000,7001,10000,10001,NaN,Infinity]){
  const sample={latitude:0,longitude:0,accuracyM:15,timestampMs};
  assert.equal(isFreshStartFix(sample,now),isFreshLiveGpsFix(sample,now));
  assert.equal(isFreshStartFix(sample,now),timestampMs>=7000&&timestampMs<=10000);
  assert.equal(isFreshStartFix(sample,NaN),false);
 }
 assert.equal(isFreshStartFix(null,now),false);
 assert.equal(isFreshStartFix({latitude:0,longitude:0,accuracyM:16,timestampMs:now},now),false);
 assert.equal(isFreshStartFix({latitude:91,longitude:0,accuracyM:3,timestampMs:now},now),false);
});
