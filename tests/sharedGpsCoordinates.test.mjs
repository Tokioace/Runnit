import test from 'node:test';
import assert from 'node:assert/strict';
import {hasValidGpsCoordinates} from '../src/lib/gpsCoordinates.ts';
import {isFreshStartFix} from '../src/lib/gpsField.ts';
import {inspectGhostGpsFix} from '../src/lib/ghostGpsReadiness.ts';
test('coordinate boundaries agree across start and readiness validation',()=>{
 for(const latitude of [-Infinity,-90.01,-90,0,90,90.01,Infinity,NaN]){
  for(const longitude of [-Infinity,-180.01,-180,0,180,180.01,Infinity,NaN]){
   const fix={latitude,longitude,accuracyM:3,timestampMs:1000};
   const expected=Number.isFinite(latitude)&&Math.abs(latitude)<=90&&Number.isFinite(longitude)&&Math.abs(longitude)<=180;
   assert.equal(hasValidGpsCoordinates(fix),expected);
   assert.equal(isFreshStartFix(fix,1000),expected);
   assert.equal(inspectGhostGpsFix(fix,1000).issue,expected?'ready':'invalid');
  }
 }
});
