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
  peakSpeedInterval:null,peakSpeedPositionContext:null,maxAccelMps2:null,peakAccelerationInterval:null,gpsTraceOmitted:0,motionTraceTruncated:false,motionTraceFirstOmittedMs:null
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
 assert.match(source,/\} else if \(firstMotionOmittedMsRef.current === null\) \{\s*firstMotionOmittedMsRef.current = stamp - start;/);
 const a=source.indexOf('const exportJson ='),b=source.indexOf('const reset =',a);
 assert.ok(a>=0&&b>a);
 const exported=source.slice(a,b);
 assert.match(exported,/diagnostics: ghostTraceDiagnostics\(state, gpsTraceOmittedRef.current, firstMotionOmittedMsRef.current\)/);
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
