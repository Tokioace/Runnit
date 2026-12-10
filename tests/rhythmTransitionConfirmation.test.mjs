import test from 'node:test';
import assert from 'node:assert/strict';
import { replayRhythmPrefix, RhythmStream } from '../src/lib/rhythmStream.ts';
import { replayGhostRhythm } from '../scripts/replay-rhythm-diagnostics.mjs';
const a='adaptive-activity-v1',b='adaptive-transition-v1';
const centers=[1000,2300,3600,4900,5300,5700,6100,6500,6900,7300,8600,9900,11200,11600,12000,12400,12800,13200,13600];
const pulses=cs=>Array.from({length:Math.floor((cs.at(-1)+3500)*.06)},(_,i)=>{
 const timestampMs=Math.round(i*1000/60);
 const ax=cs.reduce((m,c)=>Math.max(m,Math.abs(timestampMs-c)<90?7*Math.cos((timestampMs-c)/90*Math.PI/2):0),0);
 return {timestampMs,ax,ay:0,az:0,accelerationMagnitudeMps2:Math.abs(ax)};
});
const replay=(xs,mode,cutoff=xs.at(-1).timestampMs,onRejected,onActivity,onDisposition)=>
 replayRhythmPrefix(xs,0,cutoff,onRejected,onActivity,mode,onDisposition);
const events=r=>r.candidateEvents;
test('two earlier adaptive peak observations recover transition peaks without replacing accepted events',()=>{
 const xs=pulses(centers),baseline=replay(xs,a),rejected=[],dispositions=[];
 const next=replay(xs,b,xs.at(-1).timestampMs,r=>rejected.push(r),undefined,d=>dispositions.push(d));
 assert.equal(events(baseline).length,17);
 assert.equal(events(next).length,19);
 assert.deepEqual(events(next).filter(e=>!e.transitionEvidence),events(baseline));
 const extra=events(next).filter(e=>e.transitionEvidence);
 assert.equal(extra.length,2);
 for(const e of extra){
  const t=e.transitionEvidence;
  assert.ok(t.firstObservedAtOffsetMs<t.lastObservedAtOffsetMs&&t.lastObservedAtOffsetMs<e.availableAtOffsetMs);
  assert.ok(e.availableAtOffsetMs-t.firstObservedAtOffsetMs<=1500);
  assert.ok(Math.abs(e.offsetMs-t.rejectedPeakOffsetMs)<=100);
  assert.ok(rejected.some(r=>r.reason==='prominence'&&r.recurrence&&r.offsetMs===t.rejectedPeakOffsetMs&&r.availableAtOffsetMs===e.availableAtOffsetMs));
  const old=dispositions.filter(d=>d.reason==='after-commit-limit'&&d.candidate.recurrence&&
    Math.abs(d.candidate.offsetMs-e.offsetMs)<=100);
  assert.ok(old.some(d=>d.candidate.availableAtOffsetMs===t.firstObservedAtOffsetMs));
  assert.ok(old.some(d=>d.candidate.availableAtOffsetMs===t.lastObservedAtOffsetMs&&d.candidate.offsetMs===e.offsetMs));
 }
 const ids=events(next).map(e=>centers.findIndex(c=>Math.abs(c-e.offsetMs)<200));
 assert.equal(new Set(ids).size,19);assert.ok(ids.every(i=>i>=0));
});
test('other synthetic profiles retain adaptive events and finish-prefix parity',()=>{
 for(const cs of [Array.from({length:10},(_,i)=>1000+i*1100),
 [1000,2500,3800,4900,5800,6550,7150,7650,8100,8500,8900,9300],
 [1000,1400,1800,2200,2700,3300,4050,4950,6050,7350,8850],
 [1000,2100,3200,4300,5400,10000,11100,12200,13300,14400]]){
  const xs=pulses(cs);
  assert.deepEqual(events(replay(xs,b)),events(replay(xs,a)));
 }
 const xs=pulses(centers),cutoff=6100;
 assert.deepEqual(replay(xs,b,cutoff),replay(xs.filter(s=>s.timestampMs<=cutoff),b,cutoff));
});
test('explicit lifecycle boundary and missing observations cannot reuse prior provisional peaks',()=>{
 const xs=pulses(centers),first=xs.filter(s=>s.timestampMs<=5500),rest=xs.filter(s=>s.timestampMs>5500);
 const stream=new RhythmStream(0,undefined,undefined,b);
 for(const s of first)stream.push(s);
 assert.equal(stream.resumeAfter(5501),true);
 for(const s of rest)stream.push(s);
 const r=stream.finishAt(xs.at(-1).timestampMs);
 assert.equal(r.gapCount,1);
 assert.ok(r.candidateEvents.every(e=>!e.transitionEvidence||e.transitionEvidence.firstObservedAtOffsetMs>5501));
 const gap=replay(xs.filter(s=>s.timestampMs<=5500||s.timestampMs>=5900),b);
 assert.equal(gap.gapCount,1);
 assert.ok(gap.candidateEvents.every(e=>!e.transitionEvidence||e.transitionEvidence.firstObservedAtOffsetMs>=5900));
});
test('private CLI opt-in and detached evidence',()=>{
 const xs=pulses(centers),report={schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,
  run_state:'stopped',elapsed_ms:null,motion_samples:xs.length,motion_gaps:0,steps_count:999,interrupted:false,
  diagnostics:{motionTraceTruncated:false},motion:xs.map(s=>({t_ms:s.timestampMs,ax:s.ax,ay:s.ay,az:s.az,magnitude:s.accelerationMagnitudeMps2})),
  native_diagnostic_pending:false,native_orientation_trace:null};
 assert.equal(replayGhostRhythm(report).web.transitionCandidateCount,undefined);
 assert.equal(replayGhostRhythm(report,a).web.transitionCandidateCount,undefined);
 const r=replayGhostRhythm(report,b);
 assert.equal(r.activityMode,b);assert.equal(r.web.transitionCandidateCount,2);
 const stream=new RhythmStream(0,undefined,undefined,b);
 for(const s of xs)stream.push(s);
 const result=stream.finishAt(xs.at(-1).timestampMs),e=result.candidateEvents.find(e=>e.transitionEvidence);
 assert.ok(e);const original=e.transitionEvidence.firstObservedAtOffsetMs;
 e.transitionEvidence.firstObservedAtOffsetMs=-1;
 assert.equal(stream.snapshot().candidateEvents.find(e=>e.transitionEvidence).transitionEvidence.firstObservedAtOffsetMs,original);
});
