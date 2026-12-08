import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_MOTION_GAP_MS,MAX_RACE_MOTION_SAMPLES,motionCaptureTruncatedAt} from '../src/lib/motionGap.ts';
import {analyzeSprintCadence} from '../src/lib/sprintCadence.ts';
import {DuelMotionCapture} from '../src/lib/duelMotionEvidence.ts';
import {ghostFinishMotion,ghostSummary,safeNumber} from '../src/lib/ghostRunSummary.ts';
test('motion observation gap starts strictly above 250 ms',()=>{
 assert.equal(MAX_MOTION_GAP_MS,250);
 for(const delta of [249,250,251]){
  const samples=[0,delta].map(timestampMs=>({timestampMs,accelerationMagnitudeMps2:1}));
  const capture=new DuelMotionCapture(0);
  samples.forEach(s=>capture.push(s));
  const expected=delta>250?1:0;
  assert.equal(analyzeSprintCadence(samples).sensorGapCount,expected);
  assert.equal(capture.summarize(delta,50).motionGapCount,expected);
  assert.equal(ghostFinishMotion(samples.map(s=>({t_ms:s.timestampMs,steps:0})),[],0,delta).gaps,expected);
 }
});

test('race motion summaries count missing GO and finish edges identically',()=>{
 for(const [first,last,expected] of [[250,5750,0],[251,5750,1],[250,5749,1],[251,5749,2]]){
  const times=[first];
  for(let t=first+20;t<last;t+=20)times.push(t);
  times.push(last);
  const capture=new DuelMotionCapture(0);
  times.forEach(timestampMs=>capture.push({timestampMs,accelerationMagnitudeMps2:1}));
  const duel=capture.summarize(6000,50);
  const ghost=ghostFinishMotion(times.map(t_ms=>({t_ms,steps:0})),[],0,6000);
  assert.equal(duel.motionGapCount,expected);
  assert.equal(ghost.gaps,expected);
  assert.ok(duel.motionCoverage>0.9);
  if(expected)assert.equal(duel.motionEvidence,'incomplete');
  else assert.notEqual(duel.motionEvidence,'incomplete');
 }
 const sparse=new DuelMotionCapture(0);
 sparse.push({timestampMs:1000,accelerationMagnitudeMps2:1});
 assert.equal(sparse.summarize(2000,50).motionGapCount,1);
 assert.equal(ghostFinishMotion([{t_ms:1000,steps:0}],[],0,2000).gaps,1);
 assert.equal(new DuelMotionCapture(0).summarize(2000,50).motionGapCount,0);
 assert.equal(ghostFinishMotion([],[],0,2000).gaps,0);
});

test('both finish windows flag truncation inclusively without doubling the trailing gap',async()=>{
 const {profilePerformance}=await import('../src/lib/profilePerformance.ts');
 const {createGpsSprint}=await import('../src/lib/sprintGps.ts');
 const {duelGpsMetrics}=await import('../src/lib/duelGpsMeasurement.ts');
 assert.equal(MAX_RACE_MOTION_SAMPLES,30000);
 const start=1700000000000;
 const capture=new DuelMotionCapture(start);
 const trace=[];
 for(let i=0;i<MAX_RACE_MOTION_SAMPLES;i++){
  const t=i*.5;
  assert.equal(capture.push({timestampMs:start+t,accelerationMagnitudeMps2:1}),true);
  trace.push({t_ms:t,steps:0});
 }
 const last=trace.at(-1).t_ms;
 assert.equal(capture.push({timestampMs:start+last+10,accelerationMagnitudeMps2:1}),false);
 assert.equal(capture.push({timestampMs:start+last+2,accelerationMagnitudeMps2:1}),false);
 for(const offset of [last,last+1,last+2,last+10,last+500]){
  const expected=Number(offset>=last+2);
  const g=ghostFinishMotion(trace,[start+100,start+300],start,start+offset,last+2);
  const d=capture.summarize(start+offset,50);
  assert.equal(g.gaps,expected);
  assert.equal(d.motionGapCount,expected);
  assert.equal(g.trace.length,d.motionSamples);
  assert.equal(d.motionEvidence==='incomplete',Boolean(expected));
  assert.equal(g.steps,2);
  const sprint={...createGpsSprint(50,start),distanceM:51,finishTimestampMs:start+offset};
  const row=ghostSummary(sprint,40,g.trace.length,g.gaps,'granted',false,true);
  const profile=profilePerformance([],[row]);
  assert.equal(profile.stride,expected?null:50/40);
  assert.equal(duelGpsMetrics({sprint,accuracySum:0,usedPrestartFix:false,staleFixes:0},40,d).stepLengthAvgM,expected?undefined:50/40);
 }
 for(const v of [null,-1,NaN,Infinity])assert.equal(motionCaptureTruncatedAt(v,100),false);
 assert.equal(motionCaptureTruncatedAt(100,100),true);
 assert.equal(motionCaptureTruncatedAt(101,100),false);
});

test('actual Ghost callback stops feeding step detector at the retained-sample cap',async()=>{
 const {readFileSync}=await import('node:fs');
 const {motionEventSample}=await import('../src/lib/duelMotionEvidence.ts');
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const a=source.indexOf('const handler = (event: DeviceMotionEvent)'),b=source.indexOf("window.addEventListener('devicemotion'",a);
 assert.ok(a>=0&&b>a);
 const handler=new Function('lifetime','phaseRef','isGpsLive','stopAtDurationLimit','startedRef','monotonicStartRef','motionEventSample','performance','lastMotionAt','motionTraceRef','MAX_RACE_MOTION_SAMPLES','firstMotionOmittedMsRef','gapCountRef','setMotionGaps','stepRef','setStepCount','safeNumber',source.slice(a,b).replace('event: DeviceMotionEvent','event')+'return handler;');
 const start=1700000000000,trace={current:[]},last={current:null},omitted={current:null},gaps={current:0},fed=[];
 const counter={get count(){return fed.length;},push(s){fed.push(s);return fed.length;}};
 const actual=handler({current:{isActive:()=>true}},{current:'running'},()=>true,()=>false,{current:start},{current:0},motionEventSample,{now:()=>200},last,trace,3,omitted,gaps,()=>{}, {current:counter},()=>{},safeNumber);
 const send=t=>actual({timeStamp:t,acceleration:{x:1,y:0,z:0}});
 for(const t of [0,10,20,50,40,20,60])send(t);
 assert.deepEqual(trace.current.map(x=>x.t_ms),[0,10,20]);
 assert.deepEqual(fed.map(x=>x.timestampMs-start),[0,10,20]);
 assert.equal(last.current,start+20);
 assert.equal(omitted.current,40);
 assert.equal(gaps.current,1);
});
