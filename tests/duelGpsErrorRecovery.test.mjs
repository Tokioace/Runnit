import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDuelGpsMeasurement,advanceDuelGpsMeasurement,resumeDuelGpsMeasurement} from '../src/lib/duelGpsMeasurement.ts';
import {syntheticPoint} from '../src/lib/sprintGps.ts';
const start=1700000000000;
const fix=(m,t,a=3)=>syntheticPoint(m,start+t,a);
const apply=(s,m,t,received=t,a=3)=>advanceDuelGpsMeasurement(s,fix(m,t,a),start+received);
function approaching(){
 let s=createDuelGpsMeasurement(50,start,fix(0,0));
 for(let i=1;i<=4;i++)s=apply(s,i*10,i*1000);
 return apply(s,49,5000);
}
test('reported GPS outage discards an unconfirmed crossing, not existing distance or peaks',()=>{
 let s=apply(approaching(),51,6000);
 assert.equal(s.sprint.beyondTargetCount,1);
 const before=s;
 s=resumeDuelGpsMeasurement(s,start+6200);
 assert.equal(s.sprint.crossingTimestampMs,null);
 assert.equal(s.sprint.beyondTargetCount,0);
 assert.equal(s.sprint.distanceM,before.sprint.distanceM);
 assert.equal(s.sprint.maxSpeedMps,before.sprint.maxSpeedMps);
 assert.equal(s.sprint.maxAccelMps2,before.sprint.maxAccelMps2);
 assert.equal(s.sprint.startedAtMs,start);
 s=apply(s,52,6100,6500);
 assert.equal(s.sprint.lastDecision,'invalid-sample');
 s=apply(s,54,6700);
 assert.equal(s.sprint.finishTimestampMs,null);
 assert.equal(s.sprint.crossingTimestampMs,start+6700);
 assert.equal(s.sprint.crossingIntervalMs,null);
 s=apply(s,60,7700);
 assert.equal(s.sprint.finishTimestampMs,start+6700);
});
test('repeated GPS errors advance the recovery boundary and require fresh evidence',()=>{
 let s=resumeDuelGpsMeasurement(approaching(),start+5200);
 s=resumeDuelGpsMeasurement(s,start+6000);
 s=resumeDuelGpsMeasurement(s,start+5700);
 assert.equal(s.resumeAfterMs,start+6000);
 s=apply(s,52,6000,6200);
 assert.equal(s.sprint.lastDecision,'invalid-sample');
 s=apply(s,53,6400,6400,30);
 assert.equal(s.sprint.lastDecision,'poor-accuracy');
 assert.equal(s.resumeAfterMs,start+6000);
 s=apply(s,54,6600);
 assert.equal(s.resumeAfterMs,undefined);
 assert.equal(s.sprint.beyondTargetCount,1);
 assert.equal(s.sprint.finishTimestampMs,null);
});
test('live error callback installs a GPS boundary but does not abort or discard motion',()=>{
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const a=source.indexOf('const handleError = (error: GeolocationPositionError)',source.indexOf('function RaceOverlay('));
 const b=source.indexOf('    try {',a);
 assert.ok(a>=0&&b>a);
 const error=source.slice(a,b);
 assert.match(error,/if \(!active \|\| !isLive\(\) \|\| finishedRef.current \|\| clockInvalidRef.current\) return;/);
 assert.match(error,/const errorAtMs = Date\.now\(\);\s*if \(measurementClockInvalid\(errorAtMs, performance\.now\(\)\)\) return;/);
 assert.match(error,/measurementRef.current = resumeDuelGpsMeasurement\(measurementRef.current, errorAtMs\);/);
 assert.ok(error.indexOf('measurementClockInvalid(errorAtMs') < error.indexOf('setGpsErrorNotice('));
 assert.doesNotMatch(error,/onAbort\(|finishCallbackRef.current\(|motionCapture.current.resumeAfter|liveStepCounter.current.resumeAfter/);
});

test('GPS error callback validates the exact recovery timestamp and latches transient clock changes', async()=>{
 const {duelClockDiscontinuous}=await import('../src/lib/duelClock.ts');
 const {createDuelReplay}=await import('../src/lib/sprintGhost.ts');
 const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const overlay=source.slice(source.indexOf('function RaceOverlay('));
 const guardStart=overlay.indexOf('const measurementClockInvalid =');
 const guardEnd=overlay.indexOf('const [liveStepCount',guardStart);
 const errorStart=overlay.indexOf('const handleError = (error: GeolocationPositionError)');
 const errorEnd=overlay.indexOf('    try {',errorStart);
 assert.ok(guardStart>=0&&guardEnd>guardStart&&errorStart>=0&&errorEnd>errorStart);
 const guard=overlay.slice(guardStart,guardEnd).replace('(wallMs: number, monoMs: number): boolean','(wallMs, monoMs)');
 const error=overlay.slice(errorStart,errorEnd).replace('error: GeolocationPositionError','error');
 const setup=new Function('active','isLive','finishedRef','clockInvalidRef','motionEpoch','duelClockDiscontinuous',
  'clockInvalidNotice','setGpsErrorNotice','Date','performance','duelGpsErrorNotice','measurementRef','resumeDuelGpsMeasurement','pageHiddenRef','document','replay',
  guard+error+'return {handleError,measurementClockInvalid};');
 for(const drift of [-2000,-251,-250,0,250,251,2000]){
  const replay=createDuelReplay();
  const before=apply(approaching(),51,6000);
  const measurementRef={current:before},clockInvalidRef={current:false};
  const notices=[];let wall=start+6200+drift,mono=6200,reads=0,live=true;
  const handlers=setup(true,()=>live,{current:false},clockInvalidRef,start,duelClockDiscontinuous,
   'clock-invalid',n=>notices.push(n),{now:()=>{reads++;return wall;}},{now:()=>mono},
   code=>'GPS-'+code,measurementRef,resumeDuelGpsMeasurement,{current:false},{visibilityState:'visible'},replay);
  handlers.handleError({code:2});
  assert.equal(reads,1);
  const invalid=Math.abs(drift)>250;
  assert.equal(clockInvalidRef.current,invalid);
  assert.equal(replay.issue,invalid?null:'location');
  assert.deepEqual(notices,[invalid?'clock-invalid':'GPS-2']);
  if(invalid){
   assert.equal(measurementRef.current,before);
   wall=start+6300;mono=6300;
   assert.equal(handlers.measurementClockInvalid(wall,mono),true);
   handlers.handleError({code:3});
   assert.equal(reads,1);
   assert.deepEqual(notices,['clock-invalid']);
  }else{
   assert.equal(measurementRef.current.resumeAfterMs,start+6200+drift);
   assert.equal(measurementRef.current.sprint.crossingTimestampMs,null);
   assert.equal(measurementRef.current.sprint.maxSpeedMps,before.sprint.maxSpeedMps);
   live=false;
   handlers.handleError({code:3});
   assert.equal(reads,1);
  }
 }
 const ghost=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const ghostError=ghost.slice(ghost.indexOf('const onGpsError ='),ghost.indexOf('const onGpsError =')+2000);
 assert.match(ghostError,/if \(phaseRef.current === 'running'\) \{[\s\S]*?stopRun\('stopped'/);
});
