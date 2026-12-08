import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ghostTraceDiagnostics,ghostSummary} from '../src/lib/ghostRunSummary.ts';
import {createGpsSprint,advanceGpsSprint,advanceLiveGpsSprint,syntheticPoint} from '../src/lib/sprintGps.ts';
import {primeGpsSprint} from '../src/lib/gpsField.ts';
const start=1700000000000;
const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');

test('local coverage metadata separates primed start age, observed time and crossing bracket',()=>{
 let s=primeGpsSprint(createGpsSprint(50,start),syntheticPoint(0,start-400,4.9));
 assert.deepEqual(ghostTraceDiagnostics(s,0,null),{
  stepCounterVersion:'live-peak-sprint-v1',startFixAgeMs:400,startFixAccuracyM:4.9,observationMs:0,crossingIntervalMs:null,
  gpsObservationGapCount:0,gpsLongestObservationGapMs:null,finishTimingMethod:null,
  peakSpeedInterval:null,peakSpeedPositionContext:null,peakSpeedMotionContext:null,maxAccelMps2:null,peakAccelerationInterval:null,peakAccelerationMotionContext:null,gpsTraceOmitted:0,motionTraceTruncated:false,motionTraceFirstOmittedMs:null
 });
 s=advanceGpsSprint(s,syntheticPoint(20,start+3000));
 s=advanceGpsSprint(s,syntheticPoint(51,start+7500));
 assert.equal(ghostTraceDiagnostics(s,0,null).crossingIntervalMs,null);
 s=advanceGpsSprint(s,syntheticPoint(55,start+8500));
 const result=ghostTraceDiagnostics(s,2,null);
 assert.deepEqual(result.peakSpeedInterval,{durationMs:4500,startOffsetMs:3000,endOffsetMs:7500,startAccuracyM:3,endAccuracyM:3});
 assert.equal(result.observationMs,8500);
 assert.equal(result.crossingIntervalMs,4500);
 assert.equal(result.gpsTraceOmitted,2);
 assert.equal(result.motionTraceTruncated,false);
});
test('motion omission after the finish does not truncate the sprint trace',()=>{
 const state={...createGpsSprint(50,start),finishTimestampMs:start+5000};
 assert.equal(ghostTraceDiagnostics(state,0,5001).motionTraceTruncated,false);
 assert.equal(ghostTraceDiagnostics(state,0,5000).motionTraceTruncated,true);
 assert.equal(ghostTraceDiagnostics(state,0,4999).motionTraceFirstOmittedMs,4999);
 const stopped=createGpsSprint(50,start);
 assert.equal(ghostTraceDiagnostics(stopped,0,6000).motionTraceTruncated,true);
 assert.equal(ghostTraceDiagnostics(stopped,0,null).motionTraceTruncated,false);
 assert.equal(ghostTraceDiagnostics(stopped,0,null).startFixAgeMs,null);
});
test('coverage is reset per run, counted at the caps, and exported only locally',()=>{
 assert.match(source,/gpsTraceRef.current = \[\];\s*motionTraceRef.current = \[\];\s*gpsTraceOmittedRef.current = 0;\s*firstMotionOmittedMsRef.current = null;/);
 assert.match(source,/\} else \{\s*gpsTraceOmittedRef.current \+= 1;\s*\}/);
 assert.match(source,/if \(motionTraceRef.current.length >= MAX_RACE_MOTION_SAMPLES\) \{[\s\S]*?firstMotionOmittedMsRef.current = Math.min\(firstMotionOmittedMsRef.current \?\? Infinity, stamp - start\);\s*return;/);
 const a=source.indexOf('const exportJson ='),b=source.indexOf('const reset =',a);
 assert.ok(a>=0&&b>a);
 const exported=source.slice(a,b);
 assert.match(exported,/diagnostics: ghostTraceDiagnostics\(state, gpsTraceOmittedRef.current, firstMotionOmittedMsRef.current, motionTraceRef.current\)/);
 assert.doesNotMatch(exported,/latitude:|longitude:|user_id:|startedAtMs:/);
 const save=source.slice(source.indexOf('const saveSummary ='),source.indexOf('const stopRun ='));
 assert.doesNotMatch(save,/ghostTraceDiagnostics|gpsTraceOmittedRef|firstMotionOmittedMsRef/);
});

test('local acceleration diagnostics distinguish missing evidence from measured zero and preserve peaks across gaps',()=>{
 const apply=(s,m,t)=>advanceLiveGpsSprint(s,syntheticPoint(m,start+t),start+t);
 let s=apply(createGpsSprint(50,start),0,0);
 s=apply(s,0,1000);
 assert.equal(ghostTraceDiagnostics(s,0,null).maxAccelMps2,null);
 s=apply(s,0,2000);
 assert.equal(ghostTraceDiagnostics(s,0,null).maxAccelMps2,0);
 assert.deepEqual(ghostTraceDiagnostics(s,0,null).peakAccelerationInterval,{startOffsetMs:0,middleOffsetMs:1000,endOffsetMs:2000,previousSpeedMps:0,currentSpeedMps:0});
 s=apply(s,5,3000);
 assert.equal(ghostTraceDiagnostics(s,0,null).maxAccelMps2,5);
 s=apply(s,25,7000);
 assert.equal(ghostTraceDiagnostics(s,0,null).maxAccelMps2,5);
 assert.equal('maxAccelMps2' in ghostSummary(s,0,0,0,'unavailable',false,false),false);
 let missing=apply(createGpsSprint(50,start),0,0);
 missing=apply(missing,5,1000);
 missing=apply(missing,25,5000);
 assert.equal(ghostTraceDiagnostics(missing,0,null).maxAccelMps2,null);
});

test('peak interval keeps race-relative acquisition times across rejected fixes, gaps and confirmation',()=>{
 const apply=(s,m,t)=>advanceLiveGpsSprint(s,syntheticPoint(m,start+t),start+t);
 let s=primeGpsSprint(createGpsSprint(50,start),syntheticPoint(0,start-400));
 s=apply(s,11,1000);
 const peak={durationMs:1400,startOffsetMs:-400,endOffsetMs:1000,startAccuracyM:3,endAccuracyM:3};
 assert.deepEqual(s.peakSpeedInterval,peak);
 s=apply(s,40,1200); // implausible jump
 assert.deepEqual(s.peakSpeedInterval,peak);
 s=apply(s,20,5000); // observation gap, no new peak
 assert.deepEqual(s.peakSpeedInterval,peak);
 for(const [m,t] of [[27,6000],[34,7000],[41,8000],[48,9000],[52,10000],[60,11000]])s=apply(s,m,t);
 assert.notEqual(s.finishTimestampMs,null);
 assert.deepEqual(ghostTraceDiagnostics(s,0,null).peakSpeedInterval,peak);
 assert.equal(peak.endOffsetMs-peak.startOffsetMs,peak.durationMs);
});

test('peak GPS motion context clips to GO and finish without crediting unrelated samples',()=>{
 const state={...createGpsSprint(50,start),finishTimestampMs:start+1000,
  peakSpeedInterval:{durationMs:1600,startOffsetMs:-300,endOffsetMs:1300,startAccuracyM:3,endAccuracyM:3}};
 const trace=[{t_ms:-100,magnitude:90},...Array.from({length:11},(_,i)=>({t_ms:i*100,magnitude:4})),{t_ms:1100,magnitude:90}];
 const context=ghostTraceDiagnostics(state,0,1100,trace).peakSpeedMotionContext;
 assert.deepEqual(context,{windowStartOffsetMs:0,windowEndOffsetMs:1000,fullGpsIntervalInRace:false,
  motionSamples:11,motionCoverage:1,motionGapCount:0,traceTruncated:false,maxPhoneAccelerationMagnitudeMps2:4});
 assert.equal(ghostTraceDiagnostics(state,0,1000,trace).peakSpeedMotionContext.traceTruncated,true);
 assert.equal(ghostTraceDiagnostics(state,0,null,[]).peakSpeedMotionContext.motionCoverage,0);
 assert.equal(ghostTraceDiagnostics(state,0,null,[]).peakSpeedMotionContext.maxPhoneAccelerationMagnitudeMps2,null);
 assert.equal(ghostTraceDiagnostics(state,0,null).peakSpeedMotionContext,null);
});
test('peak motion coverage uses the same gap accounting as duel evidence',async()=>{
 const {DuelMotionCapture}=await import('../src/lib/duelMotionEvidence.ts');
 const state={...createGpsSprint(50,start),peakSpeedInterval:{durationMs:1000,startOffsetMs:1000,endOffsetMs:2000,startAccuracyM:3,endAccuracyM:3}};
 const trace=[0,500,1000,1100,1200,1600,1700,1800,1900,2000,2500].map(t_ms=>({t_ms,magnitude:t_ms<1000||t_ms>2000?90:2}));
 const context=ghostTraceDiagnostics(state,0,null,trace).peakSpeedMotionContext;
 const duel=new DuelMotionCapture(start+1000);
 for(const sample of trace)duel.push({timestampMs:start+sample.t_ms,accelerationMagnitudeMps2:sample.magnitude});
 const evidence=duel.summarize(start+2000,50);
 assert.equal(context.fullGpsIntervalInRace,true);
 assert.equal(context.motionSamples,evidence.motionSamples);
 assert.equal(context.motionCoverage,evidence.motionCoverage);
 assert.equal(context.motionGapCount,1);
 assert.equal(context.motionGapCount,evidence.motionGapCount);
 assert.equal(context.maxPhoneAccelerationMagnitudeMps2,2);
 assert.equal('peakSpeedMotionContext' in ghostSummary(state,0,0,0,'unavailable',false,false),false);
});

test('peak acceleration IMU context spans both GPS support intervals, clipped to GO and finish',()=>{
 const state={...createGpsSprint(50,start),finishTimestampMs:start+1000,hasAccelerationObservation:true,maxAccelMps2:5,
  peakAccelerationInterval:{startOffsetMs:-300,middleOffsetMs:400,endOffsetMs:1300,previousSpeedMps:2,currentSpeedMps:7}};
 const trace=[{t_ms:-100,magnitude:90},...Array.from({length:11},(_,i)=>({t_ms:i*100,magnitude:i<4?3:5})),{t_ms:1100,magnitude:90}];
 const expected={windowStartOffsetMs:0,windowEndOffsetMs:1000,fullGpsIntervalInRace:false,
  motionSamples:11,motionCoverage:1,motionGapCount:0,traceTruncated:false,maxPhoneAccelerationMagnitudeMps2:5};
 assert.deepEqual(ghostTraceDiagnostics(state,0,1100,trace).peakAccelerationMotionContext,expected);
 assert.equal(ghostTraceDiagnostics(state,0,1000,trace).peakAccelerationMotionContext.traceTruncated,true);
 assert.equal(ghostTraceDiagnostics(state,0,null,[]).peakAccelerationMotionContext.maxPhoneAccelerationMagnitudeMps2,null);
 assert.equal(ghostTraceDiagnostics(state,0,null).peakAccelerationMotionContext,null);
 assert.equal(ghostTraceDiagnostics({...state,hasAccelerationObservation:false},0,null,trace).peakAccelerationMotionContext,null);
 assert.equal('peakAccelerationMotionContext' in ghostSummary(state,0,0,0,'unavailable',false,true),false);
});
