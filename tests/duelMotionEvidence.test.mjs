import {raceForeground} from '../src/lib/raceForeground.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DuelMotionCapture, motionEventSample, requestRaceMotionPermission, requestDuelMotionPermission } from '../src/lib/duelMotionEvidence.ts';
import { analyzeSprintCadence, syntheticSprintTrace } from '../src/lib/sprintCadence.ts';
import { createDuelGpsMeasurement, advanceDuelGpsMeasurement, resumeDuelGpsMeasurement, duelGpsMetrics, duelReferenceReport } from '../src/lib/duelGpsMeasurement.ts';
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
  assert.deepEqual(motionEventSample(e,start,110),{timestampMs:start+100,accelerationMagnitudeMps2:5,ax:3,ay:4,az:0});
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
    'motionEpoch','measurementClockInvalid','liveStepCounter','motionCapture','pageHiddenRef','measurementRef','resumeDuelGpsMeasurement','replay',
    'const foreground={visible:()=>document.visibilityState==="visible"}; let wasVisible = true; return () => {'+effect.slice(from,to)+'};')(
      doc,{now:()=>mono},{now:()=>start+mono},()=>live,finishedRef,abortBusyRef,
      start,()=>false,{current:steps},{current:c},{current:false},{current:createDuelGpsMeasurement(50,start,null)},resumeDuelGpsMeasurement);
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
  assert.ok(effect.includes('foreground.subscribe(onVisibilityChange)'));
  assert.ok(effect.includes('unsubscribe()'));
  assert.match(effect,/if \(document.visibilityState !== 'visible'\) return;/);
  const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
  assert.ok(ghost.includes("document.visibilityState !== 'visible' || monoStart === null"));
});

test('explicit IMU interruptions at the race edges are counted once at the GPS finish cutoff', async () => {
  const { summarizeMotionWindow } = await import('../src/lib/motionGap.ts');
  const c = new DuelMotionCapture(start);
  for (let t=0;t<=1000;t+=10) c.push({timestampMs:start+t,accelerationMagnitudeMps2:1});
  const before = c.summarize(start+1000,50);
  c.resumeAfter(start+1050);
  c.resumeAfter(start+1100);
  assert.deepEqual(c.summarize(start+1000,50),before);
  for (const end of [1050,1100,1500]) {
    const report=c.summarize(start+end,50);
    assert.equal(report.motionEvidence,'incomplete');
    assert.equal(report.motionGapCount,1, String(end));
  }
  c.push({timestampMs:start+1110,accelerationMagnitudeMps2:1});
  assert.equal(c.summarize(start+1100,50).motionGapCount,1);
  assert.equal(c.summarize(start+1110,50).motionGapCount,1);
  c.resumeAfter(start+1150);
  assert.equal(c.summarize(start+1149,50).motionGapCount,1);
  assert.equal(c.summarize(start+1150,50).motionGapCount,2);
  const initial = new DuelMotionCapture(start);
  initial.resumeAfter(start+50);
  assert.equal(initial.summarize(start+60,50).motionGapCount,0);
  initial.push({timestampMs:start+70,accelerationMagnitudeMps2:1});
  initial.push({timestampMs:start+80,accelerationMagnitudeMps2:1});
  assert.equal(initial.summarize(start+80,50).motionGapCount,1);
  const late = new DuelMotionCapture(start);
  late.resumeAfter(start+50);
  late.push({timestampMs:start+400,accelerationMagnitudeMps2:1});
  late.push({timestampMs:start+410,accelerationMagnitudeMps2:1});
  assert.equal(late.summarize(start+410,50).motionGapCount,1);
  // Ghost uses the same edge counter, with no explicit interruption metadata.
  const offsets=[0,10,20];
  assert.deepEqual(summarizeMotionWindow(offsets,t=>t,0,50),{coverage:0.4,gaps:0});
  assert.deepEqual(summarizeMotionWindow(offsets,t=>t,0,500,undefined,{trailing:true}),{coverage:0.04,gaps:1});
});

test('duel page suspension shares the visibility boundary without accepting cached IMU events', async () => {
  const { LiveStepPeakCounter } = await import('../src/lib/liveStepPeaks.ts');
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
  const overlay = source.slice(source.indexOf('function RaceOverlay('));
  const effect = overlay.slice(overlay.indexOf('// Shared foreground peak detector'),overlay.indexOf('// GPS remains authoritative'));
  const from = effect.indexOf('let wasVisible = true;');
  const to = effect.lastIndexOf('}, [gpsBlocked]);');
  assert.ok(from >= 0 && to > from);
  const target = () => {
    const listeners = new Map();
    return {
      listeners,
      addEventListener(name,fn){listeners.set(name,fn);},
      removeEventListener(name,fn){assert.equal(listeners.get(name),fn);listeners.delete(name);},
      emit(name,event){listeners.get(name)?.(event);}
    };
  };
  const doc = {...target(),visibilityState:'visible'}, win = target();
  const c = new DuelMotionCapture(start), steps = new LiveStepPeakCounter(0,'sprint');
  const boundaries=[];
  let mono=0, live=true;
  const setup=new Function('document','window','performance','Date','measurementLifetime','finishedRef','abortBusyRef',
    'motionEpoch','measurementClockInvalid','motionEventSample','motionCapture','liveStepCounter','setLiveStepCount','pageHiddenRef','measurementRef','resumeDuelGpsMeasurement','replay','raceForeground',
    effect.slice(from,to).replace('event: DeviceMotionEvent','event'));
  const cleanup=setup(doc,win,{now:()=>mono},{now:()=>start+mono},{current:{capture:()=>()=>live}},
    {current:false},{current:false},start,()=>false,motionEventSample,{current:c},
    {current:{push:s=>steps.push(s),resumeAfter:t=>{boundaries.push(t);steps.resumeAfter(t);}}},()=>{},
    {current:false},{current:createDuelGpsMeasurement(50,start,null)},resumeDuelGpsMeasurement,null,()=>raceForeground(doc,win));
  const motion=t=>win.emit('devicemotion',{timeStamp:t,acceleration:{x:1,y:0,z:0}});
  // Establish continuous coverage from GO before testing page suspension.
  for (let t=0;t<=1000;t+=100) { mono=t; motion(t); }
  const baseline=c.summarize(start+1000,50);
  assert.equal(baseline.motionSamples,11);
  assert.equal(baseline.motionGapCount,0);
  assert.equal(baseline.motionCoverage,1);
  mono=1050; win.emit('pagehide');
  mono=1060; motion(1060); // visible status alone must not admit a hidden-page sample
  assert.equal(c.summarize(start+1060,50).motionSamples,11);
  mono=1070; doc.visibilityState='hidden'; doc.emit('visibilitychange');
  mono=1100; win.emit('pageshow'); // still hidden: do not reopen
  assert.deepEqual(boundaries,[start+1050]);
  mono=1120; doc.visibilityState='visible'; doc.emit('visibilitychange');
  assert.deepEqual(boundaries,[start+1050,start+1120]);
  mono=1130; motion(1119); motion(1120); motion(1130);
  const result=c.summarize(start+1130,50);
  assert.equal(result.motionSamples,12);
  assert.equal(result.motionGapCount,1);
  assert.equal(result.motionEvidence,'incomplete');
  // Page suspension without either visibility notification is also covered.
  mono=1150; win.emit('pagehide');
  mono=1160; win.emit('pageshow'); motion(1159); motion(1160);
  mono=1170; motion(1170);
  const second=c.summarize(start+1170,50);
  assert.equal(second.motionSamples,13);
  assert.equal(second.motionGapCount,2);
  assert.equal(second.motionEvidence,'incomplete');
  assert.deepEqual(boundaries,[start+1050,start+1120,start+1150,start+1160]);
  live=false; mono=1180; win.emit('pagehide');
  assert.equal(boundaries.length,4);
  cleanup();
  // The WebView keeps its own visibility observer. No retired measurement
  // or motion listener may be attached to it.
  live=true; win.emit('pageshow');win.emit('pagehide');
  assert.equal(boundaries.length,4);
  assert.equal(win.listeners.has('devicemotion'),false);
  const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
  assert.ok(ghost.includes('foreground.subscribe(hidden)'));
});

for(const pause of ['pagehide','pause','resume'])test('actual duel GPS watch rejects cached finishes after '+pause, async () => {
  const { syntheticPoint } = await import('../src/lib/sprintGps.ts');
  const { createDuelReplay } = await import('../src/lib/sprintGhost.ts');
  const replay = createDuelReplay();
  const source = readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
  const overlay = source.slice(source.indexOf('function RaceOverlay('));
  const gps = overlay.slice(overlay.indexOf('// Use GPS fix timestamps'),overlay.indexOf('// Shared foreground peak detector'));
  const motion = overlay.slice(overlay.indexOf('// Shared foreground peak detector'),overlay.indexOf('// GPS remains authoritative'));
  const target = () => {
    const listeners = new Map();
    return {addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),
      emit(n){listeners.get(n)?.({target:this,type:n})},listeners};
  };
  const doc = {...target(),visibilityState:'visible'}, win = target();
  const fix=(m,t)=>syntheticPoint(m,start+t,3);
  let state=createDuelGpsMeasurement(50,start,fix(0,0));
  for(let i=1;i<=4;i++)state=advanceDuelGpsMeasurement(state,fix(i*10,i*1000),start+i*1000);
  state=advanceDuelGpsMeasurement(state,fix(49,5000),start+5000);
  state=advanceDuelGpsMeasurement(state,fix(51,6000),start+6000);
  assert.equal(state.sprint.beyondTargetCount,1);
  let mono=6100,live=true,watch,cleared=0,finishes=0;
  const measurementRef={current:state},pageHiddenRef={current:false},finishedRef={current:false};
  const ctx={
    document:doc,window:win,raceForeground:()=>raceForeground(doc,win),Date:{now:()=>start+mono},performance:{now:()=>mono},
    measurementLifetime:{current:{capture:()=>()=>live}},finishedRef,pageHiddenRef,
    abortBusyRef:{current:false},clockInvalidRef:{current:false},measurementClockInvalid:()=>false,
    measurementRef,replay,advanceDuelGpsMeasurement,resumeDuelGpsMeasurement,watchIdRef:{current:null},
    navigator:{geolocation:{watchPosition(success,error){watch={success,error};return 1;},clearWatch(){cleared++;}}},
    motionEpoch:start,motionEventSample,motionCapture:{current:new DuelMotionCapture(start)},
    liveStepCounter:{current:{resumeAfter(){},timestampsMs:[]}},setLiveStepCount(){},
    setGpsErrorNotice(){},setMaxSpeed(){},setDisplayDistanceM(){},duelGpsErrorNotice:()=> 'gps',
    raceStepTimestamps:()=>[],duelGpsMetrics,duelReferenceReport,
    finishCallbackRef:{current(){finishes++;}}
  };
  const run=body=>new Function(...Object.keys(ctx),body)(...Object.values(ctx));
  const stopGps=run(gps.slice(gps.indexOf('let active = true;'),gps.lastIndexOf('}, [gpsBlocked]);'))
    .replace('pos: GeolocationPosition','pos').replace('error: GeolocationPositionError','error'));
  const stopMotion=run(motion.slice(motion.indexOf('let wasVisible = true;'),motion.lastIndexOf('}, [gpsBlocked]);'))
    .replace('event: DeviceMotionEvent','event'));
  const observe=(m,t)=>{const p=fix(m,t);watch.success({timestamp:p.timestampMs,coords:{
    latitude:p.latitude,longitude:p.longitude,accuracy:p.accuracyM}});};
  if(pause==='pagehide')win.emit('pagehide');
  else doc.emit(pause);
  if(pause==='resume'){
    assert.equal(measurementRef.current.sprint.crossingTimestampMs,null);
    assert.equal(measurementRef.current.resumeAfterMs,start+6100);
    assert.equal(pageHiddenRef.current,false);
    observe(54,6100);
    assert.equal(finishes,0);
    doc.emit('pause');
  }
  assert.equal(replay.issue,'background');
  assert.equal(pageHiddenRef.current,true);
  assert.equal(measurementRef.current.resumeAfterMs,start+6100);
  assert.equal(measurementRef.current.sprint.crossingTimestampMs,null);
  assert.equal(measurementRef.current.recoveryEpisodes,1);
  const hidden=measurementRef.current;
  mono=6200;observe(54,6200);watch.error({code:2});
  assert.equal(measurementRef.current,hidden);
  assert.equal(finishes,0);
  doc.visibilityState='hidden';doc.emit('visibilitychange');
  if(pause!=='pagehide')win.emit('pagehide');
  mono=6300;win.emit('pageshow'); // Still hidden.
  observe(54,6300);assert.equal(measurementRef.current,hidden);
  mono=6400;doc.visibilityState='visible';doc.emit('visibilitychange');
  if(pause!=='pagehide'){
    observe(54,6400);
    assert.equal(measurementRef.current,hidden);
    assert.equal(pageHiddenRef.current,true);
    doc.emit('resume');
  }
  assert.equal(measurementRef.current.resumeAfterMs,start+6400);
  assert.equal(measurementRef.current.recoveryEpisodes,1);
  mono=6500;doc.emit('visibilitychange'); // Duplicate does not extend cutoff.
  assert.equal(measurementRef.current.resumeAfterMs,start+6400);
  observe(55,6399);observe(55,6400);
  assert.equal(measurementRef.current.sprint.lastDecision,'invalid-sample');
  observe(55,6500);
  assert.equal(measurementRef.current.sprint.crossingTimestampMs,start+6500);
  assert.equal(measurementRef.current.sprint.crossingIntervalMs,null);
  assert.equal(measurementRef.current.sprint.maxSpeedMps,state.sprint.maxSpeedMps);
  assert.equal(finishes,0);
  mono=7500;observe(60,7500);
  assert.equal(finishes,1);
  assert.equal(replay.result,null); // the outage invalidated any replay
  assert.equal(replay.issue,'background'); // ignored GPS errors while hidden
  const completed=measurementRef.current;
  mono=7600;win.emit('pagehide');observe(62,7600);
  assert.equal(measurementRef.current,completed);
  live=false;stopGps();stopMotion();
  assert.equal(cleared,1);
  assert.equal(win.listeners.has('devicemotion'),false);
  observe(63,7700);assert.equal(finishes,1);
});

test('shared race motion permission preserves gesture timing and all permission outcomes',async()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'DeviceMotionEvent');
 const install=value=>Object.defineProperty(globalThis,'DeviceMotionEvent',{value,writable:true,configurable:true});
 try {
  install(undefined);
  assert.equal(await requestRaceMotionPermission(),'unavailable');
  assert.equal(await requestDuelMotionPermission(),undefined);
  install(class {});
  assert.equal(await requestRaceMotionPermission(),'granted');
  for(const outcome of ['granted','denied']){
   let calls=0;
   let resolve;
   const pending=new Promise(r=>{resolve=r;});
   class Motion {
    static requestPermission(){
     assert.equal(this,Motion);
     calls++;
     return pending;
    }
   }
   install(Motion);
   const ghost=requestRaceMotionPermission();
   assert.equal(calls,1,'Ghost invokes the prompt synchronously in the gesture');
   const duel=requestDuelMotionPermission();
   assert.equal(calls,2,'Duel also invokes the prompt synchronously');
   resolve(outcome);
   assert.equal(await ghost,outcome);
   assert.equal(await duel,undefined);
  }
  for(const requestPermission of [()=>{throw new Error('restricted');},()=>Promise.reject(new Error('denied'))]){
   install({requestPermission});
   assert.equal(await requestRaceMotionPermission(),'denied');
   assert.equal(await requestDuelMotionPermission(),undefined);
  }
 }finally{
  if(original)Object.defineProperty(globalThis,'DeviceMotionEvent',original);
  else delete globalThis.DeviceMotionEvent;
 }
});
test('both race modes use the same permission helper without moving their readiness boundary',()=>{
 const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const start=ghost.indexOf('const prepare = async () =>'),end=ghost.indexOf('setMotionPermission(motion)',start);
 assert.ok(start>=0&&end>start);
 const prepare=ghost.slice(start,end);
 assert.match(prepare,/const motion = await requestRaceMotionPermission\(\);\s*if \(!measurementAccountCurrent\(isLive, assertAccount\)\) return;\s*motionPermissionRef.current = motion;/);
 // Exclude the explanatory comment; compare executable await tokens.
 const code=prepare.replace(/^\s*\/\/[^\n]*$/gm,'');
 assert.equal(code.indexOf('await '),code.indexOf('await requestRaceMotionPermission()'));
 assert.doesNotMatch(prepare,/\.requestPermission\(/);
 const duel=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 assert.match(duel,/void requestDuelMotionPermission\(\);\s*void confirmMatchReady\(\);/);
});

test('shared race acquisition retains one signed vector without exposing it in duel aggregates',()=>{
  let reads=0;
  const event={timeStamp:100,acceleration:{get x(){reads++;return -3;},y:4,z:0}};
  const sample=motionEventSample(event,start,110);
  assert.deepEqual(sample,{timestampMs:start+100,accelerationMagnitudeMps2:5,ax:-3,ay:4,az:0});
  assert.equal(reads,1);
  for(const a of [{x:null,y:4,z:0},{x:NaN,y:4,z:0},{x:3,y:Infinity,z:0},{x:3,y:4,z:undefined}]){
    assert.equal(motionEventSample({timeStamp:100,acceleration:a},start,110),null);
  }
  const c=new DuelMotionCapture(start);
  assert.equal(c.push(sample),true);
  assert.equal(c.summarize(start+100,50).motionSamples,1);
  const evidence=c.summarize(start+100,50);
  const state=createDuelGpsMeasurement(50,start,null);
  assert.doesNotMatch(JSON.stringify(evidence),/"(?:ax|ay|az|timestampMs|accelerationMagnitudeMps2)"/);
  assert.doesNotMatch(JSON.stringify(duelGpsMetrics(state,0,evidence)),/"(?:ax|ay|az|timestampMs|accelerationMagnitudeMps2)"/);
  assert.doesNotMatch(JSON.stringify(duelReferenceReport(state,0,evidence)),/"(?:ax|ay|az|timestampMs|accelerationMagnitudeMps2)"/);
  const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
  assert.match(ghost,/ax: safeNumber\(sample\.ax\), ay: safeNumber\(sample\.ay\), az: safeNumber\(sample\.az\)/);
});
test('live step availability requires a retained measurement, including at rest',()=>{
  const c=new DuelMotionCapture(start);
  assert.equal(c.hasSamples,false);
  assert.equal(c.push({timestampMs:start-1, accelerationMagnitudeMps2:0}),false);
  assert.equal(c.push({timestampMs:start, accelerationMagnitudeMps2:NaN}),false);
  assert.equal(c.hasSamples,false);
  assert.equal(c.push({timestampMs:start+10, accelerationMagnitudeMps2:0}),true);
  assert.equal(c.hasSamples,true);
  c.resumeAfter(start+500);
  assert.equal(c.hasSamples,true);
  assert.equal(new DuelMotionCapture(start+1000).hasSamples,false);
});
