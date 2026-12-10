import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRhythmWindow } from '../src/lib/rhythmWindow.ts';
import { replayRhythmPrefix, RhythmStream } from '../src/lib/rhythmStream.ts';
import { replayGhostRhythm } from '../scripts/replay-rhythm-diagnostics.mjs';

const samples=(seconds,amplitude)=>Array.from({length:Math.round(seconds*60)},(_,i)=>{
 const timestampMs=Math.round(i*1000/60),ax=amplitude(i/60);
 return {timestampMs,ax,ay:0,az:0,accelerationMagnitudeMps2:Math.abs(ax)};
});
const pulse=t=>t%1.5<.30?6:0;
const fast=t=>5+3*Math.sin(2*Math.PI*2.8*t);
test('observed short pulses fail at activity duration, before spectrum or peaks',()=>{
 const xs=samples(6,pulse),seen=[];
 assert.deepEqual(analyzeRhythmWindow(xs,d=>seen.push(d)),[]);
 assert.ok(seen.length>=3);
 assert.ok(seen.every(d=>d.reason==='short-bout'&&d.gridSamples<150&&d.activeSamples>0));
 assert.ok(seen.slice(1).every(d=>d.precedingGapSamples>=30));
 const quiet=[];
 assert.deepEqual(analyzeRhythmWindow(samples(6,()=>0),d=>quiet.push(d)),[]);
 assert.equal(quiet[0].reason,'inactive');
});
test('rolling audit preserves fast candidates and never reads beyond finish',()=>{
 const xs=samples(10,fast),seen=[],finish=8300;
 const actual=replayRhythmPrefix(xs,0,finish,undefined,d=>seen.push(d));
 assert.deepEqual(actual,replayRhythmPrefix(xs,0,finish));
 assert.ok(actual.candidateEvents.length>0);
 assert.ok(seen.some(d=>d.reason==='accepted'));
 assert.ok(seen.every(d=>d.endMs<=d.availableAtOffsetMs+1e-8&&d.availableAtOffsetMs<=finish));
 const prefix=[];
 assert.deepEqual(actual,replayRhythmPrefix(xs.filter(s=>s.timestampMs<=finish),0,finish,undefined,d=>prefix.push(d)));
 assert.deepEqual(seen,prefix);
});
test('capture gap and explicit resume do not create a combined activity group',()=>{
 const seen=[],stream=new RhythmStream(0,undefined,d=>seen.push(d));
 for(const s of samples(2,fast))stream.push(s);
 stream.resumeAfter(2100);
 for(const s of samples(2,fast))stream.push({...s,timestampMs:s.timestampMs+2200});
 const r=stream.finishAt(4200);
 assert.equal(r.gapCount,1);
 assert.equal(r.candidateEvents.length,0);
 assert.equal(seen.length,2);
 assert.ok(seen.every(d=>d.reason==='short-segment'));
 assert.ok(seen[0].endMs<seen[1].startMs);
});
test('private CLI retains bounded derived activity decisions and complete counts',()=>{
 const xs=samples(30,pulse),report={schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,
  run_state:'stopped',elapsed_ms:null,motion_samples:xs.length,motion_gaps:0,steps_count:999,interrupted:false,
  diagnostics:{motionTraceTruncated:false},motion:xs.map(s=>({t_ms:s.timestampMs,ax:s.ax,ay:s.ay,az:s.az,magnitude:s.accelerationMagnitudeMps2})),
  native_diagnostic_pending:false,native_orientation_trace:null};
 const r=replayGhostRhythm(report).web,a=r.activityAudit;
 assert.equal(r.candidateCount,0);
 assert.equal(a.counts.accepted,0);
 assert.ok(a.counts['short-bout']>0);
 assert.equal(a.scope,'overlapping-evaluations');
 assert.ok(a.records.length<=128);
 assert.equal(Object.values(a.counts).reduce((x,y)=>x+y,0),a.records.length+a.omittedActivityRecords);
 assert.doesNotMatch(JSON.stringify(a),/"(?:ax|ay|az|signal|magnitude|gps|attitude_matrix)"/);
});
