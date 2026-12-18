import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
test('manual refresh has one owner and transient errors cannot override a ready fix',()=>{
 const a=source.indexOf('const requestGpsRefresh ='),b=source.indexOf('const beginCountdown =',a);
 assert.ok(a>=0&&b>a);
 const block=source.slice(a,b);
 assert.match(block,/manualGpsRequestRef.current !== null\) return;/);
 assert.match(block,/const token = Symbol\('manual GPS refresh'\);\s*manualGpsRequestRef.current = token;/);
 assert.match(block,/manualGpsRequestRef.current === token && document.visibilityState === 'visible'/);
 assert.match(block,/if \(manualGpsRequestRef.current === token\) manualGpsRequestRef.current = null;/);
 assert.match(block,/if \(stillPreparing\(\) && phaseRef.current === 'acquiring'\)/);
 assert.match(block,/const current = stillPreparing\(\);\s*release\(\);\s*if \(current\) onGps\(pos\);/);
});
test('watch retirement and starting the countdown retire manual GPS ownership',()=>{
 const a=source.indexOf('const stopGps ='),b=source.indexOf('const refreshSaved =',a);
 assert.ok(a>=0&&b>a);
 assert.match(source.slice(a,b),/watchRef.current = null;\s*manualGpsRequestRef.current = null;/);
 assert.match(source,/manualGpsRequestRef.current = null;\s*countdownAtRef.current = start;/);
});
test('countdown GPS callback requires exact active countdown and abort restores only fresh readiness',()=>{
 assert.match(source,/const stillCounting = \(\) => !cancelled && isGpsLive\(\) && phaseRef.current === 'countdown' &&\s*countdownAtRef.current === countdownAt && document.visibilityState === 'visible';/);
 assert.match(source,/if \(!stillCounting\(\) \|\| pending\) return;/);
 assert.match(source,/pos => \{ pending = false; if \(stillCounting\(\)\) onGps\(pos\); \}/);
 const a=source.indexOf('onAbort={async () => {',source.indexOf('<RaceCountdown')),b=source.indexOf('}} />',a);
 assert.ok(a>=0&&b>a);
 const abort=source.slice(a,b);
 assert.match(abort,/const atMs = Date.now\(\);[\s\S]*?const anchor = readyRef.current;\s*const fresh = isFreshStartFix\(anchor, atMs\);\s*setNow\(atMs\);/);
 assert.match(abort,/if \(!fresh\) \{[\s\S]*?if \(anchor !== null\) setFixIssue\(inspectGhostGpsFix\(anchor, atMs\).issue\);\s*readyRef.current = null;\s*\}\s*setCurrentPhase\(fresh \? 'ready' : 'acquiring'\);/);
 assert.doesNotMatch(abort,/setFixIssue\('missing'\)/);
});

test('countdown refresh retries without overlapping requests and retires late callbacks',()=>{
 const start=source.indexOf('  // While stationary iOS');
 const end=source.indexOf('  const beginRun =',start);
 assert.ok(start>=0&&end>start);
 const effect=new Function('useEffect','phase','countdownAt','navigator','gpsLifetime','phaseRef','countdownAtRef','document','onGps','window','captureDenial',source.slice(start,end));
 let cleanup,tick;
 const requests=[],fixes=[];
 const phaseRef={current:'countdown'},countdownAtRef={current:123};
 effect(fn=>{cleanup=fn();},'countdown',123,{geolocation:{getCurrentPosition:(ok,err)=>requests.push({ok,err})}},
  {current:{capture:()=>()=>true}},phaseRef,countdownAtRef,{visibilityState:'visible'},fix=>fixes.push(fix),
  {setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{}},()=>()=>{});
 assert.equal(requests.length,1);
 tick();assert.equal(requests.length,1);
 requests[0].err();tick();assert.equal(requests.length,2);
 requests[1].ok('fresh');assert.deepEqual(fixes,['fresh']);
 tick();assert.equal(requests.length,3);
 phaseRef.current='running';requests[2].ok('late');tick();
 assert.deepEqual(fixes,['fresh']);assert.equal(requests.length,3);
 cleanup();phaseRef.current='countdown';tick();assert.equal(requests.length,3);
});

test('countdown abort rejects invalid clock before restoring a GPS anchor',async()=>{
 const {gpsFieldClockChanged}=await import('../src/lib/gpsField.ts');
 const a=source.indexOf('onAbort={async () => {',source.indexOf('<RaceCountdown'));
 const b=source.indexOf('}} />',a);
 const abort=source.slice(a,b);
 const begin=abort.indexOf('const atMs = Date.now()'),end=abort.indexOf('nativePreparation.current?.close()',begin);
 assert.ok(begin>=0&&end>begin&&end<abort.indexOf('const anchor = readyRef.current'));
 const guard=new Function('Date','performance','countdownClockRef','gpsFieldClockChanged','failGpsPreparation',abort.slice(begin,end)+'return true;');
 for(const drift of [-2000,-10,0,10,2000]){
  const errors=[];
  const clock={wall:100000,mono:1000};
  const wall=105000+drift,mono=6000;
  const ok=guard({now:()=>wall},{now:()=>mono},{current:clock},gpsFieldClockChanged,m=>errors.push(m));
  const invalid=gpsFieldClockChanged(clock.wall,clock.mono,wall,mono);
  assert.equal(ok,invalid?undefined:true);
  assert.equal(errors.length,Number(invalid));
 }
 const errors=[];
 assert.equal(guard({now:()=>105000},{now:()=>6000},{current:null},gpsFieldClockChanged,m=>errors.push(m)),undefined);
 assert.equal(errors.length,1);
});

test('denials follow the live Solo/Ghost attempt across readiness, GO and UI deadlines only',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const position=readFileSync(new URL('../src/street/position.ts',import.meta.url),'utf8');
 const block=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)));
 const abort=block('onAbort={async () => {','}} />').slice('onAbort={'.length)+'}';
 const hooks=stripTypeScriptTypes(
  block('const captureDenial =','const expireReadyFix =')+
  block('const requestGpsRefresh =','const beginCountdown =')+
  block('// While stationary iOS','const beginRun ='))+
  'return {requestGpsRefresh,abort:'+abort+'};';
 const gps=createMeasurementLifetime(),phaseRef={current:'acquiring'},readGeneration={current:0};
 const errors=[],requests=[],countdownAtRef={current:123};
 const navigator={geolocation:{getCurrentPosition:(ok,fail)=>requests.push(fail)}};
 const readPosition=new Function('navigator','withRequestDeadline',stripTypeScriptTypes(
  position.slice(position.indexOf('function readPosition')))+';return readPosition;')(navigator,withRequestDeadline);
 const mount=phase=>{
  phaseRef.current=phase;
  let cleanup;
  const args={phase,phaseRef,navigator,readPosition,readGeneration,gpsLifetime:{current:gps},watchRevision:1,
   onGps:assert.fail,onGpsError:err=>errors.push([phaseRef.current,err.code]),manualGpsRequestRef:{current:null},
   window:{setInterval(){},clearInterval(){}},document:{visibilityState:'visible'},setNotice(){},
   useCallback:fn=>fn,useEffect:fn=>{cleanup=fn()??cleanup;},countdownAtRef,countdownAt:123,
   countdownClockRef:{current:{}},gpsFieldClockChanged:()=>false,nativePreparation:{},setCountdownAt(){},
   readyRef:{current:{}},isFreshStartFix:()=>true,setNow(){},setCurrentPhase:p=>{phaseRef.current=p;},street:true,mode:'solo'};
  return {...new Function(...Object.keys(args),hooks)(...Object.values(args)),cleanup};
 };
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 gps.open();
 const auto=mount('acquiring');
 auto.requestGpsRefresh();
 assert.equal(requests.length,2);
 auto.cleanup();
 phaseRef.current='ready';
 requests[0]({code:1});
 await flush();
 assert.deepEqual(errors,[['ready',1]]);
 const countdown=mount('countdown');
 t.mock.timers.tick(8501);
 await flush();
 requests[1]({code:1}); // Manual dialog outlived the UI timeout.
 requests[2]({code:3});
 assert.deepEqual(errors,[['ready',1],['countdown',1]]);
 countdown.cleanup();
 const aborted=mount('countdown');
 await aborted.abort();
 aborted.cleanup();
 countdownAtRef.current=123;
 const retry=mount('countdown');
 requests[3]({code:1}); // Same watch and deadline, earlier attempt.
 assert.equal(errors.length,2);
 requests[4]({code:1});
 assert.deepEqual(errors.slice(2),[['countdown',1]]);
 retry.cleanup();
 mount('countdown').cleanup();
 phaseRef.current='running';
 requests[5]({code:1});
 assert.deepEqual(errors.slice(3),[['running',1]]);
 mount('acquiring').cleanup();
 t.mock.timers.tick(7501);
 await flush();
 gps.close();gps.open();
 requests[6]({code:1});
 await flush();
 assert.equal(errors.length,4);
});
