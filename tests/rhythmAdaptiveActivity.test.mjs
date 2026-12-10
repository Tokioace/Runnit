import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRhythmWindow } from '../src/lib/rhythmWindow.ts';
import { replayRhythmPrefix, RhythmStream } from '../src/lib/rhythmStream.ts';
import { replayGhostRhythm } from '../scripts/replay-rhythm-diagnostics.mjs';
const mode='adaptive-activity-v1';
const samples=(seconds,amplitude)=>Array.from({length:Math.round(seconds*60)},(_,i)=>{
 const timestampMs=Math.round(i*1000/60),ax=amplitude(timestampMs/1000);
 return {timestampMs,ax,ay:0,az:0,accelerationMagnitudeMps2:Math.abs(ax)};
});
const slow=t=>t%1.1<.18?7:0;
const fast=t=>5+3*Math.sin(2*Math.PI*2.8*t);
const replay=(xs,adaptive=false,finish=xs.at(-1).timestampMs)=>
 replayRhythmPrefix(xs,0,finish,undefined,undefined,adaptive?mode:'v8');
const core=({activityMode,...rest})=>rest;
test('recurrent short islands can reach existing spectrum; not invented footfalls',()=>{
 const xs=samples(6,slow),seen=[];
 assert.deepEqual(analyzeRhythmWindow(xs),[]);
 const adaptive=analyzeRhythmWindow(xs,d=>seen.push(d),mode);
 assert.ok(adaptive.length>0);
 assert.ok(seen.some(d=>d.adaptive&&d.reason==='accepted'));
 assert.ok(replay(xs,true).candidateEvents.length>0);
});
test('fast and continuous acceleration/deceleration preserve exact V8 replay',()=>{
 for(const amplitude of [fast,t=>5+3*Math.sin(2*Math.PI*(1.2*t+.06*t*t)),
   t=>5+3*Math.sin(2*Math.PI*(3.4*t-.06*t*t))]){
  const xs=samples(12,amplitude);
  assert.deepEqual(core(replay(xs,true)),replay(xs));
 }
});
test('slow fast slow fast with measured pause, monotonic commits and fast interior parity',()=>{
 const xs=samples(44,t=>t<10?slow(t):t<20?fast(t):t<24?0:t<34?slow(t-24):fast(t));
 const a=replay(xs,true),b=replay(xs);
 assert.ok(a.candidateEvents.some(e=>e.offsetMs>2000&&e.offsetMs<7000));
 assert.ok(a.candidateEvents.some(e=>e.offsetMs>26000&&e.offsetMs<31000));
 assert.ok(a.candidateEvents.every((e,i)=>i===0||e.offsetMs>a.candidateEvents[i-1].offsetMs));
 assert.ok(a.candidateEvents.every(e=>e.offsetMs<21500||e.offsetMs>22500));
 for(const [lo,hi] of [[14000,17500],[38000,41500]]){
  const interval=r=>r.candidateEvents.filter(e=>e.offsetMs>=lo&&e.offsetMs<=hi);
  assert.ok(interval(b).length>0);
  assert.deepEqual(interval(a),interval(b));
 }
 const cutoff=28600;
 assert.deepEqual(replay(xs,true,cutoff),replay(xs.filter(s=>s.timestampMs<=cutoff),true,cutoff));
});
test('stillness, isolated impulses, too few islands and long quiet intervals do not open recovery',()=>{
 for(const f of [()=>0,t=>t<.18?7:0,t=>t<.18||t>1.3&&t<1.48?7:0,
   t=>t%2.1<.18?7:0]){
  const xs=samples(6,f),seen=[];
  assert.deepEqual(analyzeRhythmWindow(xs,d=>seen.push(d),mode),[]);
  assert.ok(seen.every(d=>!d.adaptive));
 }
});
test('sample loss and explicit short lifecycle interruption split observed recurrence',()=>{
 const xs=samples(2,slow),second=xs.map(s=>({...s,timestampMs:s.timestampMs+2400}));
 const r=replay([...xs,...second],true);
 assert.equal(r.gapCount,1);assert.equal(r.candidateEvents.length,0);
 const stream=new RhythmStream(0,undefined,undefined,mode);
 for(const s of xs)stream.push(s);
 assert.equal(stream.resumeAfter(2000),true);
 for(const s of xs)stream.push({...s,timestampMs:s.timestampMs+2050});
 assert.equal(stream.finishAt(4050).candidateEvents.length,0);
});
test('private CLI experiment is explicit and default report stays V8',()=>{
 const xs=samples(8,slow),report={schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,
  run_state:'stopped',elapsed_ms:null,motion_samples:xs.length,motion_gaps:0,steps_count:999,interrupted:false,
  diagnostics:{motionTraceTruncated:false},motion:xs.map(s=>({t_ms:s.timestampMs,ax:s.ax,ay:s.ay,az:s.az,magnitude:s.accelerationMagnitudeMps2})),
  native_diagnostic_pending:false,native_orientation_trace:null};
 const baseline=replayGhostRhythm(report),candidate=replayGhostRhythm(report,mode);
 assert.equal(baseline.activityMode,undefined);
 assert.equal(candidate.activityMode,mode);
 assert.equal(candidate.web.activityMode,mode);
 assert.ok(candidate.web.activityAudit.adaptiveAccepted>0);
 assert.equal(candidate.legacyWebCount,baseline.legacyWebCount);
 assert.throws(()=>replayGhostRhythm(report,'unknown'));
});
