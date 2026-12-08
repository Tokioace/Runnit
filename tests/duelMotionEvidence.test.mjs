import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DuelMotionCapture, motionEventSample } from '../src/lib/duelMotionEvidence.ts';
import { analyzeSprintCadence, syntheticSprintTrace } from '../src/lib/sprintCadence.ts';
import { createDuelGpsMeasurement, duelGpsMetrics } from '../src/lib/duelGpsMeasurement.ts';
const start=1700000000000;
const capture=(mode)=>{const c=new DuelMotionCapture(start); for(const s of syntheticSprintTrace(mode)) c.push({...s,timestampMs:start+s.timestampMs}); return c;};
test('synthetic sprint rhythm agrees with plausible GPS pace, but remains diagnostic',()=>{
  const e=capture('running-225').summarize(start+8000,50);
  assert.equal(e.motionEvidence,'consistent'); assert.ok(e.motionCoverage>.95);
  assert.ok(e.sprintCadenceSpm>210&&e.sprintCadenceSpm<240);
  const metrics=duelGpsMetrics(createDuelGpsMeasurement(50,start,null),0,e);
  assert.equal(metrics.metricsJson.verification,'unverified');
  assert.doesNotMatch(JSON.stringify(metrics),/timestampMs|accelerationMagnitude|latitude|longitude/);
});
test('no samples or sensor interruptions are incomplete, never cheating',()=>{
  assert.equal(new DuelMotionCapture(start).summarize(start+8000,50).motionEvidence,'incomplete');
  const e=capture('motion-gap').summarize(start+8000,50);
  assert.equal(e.motionEvidence,'incomplete');assert.ok(e.motionGapCount>0);assert.equal(e.sprintCadenceSpm,null);
});
test('walking rhythm or stationary motion cannot establish consistent sprint evidence',()=>{
  assert.equal(capture('walking-110').summarize(start+8000,50).motionEvidence,'uncertain');
  assert.equal(capture('running-225').summarize(start+8000,0).motionEvidence,'uncertain');
});
test('finish cutoff, prestart, duplicate, nonfinite and stale events',()=>{
  const c=new DuelMotionCapture(start);
  assert.equal(c.push({timestampMs:start-1,accelerationMagnitudeMps2:1}),false);
  assert.equal(c.push({timestampMs:start,accelerationMagnitudeMps2:1}),true);
  assert.equal(c.push({timestampMs:start,accelerationMagnitudeMps2:2}),false);
  assert.equal(c.push({timestampMs:start+50,accelerationMagnitudeMps2:NaN}),false);
  assert.equal(c.push({timestampMs:start+100,accelerationMagnitudeMps2:1}),true);
  assert.equal(c.push({timestampMs:start+200,accelerationMagnitudeMps2:1}),true);
  assert.equal(c.summarize(start+100,50).motionSamples,2);
  const e={timeStamp:100,acceleration:{x:3,y:4,z:0}};
  assert.deepEqual(motionEventSample(e,start,110),{timestampMs:start+100,accelerationMagnitudeMps2:5});
  assert.equal(motionEventSample(e,start,1200),null);
  assert.equal(motionEventSample(e,start,90),null);
});
test('capture is bounded and untrusted signals do not gate the race',()=>{
  const c=new DuelMotionCapture(start);
  for(let i=0;i<30001;i++) c.push({timestampMs:start+i*10,accelerationMagnitudeMps2:1});
  assert.equal(c.summarize(start+300010,50).motionEvidence,'incomplete');
  const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
  assert.match(source,/void requestDuelMotionPermission\(\);\s*void confirmMatchReady\(\);/);
  assert.match(source,/motionCapture.current.summarize\(next.sprint.finishTimestampMs/);
});

test('motion omitted after crossing does not invalidate the earlier duel evidence window',()=>{
  const c=new DuelMotionCapture(start);
  for(let i=0;i<30000;i++) assert.equal(c.push({timestampMs:start+i*10,accelerationMagnitudeMps2:1}),true);
  const finish=start+299990;
  const before=c.summarize(finish,50);
  assert.notEqual(before.motionEvidence,'incomplete');
  assert.equal(c.push({timestampMs:finish+10,accelerationMagnitudeMps2:1}),false);
  assert.deepEqual(c.summarize(finish,50),before);
  assert.equal(c.summarize(finish+10,50).motionEvidence,'incomplete');
  // Omitted fixes can arrive out of order beyond the last retained sample.
  assert.equal(c.push({timestampMs:finish+5,accelerationMagnitudeMps2:1}),false);
  assert.equal(c.summarize(finish+5,50).motionEvidence,'incomplete');
});

test('terminal duel evidence uses full-window cadence instead of the last ten peaks',()=>{
  const centers=[...Array.from({length:18},(_,i)=>500+i*550),...Array.from({length:10},(_,i)=>10500+i*270)];
  const samples=Array.from({length:1351},(_,i)=>{
    const timestampMs=i*10;
    const nearest=Math.min(...centers.map(t=>Math.abs(t-timestampMs)));
    return {timestampMs,accelerationMagnitudeMps2:0.5+7.5*Math.exp(-Math.pow(nearest/23,2))};
  });
  assert.equal(analyzeSprintCadence(samples).status,'sprint-like-rhythm');
  assert.equal(analyzeSprintCadence(samples,true).status,'slow-rhythm');
  const c=new DuelMotionCapture(start);
  samples.forEach(s=>c.push({...s,timestampMs:start+s.timestampMs}));
  const report=c.summarize(start+13500,75);
  assert.equal(report.motionEvidence,'uncertain');
  assert.equal(report.sprintCadenceSpm,null);
  assert.equal(report.motionGapCount,0);
  assert.ok(report.motionCoverage>.99);
  const steady=syntheticSprintTrace('running-225');
  assert.equal(analyzeSprintCadence(steady,true).status,'sprint-like-rhythm');
  assert.ok(Math.abs(analyzeSprintCadence(steady,true).cadenceSpm-225)<=4);
});

test('short background intervals retire queued IMU samples and preserve pre-interruption steps', async () => {
  const { LiveStepPeakCounter } = await import('../src/lib/liveStepPeaks.ts');
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
  const overlay = source.slice(source.indexOf('function RaceOverlay('));
  const effect = overlay.slice(overlay.indexOf('// Shared foreground peak detector'),overlay.indexOf('// GPS remains authoritative'));
  const from = effect.indexOf('const onVisibilityChange = () => {') + 'const onVisibilityChange = () => {'.length;
  const to = effect.indexOf('\n    };',from);
  assert.ok(from > 0 && to > from);
  const c = new DuelMotionCapture(start);
  const steps = new LiveStepPeakCounter(0,'sprint');
  const push = (t, value) => {
    const sample = {timestampMs:start+t,accelerationMagnitudeMps2:value};
    if (!c.push(sample)) return false;
    steps.push(sample);
    return true;
  };
  for (let t=0;t<=1000;t+=10) push(t,0.35+12*Math.exp(-0.5*((t-500)/22)**2));
  assert.deepEqual(steps.timestampsMs,[start+500]);
  const before = c.summarize(start+1000,50);
  let mono = 1050, live = true;
  const finishedRef = {current:false}, abortBusyRef = {current:false};
  const doc = {visibilityState:'hidden'};
  const visibility = new Function('document','performance','Date','isLive','finishedRef','abortBusyRef',
    'motionEpoch','measurementClockInvalid','liveStepCounter','motionCapture',
    'let wasVisible = true; return () => {'+effect.slice(from,to)+'};')(
      doc,{now:()=>mono},{now:()=>start+mono},()=>live,finishedRef,abortBusyRef,
      start,()=>false,{current:steps},{current:c});
  visibility();
  mono=1100; doc.visibilityState='visible'; visibility();
  assert.equal(push(1090,12),false);
  assert.equal(push(1100,12),false);
  assert.equal(push(1110,0.35),true);
  assert.deepEqual(steps.timestampsMs,[start+500]);
  assert.deepEqual(c.summarize(start+1000,50),before);
  const report=c.summarize(start+1110,50);
  assert.equal(report.motionEvidence,'incomplete');
  assert.equal(report.motionGapCount,1);
  // Duplicate visibility notifications do not shift the cutoff.
  mono=1130; visibility(); assert.equal(push(1120,0.35),true);
  // Retired session cannot change capture boundaries.
  live=false; mono=1140; doc.visibilityState='hidden'; visibility();
  assert.equal(push(1130,0.35),true);
  assert.match(effect,/document.addEventListener\('visibilitychange', onVisibilityChange\);\s*onVisibilityChange\(\);/);
  assert.match(effect,/document.removeEventListener\('visibilitychange', onVisibilityChange\)/);
  assert.match(effect,/if \(document.visibilityState !== 'visible'\) return;/);
  const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
  assert.ok(ghost.includes("document.visibilityState !== 'visible' || monoStart === null"));
});
