import test from 'node:test';
import assert from 'node:assert/strict';
import { replayRhythmPrefix } from '../src/lib/rhythmStream.ts';
import { replayGhostRhythm } from '../scripts/replay-rhythm-diagnostics.mjs';
const mode='adaptive-activity-v1';
const pulses=(centers)=>Array.from({length:Math.floor((centers.at(-1)+3500)*.06)},(_,i)=>{
 const timestampMs=Math.round(i*1000/60);
 const ax=centers.reduce((m,c)=>Math.max(m,Math.abs(timestampMs-c)<90?7*Math.cos((timestampMs-c)/90*Math.PI/2):0),0);
 return {timestampMs,ax,ay:0,az:0,accelerationMagnitudeMps2:Math.abs(ax)};
});
const profiles=[
 Array.from({length:10},(_,i)=>1000+i*1100),
 [1000,2500,3800,4900,5800,6550,7150,7650,8100,8500,8900,9300],
 [1000,1400,1800,2200,2700,3300,4050,4950,6050,7350,8850],
 [1000,2300,3600,4900,5300,5700,6100,6500,6900,7300,8600,9900,11200,11600,12000,12400,12800,13200,13600],
 [1000,2100,3200,4300,5400,10000,11100,12200,13300,14400],
];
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
