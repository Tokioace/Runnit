import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateGhostStartAnchor} from '../src/lib/ghostStartAnchor.ts';
const fix=(longitude,timestampMs,accuracyM=5)=>({latitude:0,longitude,timestampMs,accuracyM});
test('consistent distinct fixes stabilize anchor without claiming smaller uncertainty',()=>{
 const newest=fix(0.00002,3000);
 const result=estimateGhostStartAnchor([fix(0,1000),fix(0.00001,2000)],newest,3000);
 assert.ok(Math.abs(result.longitude-0.00001)<1e-9);
 assert.ok(result.accuracyM>=newest.accuracyM);
 assert.equal(result.timestampMs,3000);
});
test('stale, distant, duplicate and invalid observations cannot create consensus',()=>{
 const newest=fix(0,5000);
 assert.equal(estimateGhostStartAnchor([fix(0,1000),fix(1,4000),fix(0,4500),fix(0,4500)],newest,5000),newest);
 const bad=fix(0,5000,20);
 assert.equal(estimateGhostStartAnchor([],bad,5000),bad);
});
