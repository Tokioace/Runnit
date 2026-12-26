import test from 'node:test';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
import {ghostFixOrder} from '../src/lib/ghostGpsReadiness.ts';
const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
// Compile the actual hook once. Optional callback parameters and type
// annotations should not depend on a hand-written list of substitutions.
const locationHook=stripTypeScriptTypes(map.slice(map.indexOf('function useUserLocation('),map.indexOf('// Utility: format seconds')));
const overlay=map.slice(map.indexOf('function RaceOverlay('),map.indexOf('// Haversine distance in meters'));

test('retiring a measurement session rejects queued callbacks even if a new session opens',()=>{
 const lifetime=createMeasurementLifetime();
 lifetime.open();
 const first=lifetime.capture();
 assert.equal(first(),true);
 lifetime.close();
 assert.equal(first(),false);
 lifetime.open();
 assert.equal(first(),false);
 assert.equal(lifetime.capture()(),true);
});
test('live duel retires its session synchronously and guards GPS, motion and timer callbacks',()=>{
 assert.match(overlay,/const measurementLifetime = useRef\(createMeasurementLifetime\(\)\);\s*React.useLayoutEffect\(\(\) => \{\s*const lifetime = measurementLifetime.current;\s*lifetime.open\(\);\s*return \(\) => lifetime.close\(\);\s*\}, \[\]\);/);
 const timer=overlay.slice(overlay.indexOf('const watchIdRef ='),overlay.indexOf('// Use GPS fix timestamps'));
 assert.match(timer,/const isLive = measurementLifetime.current.capture\(\);\s*const id = setInterval\(\(\) => \{\s*if \(!isLive\(\)\) return;\s*const monoNow = performance.now\(\);/);
 const liveGuard=timer.indexOf('if (!isLive()) return;');
 for (const effect of ['measurementClockInvalid(Date.now(), monoNow)', 'setElapsedMs(timerAnchor.elapsedMs']) {
  assert.ok(liveGuard >= 0 && timer.indexOf(effect) > liveGuard, effect);
 }
 assert.match(timer,/return \(\) => clearInterval\(id\);/);
 assert.match(overlay,/const isLive = measurementLifetime.current.capture\(\);\s*const handle = \(pos: GeolocationPosition\) => \{\s*if \(!active \|\| finishedRef.current\) return;\s*if \(!isLive\(\)\) return;\s*if \(pageHiddenRef.current \|\| document.visibilityState !== 'visible'\) return;\s*const receivedAtMs = Date\.now\(\);\s*if \(measurementClockInvalid\(receivedAtMs, performance\.now\(\)\)\) return;\s*const next = advanceDuelGpsMeasurement/);
 assert.match(overlay,/const isLive = measurementLifetime.current.capture\(\);\s*const handler = \(event: DeviceMotionEvent\) => \{\s*if \(finishedRef.current\) return;\s*if \(!isLive\(\)\) return;\s*if \(document\.visibilityState !== 'visible'\) return;\s*const monoNow = performance\.now\(\);\s*if \(measurementClockInvalid\(Date\.now\(\), monoNow\)\) return;/);
 assert.match(overlay,/active = false;[\s\S]*?navigator.geolocation.clearWatch/);
 assert.match(overlay,/window.removeEventListener\('devicemotion', handler\)/);
});
test('a rejected abort only resumes measurement in its own live session',()=>{
 const abort=overlay.slice(overlay.indexOf('const doAbort ='),overlay.indexOf('const watchIdRef ='));
 assert.match(abort,/const isLive = measurementLifetime.current.capture\(\);\s*if \(!isLive\(\)\) return;\s*abortBusyRef.current = true;/);
 assert.match(abort,/await onAbort\(\);[^\n]*\n\s*\} catch \{\s*if \(!isLive\(\)\) return;\s*finishedRef.current = false;/);
});

for (const street of [false,true]) test((street?'Street ':'')+'map start-fix watch ignores older fixes, outage callbacks and retired watch generations',()=>{
 const js=locationHook;
 let cursor=0,now=10000,watchId=0;
 const slots=[],watches=[],cleared=[],cleanup=[];
 const useRef=value=>{const i=cursor++;return slots[i]??(slots[i]={current:value});};
 const useState=value=>{const ref=useRef(value);return [ref.current,v=>{ref.current=typeof v==='function'?v(ref.current):v;}];};
 const React={useCallback:fn=>fn,useLayoutEffect:fn=>{if(cleanup.length===0)cleanup.push(fn());}};
 const useEffect=()=>{}; // Explicitly drive request/cleanup; no real browser.
 const navigator={geolocation:{watchPosition(success,error,options){watches.push({success,error,options});return ++watchId;},clearWatch(id){cleared.push(id);}}};
 const hook=new Function('useRef','useState','React','useEffect','createMeasurementLifetime','ghostFixOrder','Date','window','navigator','performance','street',js+'return useUserLocation;')(
  useRef,useState,React,useEffect,createMeasurementLifetime,ghostFixOrder,{now:()=>now},{isSecureContext:true},navigator,{now:()=>now-5000},street);
 const render=()=>{cursor=0;return hook();};
 const pos=(timestamp,accuracy=4)=>({timestamp,coords:{latitude:48,longitude:9,accuracy}});
 render().requestOnce();
 const a=watches[0];
 assert.deepEqual(a.options,{enableHighAccuracy:true,maximumAge:3000,timeout:20000});
 a.success(pos(9500,25));
 a.success(pos(9400));a.success(pos(9500));
 assert.equal(render().coords.accuracyMeters,25);
 a.success(pos(9600));assert.equal(render().coords.sampledAtMs,9600);
 assert.equal(render().coords.receiptClockOffsetMs,5000);
 // Two callbacks after GO must not displace the most recent pre-GO
 // candidate. A poor candidate is never replaced with an older good one.
 const select=map.match(/recentFixes\.find\(fix => [^\n]+?\) \?\? null/);
 assert.ok(select);
 const anchor=new Function('recentFixes','race','return '+select[0]);
 a.success(pos(9700,51));a.success(pos(9800));a.success(pos(9900));
 assert.equal(anchor(render().recentFixes,{startedAt:9950,measurementStartedAt:9750}).accuracyMeters,51);
 assert.equal(anchor(render().recentFixes,{startedAt:9650}).sampledAtMs,9600);
 assert.equal(anchor(render().recentFixes,{startedAt:9400}),null);
 a.error({code:2});a.success(pos(9900));
 assert.deepEqual(render().recentFixes,[]);
 assert.equal(render().locationError,'unavailable');
 assert.equal(render().coords.sampledAtMs,9900);
 now=10100;
 a.success(pos(10050));assert.equal(render().locationError,null);
 assert.equal(render().coords.sampledAtMs,10050);
 render().requestOnce();
 assert.deepEqual(render().recentFixes,[]);
 const b=watches[1];
 assert.deepEqual(cleared,[1]);
 assert.equal(render().locating,true);
 a.success(pos(10100));a.error({code:1});
 assert.equal(render().coords.sampledAtMs,10050);
 assert.equal(render().locating,true);
 b.success(pos(10040));assert.equal(render().locating,true);
 b.success(pos(10100));assert.equal(render().locating,false);
 b.success(pos(12000));
 // The Street preview never uses this position for nearby discovery.
 // The original map may display it without a start timestamp.
 assert.equal(render().coords.sampledAtMs,street?10100:undefined);
 assert.deepEqual(render().recentFixes,[]);
 now=12100;
 // Future fix did not advance watermark, but was never promoted to an anchor.
 b.success(pos(11900));assert.equal(render().coords.sampledAtMs,11900);
 b.error({code:1});b.success(pos(12000));
 assert.equal(render().coords,null);assert.equal(render().locationError,'denied');
 assert.deepEqual(cleared,[1,2]);
 now=12200;
 b.success(pos(12150));b.error({code:2});
 assert.equal(render().coords,null);assert.equal(render().locationError,'denied');
 render().requestOnce();
 const c=watches[2];c.success(pos(12100));assert.equal(render().locating,true);
 c.success(pos(12150));assert.equal(render().coords.sampledAtMs,12150);
 now=12500;
 render().requestOnce(true);
 const d=watches[3];
 now=12600;d.error({code:2});d.success(pos(12499));
 assert.equal(render().mapPin,null);
 d.success(pos(12599));d.success(pos(12599,55));
 assert.deepEqual(render().recentFixes,[]);
 assert.equal(render().locationError,'unavailable');
 assert.equal(render().coords.sampledAtMs,12150);
 assert.equal(render().mapPin?.accuracyMeters,street?4:undefined);
 now=12700;d.success(pos(12601));
 assert.equal(render().mapPin,null);
 cleanup[0]();
 d.success(pos(12699));d.error({code:1});
 assert.equal(render().coords.sampledAtMs,12601);
 assert.equal(render().locationError,null);
 assert.match(map,/startFix=\{locationError \|\| locating \|\| !userCoords \? null : street/);
});

test('duel start anchor requires a compatible observed receipt epoch without rewriting acquisition time',async()=>{
 const {duelClockDiscontinuous}=await import('../src/lib/duelClock.ts');
 const {createDuelGpsMeasurement}=await import('../src/lib/duelGpsMeasurement.ts');
 const {syntheticPoint}=await import('../src/lib/sprintGps.ts');
 const a=overlay.indexOf('const [initialMeasurement] ='),b=overlay.indexOf('const measurementRef',a);
 assert.ok(a>=0&&b>a);
 const init=new Function('useState','createDuelGpsMeasurement','duelClockDiscontinuous','targetDistanceM','startedAt','startFix','clockEpochOffsetMs',overlay.slice(a,b)+'return initialMeasurement;');
 const start=1700000000000,epoch=start-10000;
 const fix=syntheticPoint(0,start-500,3);
 for(const target of [50,60,100]){
  for(const drift of [-251,-250,0,250,251,NaN,undefined]){
   const anchor={lat:fix.latitude,lng:fix.longitude,accuracyMeters:fix.accuracyM,sampledAtMs:fix.timestampMs,
    receiptClockOffsetMs:drift===undefined?undefined:epoch+drift};
   const result=init(fn=>[fn()],createDuelGpsMeasurement,duelClockDiscontinuous,target,start,anchor,epoch);
   const usable=Number.isFinite(drift)&&Math.abs(drift)<=250;
   assert.equal(result.usedPrestartFix,usable);
   assert.equal(result.sprint.startedAtMs,start);
   assert.equal(result.sprint.lastAccepted?.timestampMs,usable?fix.timestampMs:undefined);
  }
  const future={lat:fix.latitude,lng:fix.longitude,accuracyMeters:3,sampledAtMs:start+1,receiptClockOffsetMs:epoch};
  assert.equal(init(fn=>[fn()],createDuelGpsMeasurement,duelClockDiscontinuous,target,start,future,epoch).usedPrestartFix,false);
 }
});

test('retired or terminal duel page events cannot change the active GPS/IMU visibility boundary',()=>{
 const a=overlay.indexOf('const onVisibilityChange ='),b=overlay.indexOf('const unsubscribe = foreground.subscribe',a);
 assert.ok(a>=0&&b>a);
 const setup=new Function('isLive','finishedRef','abortBusyRef','pageHiddenRef','foreground','measurementClockInvalid',
   'let wasVisible=true;'+overlay.slice(a,b)+'return onVisibilityChange;');
 for(const target of [50,60,100]){
  const life=createMeasurementLifetime();life.open();
  const finished={current:false},busy={current:false},hidden={current:false},boundaries=[];
  let visible=true;
  const mount=()=>setup(life.capture(),finished,busy,hidden,{visible:()=>visible},
    ()=>{boundaries.push([target,hidden.current]);return true;});
  const old=mount();
  visible=false;old();assert.equal(hidden.current,true);
  visible=true;old();assert.equal(hidden.current,false);
  life.close();life.open();
  const next=mount();
  visible=false;old();assert.equal(hidden.current,false);
  next();assert.equal(hidden.current,true);
  visible=true;old();assert.equal(hidden.current,true);
  next();assert.equal(hidden.current,false);
  finished.current=true;
  visible=false;next();assert.equal(hidden.current,false);
  busy.current=true; // a rejected abort may still need interruption recovery
  next();assert.equal(hidden.current,true);
  visible=true;next();assert.equal(hidden.current,false);
  assert.deepEqual(boundaries.map(x=>x[1]),[true,false,true,false,true,false]);
 }
});


test('map location permission denial retires even a synchronously returned watch and retry clears environment flags',()=>{
 const js=locationHook;
 let cursor=0,now=10000,watchId=0,denyImmediately=true;
 const slots=[],watches=[],cleared=[];
 const useRef=value=>{const i=cursor++;return slots[i]??(slots[i]={current:value});};
 const useState=value=>{const ref=useRef(value);return [ref.current,v=>{ref.current=typeof v==='function'?v(ref.current):v;}];};
 const React={useCallback:fn=>fn,useLayoutEffect:()=>{}};
 const geo={watchPosition(success,error,options){const id=++watchId;watches.push({success,error,options});if(denyImmediately)error({code:1});return id;},clearWatch(id){cleared.push(id);}};
 const navigator={geolocation:geo},window={isSecureContext:true};
 const hook=new Function('useRef','useState','React','useEffect','createMeasurementLifetime','ghostFixOrder','Date','window','navigator','performance','street',js+'return useUserLocation;')(
  useRef,useState,React,()=>{},createMeasurementLifetime,ghostFixOrder,{now:()=>now},window,navigator,{now:()=>now-5000},false);
 const render=()=>{cursor=0;return hook();};
 const pos=timestamp=>({timestamp,coords:{latitude:48,longitude:9,accuracy:4}});
 render().requestOnce();
 assert.deepEqual(cleared,[1]);assert.equal(render().locationError,'denied');assert.equal(render().locating,false);
 now=10100;watches[0].success(pos(10050));assert.equal(render().coords,null);
 denyImmediately=false;render().requestOnce();
 watches[1].success(pos(10050));assert.equal(render().coords.sampledAtMs,10050);
 window.isSecureContext=false;render().requestOnce();
 assert.deepEqual(cleared,[1,2]);assert.equal(render().insecureContext,true);assert.equal(render().coords,null);
 now=10200;watches[1].success(pos(10150));assert.equal(render().coords,null);
 window.isSecureContext=true;navigator.geolocation=undefined;render().requestOnce();
 assert.equal(render().unsupported,true);assert.equal(render().insecureContext,false);assert.equal(watches.length,2);
 navigator.geolocation=geo;render().requestOnce();
 assert.equal(render().unsupported,false);assert.equal(render().insecureContext,false);assert.equal(render().locating,true);
 watches[2].success(pos(10150));assert.equal(render().coords.sampledAtMs,10150);assert.equal(render().locationError,null);
 assert.deepEqual(watches[2].options,{enableHighAccuracy:true,maximumAge:3000,timeout:20000});
});

for (const street of [false,true]) test((street?'Street ':'')+'map fallback denial follows the watch and login, not the position deadline',()=>{
 let cursor=0,now=10000,layoutCleanup,fallback;
 const slots=[],watches=[],cleared=[],reads=[],timers=new Map();
 const login=new AbortController();
 const useRef=value=>{const i=cursor++;return slots[i]??(slots[i]={current:value});};
 const useState=value=>{const ref=useRef(value);return [ref.current,v=>{ref.current=typeof v==='function'?v(ref.current):v;}];};
 const React={useCallback:fn=>fn,useLayoutEffect:fn=>{layoutCleanup??=fn();}};
 const window={isSecureContext:true,setTimeout(fn,ms){timers.set(ms,fn);return ms;},clearTimeout(ms){timers.delete(ms);}};
 const navigator={geolocation:{
  watchPosition(ok,fail){watches.push({ok,fail});return watches.length-1;},
  clearWatch(id){cleared.push(id);},
  getCurrentPosition(ok,fail,options){reads.push({ok,fail,options});},
 }};
 const hook=new Function('useRef','useState','React','useEffect','createMeasurementLifetime','ghostFixOrder','Date','window','navigator','performance','street','document',locationHook+'return useUserLocation;')(
  useRef,useState,React,fn=>{fallback=fn;},createMeasurementLifetime,ghostFixOrder,{now:()=>now},window,navigator,{now:()=>now},street,{visibilityState:'visible'});
 const render=()=>{cursor=0;return hook(false,login.signal);};
 const fix=()=>({timestamp:++now,coords:{latitude:48,longitude:9,accuracy:4}});
 function begin(){
  render().requestOnce(true);
  render();
  const cleanup=fallback();
  now+=5000;
  timers.get(5000)();
  assert.equal(reads.at(-1).options.timeout,7000);
  return cleanup;
 }
 // A late denial must still retire the watch, including watch ID zero.
 let cleanup=begin();
 now+=7001;
 reads[0].fail({code:1});
 watches[0].ok(fix());
 assert.deepEqual(cleared,[0]);
 assert.equal(render().locationError,'denied');
 assert.equal(render().coords,null);
 cleanup();
 // A new fix can end the fallback effect without changing permission ownership.
 cleanup=begin();
 watches[1].ok(fix());
 cleanup();
 assert.ok(render().coords);
 reads[1].fail({code:1});
 assert.equal(render().locationError,'denied');
 assert.deepEqual(render().recentFixes,[]);
 assert.equal(render().coords,null);
 // Replacing the watch invalidates even a denial from the previous attempt.
 cleanup=begin();
 cleanup();
 cleanup=begin();
 reads[2].fail({code:1});
 assert.deepEqual(cleared,[0,1,2]);
 assert.equal(render().locating,true);
 if(street){
  now+=7001;
  reads[3].ok(fix());
  assert.equal(render().coords,null,'expired position cannot seed a start');
 }else reads[3].fail({code:3});
 watches[3].ok(fix());
 assert.ok(render().coords);
 cleanup();
 cleanup=begin();
 login.abort();
 reads[4].fail({code:1});
 watches[4].ok(fix());
 render().requestOnce();
 assert.equal(watches.length,5);
 assert.deepEqual(cleared,[0,1,2,3,4]);
 assert.equal(render().coords,null);
 assert.equal(render().locationError,null);
 cleanup();
 layoutCleanup();
});
