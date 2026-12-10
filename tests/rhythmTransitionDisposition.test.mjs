import test from 'node:test';
import assert from 'node:assert/strict';
import { replayRhythmPrefix } from '../src/lib/rhythmStream.ts';
import { replayGhostRhythm } from '../scripts/replay-rhythm-diagnostics.mjs';
import * as fixture from '../scripts/rhythm-synthetic-profiles.mjs';
const mode='adaptive-activity-v1';
const {pulses,profiles}=fixture;
const replay=(xs,kind=mode,observer,cutoff=xs.at(-1).timestampMs)=>
 replayRhythmPrefix(xs,0,cutoff,undefined,undefined,kind,observer);
// Synthetic pulse centers only. 200 ms tolerance is not a field acceptance
// limit; each distinct pulse is at least 400 ms from the next one.
test('adaptive replay improves timed pulse matches without duplicate matches across transitions',()=>{
 for(const centers of profiles){
  const xs=pulses(centers),baseline=replay(xs,'v8'),candidate=replay(xs);
  const match=events=>events.map(e=>{
   const ids=centers.map((c,i)=>Math.abs(e.offsetMs-c)<200?i:-1).filter(i=>i>=0);
   assert.equal(ids.length,1,'unexpected candidate outside known synthetic pulses');
   return ids[0];
  });
  const a=match(candidate.candidateEvents),b=match(baseline.candidateEvents);
  assert.equal(new Set(a).size,a.length);
  assert.ok(a.length>b.length);
  assert.ok(b.every(i=>a.includes(i)));
 }
});
test('disposition audit observes actual commit boundaries without affecting replay or seeing future samples',()=>{
 const xs=pulses(profiles[3]),seen=[],cutoff=14000;
 const a=replay(xs,mode,d=>seen.push(d),cutoff);
 assert.deepEqual(a,replay(xs,mode,undefined,cutoff));
 assert.ok(seen.some(d=>d.reason==='at-or-before-watermark'));
 assert.ok(seen.some(d=>d.reason==='after-commit-limit'));
 for(const d of seen){
  const c=d.candidate;
  assert.ok(c.offsetMs<=c.availableAtOffsetMs&&c.availableAtOffsetMs<=cutoff);
  if(d.reason==='at-or-before-watermark'){
   assert.notEqual(d.previousWatermarkOffsetMs,null);
   assert.ok(c.offsetMs<=d.previousWatermarkOffsetMs);
  }else if(d.reason==='after-commit-limit')assert.ok(c.offsetMs>d.commitThroughOffsetMs);
  else{
   assert.ok(c.offsetMs<=d.commitThroughOffsetMs);
   assert.ok(c.offsetMs>d.previousCandidateOffsetMs);
  }
 }
 const prefix=[];
 assert.deepEqual(replay(xs.filter(s=>s.timestampMs<=cutoff),mode,d=>prefix.push(d),cutoff),a);
 assert.deepEqual(prefix,seen);
});
test('private CLI provides bounded adaptive disposition evidence only on explicit experiment',()=>{
 const xs=pulses(profiles[3]),report={schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,
  run_state:'stopped',elapsed_ms:null,motion_samples:xs.length,motion_gaps:0,steps_count:999,interrupted:false,
  diagnostics:{motionTraceTruncated:false},motion:xs.map(s=>({t_ms:s.timestampMs,ax:s.ax,ay:s.ay,az:s.az,magnitude:s.accelerationMagnitudeMps2})),
  native_diagnostic_pending:false,native_orientation_trace:null};
 const base=replayGhostRhythm(report).web,a=replayGhostRhythm(report,mode).web;
 assert.equal(base.commitAudit,undefined);
 assert.ok(a.commitAudit.records.length<=128);
 assert.equal(a.commitAudit.scope,'overlapping-evaluations');
 for(const k of Object.keys(a.commitAudit.counts))assert.ok(a.commitAudit.adaptiveCounts[k]<=a.commitAudit.counts[k]);
 assert.ok(a.commitAudit.records.every(d=>d.candidate.recurrence||d.reason==='deduplicated'));
 assert.doesNotMatch(JSON.stringify(a.commitAudit),/"(?:ax|ay|az|signal|magnitude|gps|attitude_matrix)"/);
});
