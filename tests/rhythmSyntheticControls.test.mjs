import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreSyntheticPulses,evaluateSyntheticRhythm} from '../scripts/evaluate-rhythm-transition-controls.mjs';
test('one-to-one pulse score counts duplicate and out-of-tolerance events separately',()=>{
 assert.deepEqual(scoreSyntheticPulses([{offsetMs:1000},{offsetMs:1100},{offsetMs:1600},{offsetMs:1900}],[1000,1500,2100]),
  {referenceImpulses:3,candidates:4,matchedImpulses:2,unmatchedCandidates:2,missingImpulses:[2100]});
 assert.throws(()=>scoreSyntheticPulses([],[1000,1399]));
 assert.equal(scoreSyntheticPulses([{offsetMs:1000}],[]).unmatchedCandidates,1);
});
test('additional braking/restart and known negative controls report limitations without changing the engine',()=>{
 const r=evaluateSyntheticRhythm(),a='adaptive-activity-v1',b='adaptive-transition-v1';
 assert.equal(r.diagnosticOnly,true);
 assert.equal(r.additional.length,2);
 for(const p of r.additional){
  assert.deepEqual(p.results[b],p.results[a]);
  assert.ok(p.results[b].missingImpulses.length>0);
  assert.equal(p.results[b].unmatchedCandidates,0);
 }
 const controls=Object.fromEntries(r.negativeControls.map(p=>[p.name,p.results]));
 for(const n of ['still','isolated','irregular-hand-motion']){
  for(const s of Object.values(controls[n]))assert.equal(s.candidates,0);
 }
 // Characterization of current limitations, NOT a criterion for successful
 // physical motion classification. Revisit explicitly if a future version
 // distinguishes these controls; never claim an actual step from this signal.
 assert.ok(controls['constant-magnitude-rotation'].v8.unmatchedCandidates>0);
 assert.equal(controls['rhythmic-hand-motion'].v8.candidates,0);
 assert.ok(controls['rhythmic-hand-motion'][a].unmatchedCandidates>0);
 assert.deepEqual(controls['rhythmic-hand-motion'][b],controls['rhythmic-hand-motion'][a]);
 for(const p of [...r.development,...r.additional,...r.negativeControls]){
  for(const s of Object.values(p.results)){
   assert.equal(s.candidates,s.matchedImpulses+s.unmatchedCandidates);
   assert.equal(s.referenceImpulses,s.matchedImpulses+s.missingImpulses.length);
  }
 }
});
