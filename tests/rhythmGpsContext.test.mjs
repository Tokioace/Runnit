import test from 'node:test';
import assert from 'node:assert/strict';
import { rhythmGpsContext, rhythmGpsIntervalContext } from '../scripts/rhythm-gps-context.mjs';
import { replayGhostRhythm } from '../scripts/replay-rhythm-diagnostics.mjs';

const rows=Array.from({length:101},(_,i)=>({t_ms:i*100,magnitude:1,ax:1,ay:0,az:0}));
const web={timeOrigin:'web_go',status:'observed-prefix',finishedAtOffsetMs:10000,
 motionWindows:[{startOffsetMs:1000,endOffsetMs:2000},{startOffsetMs:1500,endOffsetMs:2500},
 {startOffsetMs:2800,endOffsetMs:4000}],candidateEvents:[{offsetMs:1200},{offsetMs:1800},{offsetMs:3500}]};
const interval=(startOffsetMs,endOffsetMs)=>({startOffsetMs,endOffsetMs});
test('overlapping rhythm windows are unioned, clipped to exact GPS interval',()=>{
 const r=rhythmGpsIntervalContext(interval(1500,3000),rows,web);
 assert.equal(r.status,'observed-prefix');
 assert.equal(r.rhythmOverlapMs,1200);assert.equal(r.rhythmOverlapFraction,.8);
 assert.equal(r.candidateCount,1);assert.equal(r.motionSamples,16);
 assert.equal(r.motionCoverage,1);assert.equal(r.motionGapCount,0);
 assert.equal(r.fullGpsIntervalInReplay,true);
});
test('no selected rhythm is not missing motion or a proven stationary runner',()=>{
 const r=rhythmGpsIntervalContext(interval(5000,6000),rows,web);
 assert.equal(r.status,'observed-prefix');assert.equal(r.rhythmOverlapMs,0);
 assert.equal(r.candidateCount,0);assert.equal(r.motionCoverage,1);
 const absent=rhythmGpsIntervalContext(interval(5000,6000),[],web);
 assert.equal(absent.status,'insufficient-motion');assert.equal(absent.rhythmOverlapMs,null);
 assert.equal(absent.candidateCount,null);assert.equal(absent.maxPhoneAccelerationMagnitudeMps2,null);
 const sparse=rhythmGpsIntervalContext(interval(5000,6000),[{t_ms:5500,magnitude:0}],web);
 assert.equal(sparse.status,'insufficient-motion');assert.equal(sparse.candidateCount,null);
});
test('invalid, unaligned and older intervals are explicitly unavailable',()=>{
 for(const bad of [{durationMs:1000},{startOffsetMs:NaN,endOffsetMs:2},interval(3,3),interval(5,2)])
  assert.equal(rhythmGpsIntervalContext(bad,rows,web).reason,'missing-or-invalid-offsets');
 assert.equal(rhythmGpsIntervalContext(null,rows,web).reason,'no-gps-interval');
 assert.equal(rhythmGpsIntervalContext(interval(1,2),rows,{...web,timeOrigin:'native_arm'}).reason,'no-comparable-web-motion');
 assert.equal(rhythmGpsIntervalContext(interval(1,2),rows,{...web,status:'unavailable'}).reason,'no-comparable-web-motion');
 assert.equal(rhythmGpsIntervalContext(interval(11000,12000),rows,web).reason,'outside-replay-window');
});
test('finish and GO boundaries are clipped and observed gaps stay partial',()=>{
 const a=rhythmGpsIntervalContext(interval(-500,2000),rows,web);
 assert.equal(a.windowStartOffsetMs,0);assert.equal(a.fullGpsIntervalInReplay,false);assert.equal(a.status,'partial');
 const b=rhythmGpsIntervalContext(interval(9500,11000),rows,web);
 assert.equal(b.windowEndOffsetMs,10000);assert.equal(b.fullGpsIntervalInReplay,false);
 assert.equal(b.status,'partial');assert.equal(b.motionSamples,6);
 const gap=rhythmGpsIntervalContext(interval(1000,3000),rows.filter(s=>s.t_ms<1600||s.t_ms>2400),web);
 assert.equal(gap.status,'partial');assert.equal(gap.motionGapCount,1);
 assert.ok(gap.motionCoverage<.7);
 assert.equal(rhythmGpsIntervalContext(interval(1000,2000),rows,{...web,status:'partial'}).status,'partial');
});
test('both GPS acceleration support intervals remain visible, accuracy is not a speed correction',()=>{
 const report={motion:rows,diagnostics:{peakSpeedInterval:interval(1000,2000),
  peakAccelerationInterval:{startOffsetMs:1000,middleOffsetMs:2000,endOffsetMs:3000},
  peakSpeedPositionContext:{segmentDistanceM:5,combinedReportedAccuracyM:10,nominalAccuracyRegionsOverlap:true,latitude:999}}};
 const r=rhythmGpsContext(report,web);
 assert.equal(r.diagnosticOnly,true);assert.equal(r.timeOrigin,'web_go');
 assert.equal(r.acceleration.whole.rhythmOverlapMs,1700);
 assert.equal(r.acceleration.previous.rhythmOverlapMs,1000);
 assert.equal(r.acceleration.current.rhythmOverlapMs,700);
 assert.deepEqual(r.accuracy,{segmentDistanceM:5,combinedReportedAccuracyM:10,nominalAccuracyRegionsOverlap:true});
 assert.doesNotMatch(JSON.stringify(r),/"(?:latitude|longitude|ax|ay|az|magnitude|speedMps)"/);
 report.diagnostics.peakAccelerationInterval.middleOffsetMs=3000;
 assert.equal(rhythmGpsContext(report,web).acceleration.reason,'missing-or-invalid-offsets');
});
test('real CLI uses its own Web replay without changing the existing count or native origin',()=>{
 const motion=Array.from({length:481},(_,i)=>{const a=6+5*Math.sin(2*Math.PI*1.5*i/60);
  return {t_ms:Math.round(i*1000/60),ax:a,ay:0,az:0,magnitude:a};});
 const d={schema:'runnit-ghost-diagnostic-v1',raw_location_included:false,run_state:'finished',elapsed_ms:6000,
  motion,motion_samples:motion.length,motion_gaps:0,steps_count:999,interrupted:false,
  diagnostics:{motionTraceTruncated:false,peakSpeedInterval:interval(1000,2000)},
  native_diagnostic_pending:false,native_orientation_trace:null};
 const out=replayGhostRhythm(d);
 assert.ok(out.web.candidateCount>0);assert.equal(out.legacyWebCount,999);
 assert.deepEqual(out.gpsRhythmContext.speed,rhythmGpsIntervalContext(d.diagnostics.peakSpeedInterval,motion,out.web));
 assert.equal(out.native.timeOrigin,'native_arm');
 d.diagnostics.peakSpeedInterval={durationMs:1000};
 assert.deepEqual(replayGhostRhythm(d).web,out.web);
 assert.equal(replayGhostRhythm(d).gpsRhythmContext.speed.reason,'missing-or-invalid-offsets');
});
