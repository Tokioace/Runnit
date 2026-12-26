import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRhythmWindow } from '../src/lib/rhythmWindow.ts';
import { RhythmStream, replayRhythmPrefix } from '../src/lib/rhythmStream.ts';
import { replayGhostRhythm, matchesNativeWindow } from '../scripts/replay-rhythm-diagnostics.mjs';

const trace=(kind='periodic',start=0,length=361)=>Array.from({length},(_,i)=>{
  const t=i/60;
  const ax=kind==='harmonic'?7*Math.sin(2*Math.PI*1.5*t):
    6+5*Math.sin(2*Math.PI*(kind==='fast'?4.2:1.5)*t);
  return {timestampMs:start+Math.round(t*1000),ax,ay:0,az:0,accelerationMagnitudeMps2:Math.abs(ax)};
});
const exportMotion=xs=>xs.map(({timestampMs,ax,ay,az,accelerationMagnitudeMps2})=>({
  t_ms:timestampMs,ax,ay,az,magnitude:accelerationMagnitudeMps2,steps:999,
}));
const ghost=xs=>({
  schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,
  run_state:'stopped',elapsed_ms:null,steps_count:999,motion_samples:xs.length,motion_gaps:0,
  interrupted:false,diagnostics:{motionTraceTruncated:false},motion:exportMotion(xs),
  target_distance_m:50,native_diagnostic_pending:false,native_orientation_trace:null,
  native_diagnostic:{diagnostic_only:true,status:'completed',elapsedMs:30000,
    sprint:{targetM:50,invalid:false,startOffsetMs:0}},
  gps:[{latitude:123,longitude:456}],recorded_at:'private-time',
});
const native=xs=>({
  schema:'runnit-native-orientation-v1',attitude_frame:'reference-to-device-v1',time_origin:'native_arm',
  diagnostic_only:true,reference_frame:'xTrueNorthZVertical',duration_ms:xs.at(-1).timestampMs,
  retained_samples:xs.length,missing_orientation_samples:0,truncated:false,
  motion:exportMotion(xs).map(({steps,...s})=>({...s,attitude_t_ms:s.t_ms,
    gravity_mps2:[0,0,9.81],rotation_rate_rad_s:[0,0,0],attitude_matrix:[1,0,0,0,1,0,0,0,1]})),
});
test('six-second grid has exactly 360 points independent of a nonzero origin',()=>{
  // The Python np.arange absolute-seconds grid can include the endpoint
  // through binary floating-point subtraction. Do not copy that accident.
  const [a]=analyzeRhythmWindow(trace('fast',0)),[b]=analyzeRhythmWindow(trace('fast',4358));
  assert.equal(a.signal.length,360);assert.equal(b.signal.length,360);
  assert.deepEqual(a.signal,b.signal);
  assert.equal(a.frequencyHz,b.frequencyHz);
  assert.ok(b.endMs<10358);
});
test('candidate spectral provenance distinguishes fundamental and explicit harmonic',()=>{
  const fundamental=replayRhythmPrefix(trace('fast'),0,6000);
  const harmonic=replayRhythmPrefix(trace('harmonic'),0,6000);
  assert.ok(fundamental.candidateEvents.length>0&&harmonic.candidateEvents.length>0);
  assert.ok(fundamental.candidateEvents.every(e=>!e.harmonicSelected&&e.baseFrequencyHz===e.frequencyHz&&e.frequencyHz>4));
  assert.ok(harmonic.candidateEvents.some(e=>e.harmonicSelected&&e.frequencyHz>1.8*e.baseFrequencyHz));
  assert.ok([...fundamental.candidateEvents,...harmonic.candidateEvents].every(e=>Number.isInteger(e.channel)&&e.channel>=0&&e.channel<=3));
});
test('retrospective replay is identical to a stream fed only the finish prefix',()=>{
  const xs=trace('periodic',1000,481),end=7123;
  const live=new RhythmStream(1000);
  xs.filter(s=>s.timestampMs<=end).forEach(s=>live.push(s));
  assert.deepEqual(replayRhythmPrefix(xs,1000,end),live.finishAt(end));
  const later=new RhythmStream(1000);xs.forEach(s=>later.push(s));
  assert.throws(()=>later.finishAt(end),RangeError);
  assert.throws(()=>replayRhythmPrefix([...xs,xs[0]],1000,end),RangeError);
  assert.throws(()=>replayRhythmPrefix([{...xs[0],ax:NaN}],1000,end),RangeError);
  assert.throws(()=>replayRhythmPrefix(xs,1000,999),RangeError);
});
test('private export replay separates origins and never emits raw sensor or identity',()=>{
  const xs=trace('periodic'),d=ghost(xs);
  d.native_orientation_trace=native(trace('periodic',25,240));
  const r=replayGhostRhythm(d);
  assert.equal(r.diagnosticOnly,true);assert.equal(r.legacyWebCount,999);
  assert.equal(r.web.timeOrigin,'web_go');assert.equal(r.native.timeOrigin,'native_arm');
  assert.equal(r.web.finishedAtOffsetMs,6000);
  assert.equal(r.native.finishedAtOffsetMs,d.native_orientation_trace.duration_ms);
  assert.equal(r.native.sampleCount,240);
  assert.equal(r.web.status,'observed-prefix');assert.equal(r.native.status,'observed-prefix');
  assert.ok(r.web.candidateCount>0&&r.native.candidateCount>0);
  assert.doesNotMatch(JSON.stringify(r),/"(?:ax|ay|az|magnitude|steps|gps|latitude|longitude|attitude_matrix|recorded_at)"|private-time/);
  d.steps_count=0;d.motion.forEach(m=>m.steps=0);
  assert.deepEqual(replayGhostRhythm(d).web,r.web);
});
test('incomplete or absent data is explicit; finished cutoff excludes later observations',()=>{
  const xs=trace('periodic',0,481),d=ghost(xs);
  assert.equal(replayGhostRhythm(d).native.reason,'not-exported');
  d.native_diagnostic_pending=true;
  assert.equal(replayGhostRhythm(d).native.reason,'pending');
  d.native_diagnostic_pending=false;
  d.interrupted=true;assert.equal(replayGhostRhythm(d).web.reason,'explicit-interruption-without-boundaries');
  d.interrupted=false;d.diagnostics.motionTraceTruncated=true;
  assert.equal(replayGhostRhythm(d).web.reason,'truncated-trace');
  d.diagnostics.motionTraceTruncated=false;d.run_state='finished';d.elapsed_ms=6123;
  const result=replayGhostRhythm(d);
  assert.equal(result.web.finishedAtOffsetMs,6123);
  assert.ok(result.web.candidateEvents.every(e=>e.availableAtOffsetMs<=6123));
  assert.equal(result.web.sampleCount,xs.filter(s=>s.timestampMs<=6123).length);
  d.native_orientation_trace=native(xs);
  d.native_orientation_trace.truncated=true;
  assert.equal(replayGhostRhythm(d).native.reason,'truncated-trace');
  d.native_orientation_trace.truncated=false;
  d.native_orientation_trace.motion.pop();d.native_orientation_trace.missing_orientation_samples=1;
  assert.equal(replayGhostRhythm(d).native.reason,'missing-native-samples');
  assert.equal(replayGhostRhythm(ghost([])).web.reason,'no-samples');
});
test('invalid report and native time basis fail closed; detected gap is partial',()=>{
  const xs=trace('periodic',0,481).filter(s=>s.timestampMs<=3000||s.timestampMs>=4000);
  const d=ghost(xs);
  const r=replayGhostRhythm(d);
  assert.equal(r.web.status,'partial');assert.equal(r.web.gapCount,1);
  assert.ok(r.web.candidateEvents.every(e=>e.offsetMs<=3000||e.offsetMs>=4000));
  for(const broken of [
    {...d,raw_location_included:true},{...d,motion_samples:0},
    {...d,run_state:'finished',elapsed_ms:null},
    {...d,motion:[...d.motion].reverse()},
    {...d,motion:[{...d.motion[0],ax:null},...d.motion.slice(1)]},
    {...d,native_orientation_trace:{...native(xs),time_origin:'web_go'}},
    {...d,native_diagnostic_pending:true,native_orientation_trace:native(xs)},
  ])assert.throws(()=>replayGhostRhythm(broken));
});

test('native terminal window requires matching supported target and valid native clock',()=>{
 const d=ghost(trace()),t=native(trace('periodic',0,481));
 d.native_orientation_trace=t;
 d.native_diagnostic.elapsedMs=t.duration_ms+3000;
 d.native_diagnostic.sprint.startOffsetMs=3000;
 for(const target of [50,60,75,100]){
   d.target_distance_m=target;d.native_diagnostic.sprint.targetM=target;
   assert.equal(matchesNativeWindow(d,t),true);
   assert.equal(replayGhostRhythm(d).nativePreflight.status,'diagnostic-only');
 }
 const baseline=replayGhostRhythm(d);
 // A stopped Web run can have a completed native probe without a finish.
 assert.equal(baseline.runState,'stopped');
 d.run_state='finished';d.elapsed_ms=10;d.steps_count=999;
 assert.deepEqual(replayGhostRhythm(d).native,baseline.native);
 assert.deepEqual(replayGhostRhythm(d).nativeCorrected,baseline.nativeCorrected);
 assert.deepEqual(replayGhostRhythm(d).nativePreflight,baseline.nativePreflight);
 for(const patch of [{status:'running'},{elapsedMs:NaN},{elapsedMs:30001},{elapsedMs:1},{diagnostic_only:false},{sprint:null}]){
   const bad={...d,native_diagnostic:{...d.native_diagnostic,...patch}};
   const out=replayGhostRhythm(bad);
   assert.equal(out.nativePreflight.status,'invalid-native-window');
   assert.equal(out.native.reason,'invalid-native-window');
   assert.equal(out.nativeCorrected.reason,'invalid-native-window');
 }
 for(const patch of [{targetM:50},{invalid:true},{invalid:null},{startOffsetMs:null},{startOffsetMs:-1},{startOffsetMs:3001}]){
   const bad={...d,native_diagnostic:{...d.native_diagnostic,sprint:{...d.native_diagnostic.sprint,...patch}}};
   assert.equal(replayGhostRhythm(bad).nativePreflight.status,'invalid-native-window');
 }
 for(const target of [25,'100',100.1,null]){
   const bad={...d,target_distance_m:target,native_diagnostic:{...d.native_diagnostic,sprint:{...d.native_diagnostic.sprint,targetM:target}}};
   assert.equal(matchesNativeWindow(bad,t),false);
 }
 assert.equal(replayGhostRhythm({...d,native_diagnostic:undefined}).nativePreflight.status,'invalid-native-window');
 assert.equal(matchesNativeWindow(d,{...t,duration_ms:t.duration_ms+0.0005}),true);
 assert.equal(matchesNativeWindow(d,{...t,duration_ms:t.duration_ms+0.002}),false);
});
test('native edge gaps reuse strict 250ms rule independently of internal gaps',()=>{
 const d=ghost(trace()),original=native(trace('periodic',0,481));
 const withRows=motion=>({...original,motion,retained_samples:motion.length});
 for(const [leading,trailing,expected] of [[250,250,0],[251,250,1],[250,251,1],[251,251,2]]){
   const rows=original.motion.filter(s=>s.t_ms>leading&&s.t_ms<original.duration_ms-trailing);
   const first={...original.motion[0],t_ms:leading,attitude_t_ms:leading};
   const end=original.duration_ms-trailing,last={...original.motion.at(-1),t_ms:end,attitude_t_ms:end};
   d.native_orientation_trace=withRows([first,...rows,last]);
   const out=replayGhostRhythm(d),p=out.nativePreflight;
   assert.equal(p.edgeGapCount,expected);assert.equal(p.internalGapCount,0);
   assert.equal(p.leadingUnobservedMs,leading);assert.equal(p.trailingUnobservedMs,trailing);
   assert.equal(p.status,expected?'diagnostic-with-gaps':'diagnostic-only');
   assert.equal(out.native.status,expected?'partial':'observed-prefix');
   assert.equal(out.nativeCorrected.status,out.native.status);
   assert.equal(out.nativeCorrected.sampleCount,out.native.sampleCount);
 }
 d.native_orientation_trace=withRows(original.motion.filter(s=>s.t_ms>=500&&s.t_ms<=7500&&(s.t_ms<=3000||s.t_ms>=4000)));
 const out=replayGhostRhythm(d);
 assert.equal(out.nativePreflight.edgeGapCount,2);
 assert.equal(out.nativePreflight.internalGapCount,1);
 assert.equal(out.native.gapCount,1);
 assert.equal(out.nativePreflight.status,'diagnostic-with-gaps');
 assert.equal(out.nativeCorrected.gapCount,1);
});
test('native preflight rejects sparse traces and preserves Web results on invalid native motion',()=>{
 const d=ghost(trace()),t=native(trace('periodic',0,481));
 const baseline=replayGhostRhythm(d).web;
 for(const rows of [[],[t.motion[0]]]){
   d.native_orientation_trace={...t,motion:rows,retained_samples:rows.length};
   const out=replayGhostRhythm(d);
   assert.equal(out.nativePreflight.status,'incomplete-trace');
   assert.equal(out.native.reason,'insufficient-native-samples');
   assert.equal(out.nativeCorrected.reason,'insufficient-native-samples');
   assert.deepEqual(out.web,baseline);
 }
 d.native_orientation_trace={...t,motion:[{...t.motion[0],ax:201},...t.motion.slice(1)]};
 const out=replayGhostRhythm(d);
 assert.equal(out.nativePreflight.status,'invalid-motion');
 assert.equal(out.native.reason,'invalid-native-motion');
 assert.deepEqual(out.web,baseline);
});
test('stopped Web GO edge uses retained timestamps without shifting native or inventing a stop time',()=>{
 const rows=trace('periodic',251).filter(s=>s.timestampMs<2000||s.timestampMs>3000);
 const d=ghost(rows);
 d.native_orientation_trace=native(trace('periodic'));
 for(const mode of ['v8','adaptive-activity-v1','adaptive-transition-v1']){
  for(const reported of [0,1,2]){
   const result=replayGhostRhythm({...d,motion_gaps:reported},mode);
   assert.equal(result.web.status,'partial');assert.equal(result.web.gapCount,2);
   assert.equal(result.web.finishedAtOffsetMs,rows.at(-1).timestampMs);
   assert.equal(result.native.status,'observed-prefix');
   assert.equal(result.nativeCorrected.status,'observed-prefix');
  }
 }
});
