import test from 'node:test';
import assert from 'node:assert/strict';
import { selectRhythmPeakIndices } from '../src/lib/rhythmPeaks.ts';
import { replayRhythmPrefix } from '../src/lib/rhythmStream.ts';
import { replayGhostRhythm } from '../scripts/replay-rhythm-diagnostics.mjs';

const samples=(seconds=12)=>Array.from({length:Math.round(seconds*60)},(_,i)=>{
 const t=i/60;
 const ax=(6+5*Math.sin(2*Math.PI*1.5*t))*(t>10?Math.max(.05,(12-t)/2):1);
 return {timestampMs:Math.round(t*1000),ax,ay:0,az:0,accelerationMagnitudeMps2:ax};
});
test('audit distinguishes distance from prominence without changing accepted peaks',()=>{
 const x=Array(100).fill(0);
 x[10]=4;x[15]=8;x[40]=6;x[41]=6;x[42]=6;x[75]=.1;
 const seen=[];
 assert.deepEqual(selectRhythmPeakIndices(x,3,r=>seen.push(r)),[15,41]);
 assert.deepEqual(selectRhythmPeakIndices(x,3),[15,41]);
 assert.deepEqual(seen.map(r=>[r.index,r.reason]),[[10,'distance'],[75,'prominence']]);
 assert.equal(seen[0].prominence,null);
 assert.equal(seen[1].prominence,.1);
 assert.ok(seen[1].minimumProminence>.1);
 assert.deepEqual(selectRhythmPeakIndices([9,0,0,0,9],4.8,r=>assert.fail('endpoint is not a local maximum')),[]);
});
test('observer does not alter replay and never examines unconsumed future samples',()=>{
 const xs=samples(),seen=[],cutoff=10800;
 const a=replayRhythmPrefix(xs,0,cutoff,r=>seen.push(r));
 assert.deepEqual(a,replayRhythmPrefix(xs,0,cutoff));
 assert.ok(seen.every(r=>r.offsetMs<=r.availableAtOffsetMs&&r.availableAtOffsetMs<=cutoff));
 assert.ok(seen.every(r=>r.reason==='distance'?r.prominence===null:r.prominence<r.minimumProminence));
 const prefix=xs.filter(s=>s.timestampMs<=cutoff),other=[];
 assert.deepEqual(replayRhythmPrefix(prefix,0,cutoff,r=>other.push(r)),a);
 assert.deepEqual(other,seen);
});
test('private CLI records only derived rejected edge waves with the original count',()=>{
 const xs=samples(),report={schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,
  run_state:'stopped',elapsed_ms:null,motion_samples:xs.length,motion_gaps:0,steps_count:999,interrupted:false,
  diagnostics:{motionTraceTruncated:false},motion:xs.map(s=>({t_ms:s.timestampMs,ax:s.ax,ay:s.ay,az:s.az,magnitude:s.accelerationMagnitudeMps2})),
  native_diagnostic_pending:false,native_orientation_trace:null};
 const r=replayGhostRhythm(report).web,baseline=replayRhythmPrefix(xs,0,xs.at(-1).timestampMs);
 assert.equal(r.candidateCount,baseline.candidateEvents.length);
 assert.deepEqual(r.candidateEvents,baseline.candidateEvents);
 assert.ok(r.peakAudit.edgeRejections.length<=128);
 assert.ok(r.peakAudit.edgeRejections.every(e=>Math.min(Math.max(0,e.offsetMs-e.boutStartMs),Math.max(0,e.boutEndMs-e.offsetMs))<=1000/e.frequencyHz));
 assert.ok(r.peakAudit.edgeRejections.every(e=>['leading-window','trailing-window'].includes(e.edge)));
 assert.ok(r.peakAudit.edgeRejections.every(e=>e.prominenceRatio===null||e.prominenceRatio<1));
 assert.doesNotMatch(JSON.stringify(r.peakAudit),/"(?:ax|ay|az|signal|magnitude|gps|attitude_matrix)"/);
});
