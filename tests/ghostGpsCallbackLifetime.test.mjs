import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');

test('callbacks from a cleared GPS session stay retired after a new session opens',()=>{
 const gps=createMeasurementLifetime();
 const positions=[],errors=[];
 gps.open();
 const old=gps.capture();
 const oldPosition=pos=>{if(old())positions.push(pos);};
 const oldError=err=>{if(old())errors.push(err);};
 oldPosition('first');
 gps.close();gps.open();
 const current=gps.capture();
 oldPosition('late fix');oldError('late error');
 if(current())positions.push('new fix');
 assert.deepEqual(positions,['first','new fix']);
 assert.deepEqual(errors,[]);
 gps.close();assert.equal(current(),false);
});
test('watch success and error callbacks belong to a GPS lifetime retired before clearWatch',()=>{
 assert.match(source,/const gpsLifetime = useRef\(createMeasurementLifetime\(\)\)/);
 const stop=source.slice(source.indexOf('const stopGps ='),source.indexOf('const refreshSaved ='));
 assert.match(stop,/gpsLifetime.current.close\(\);[\s\S]*clearWatch\(/);
 assert.match(source,/gpsLifetime.current.open\(\);\s*const isGpsLive = gpsLifetime.current.capture\(\);/);
 assert.match(source,/watchPosition\(\s*pos => \{ if \(isGpsLive\(\)\) onGps\(pos\); \},\s*err => \{ if \(isGpsLive\(\)\) onGpsError\(err\); \}/);
});
test('automatic, manual and countdown one-shot GPS callbacks cannot mutate subsequent phases',()=>{
 assert.match(source,/!cancelled && isGpsLive\(\) && phaseRef.current === 'acquiring'/);
 assert.match(source,/const stillPreparing = \(\) => isGpsLive\(\) &&\s*\(phaseRef.current === 'acquiring' \|\| phaseRef.current === 'ready'\)/);
 assert.match(source,/if \(stillPreparing\(\) && phaseRef.current === 'acquiring'\) \{\s*setNotice/);
 assert.match(source,/pos => \{\s*const current = stillPreparing\(\);\s*release\(\);\s*if \(current\) onGps\(pos\);/);
 assert.match(source,/const stillCounting = \(\) => !cancelled && isGpsLive\(\) && phaseRef.current === 'countdown'/);
 assert.match(source,/pos => \{ pending = false; if \(stillCounting\(\)\) onGps\(pos\); \}/);
});

test('hidden pre-GO GPS callbacks cannot update readiness or retire preparation before background cleanup',()=>{
 const successStart=source.indexOf('const onGps =');
 const errorStart=source.indexOf('const onGpsError =',successStart);
 const prepareStart=source.indexOf('const prepare =',errorStart);
 assert.ok(successStart>=0&&errorStart>successStart&&prepareStart>errorStart);
 const success=source.slice(successStart,errorStart);
 const error=source.slice(errorStart,prepareStart);
 const successEnd=success.indexOf('const observedNow = Date.now();');
 const errorEnd=error.indexOf('const text =');
 assert.ok(successEnd>=0&&errorEnd>=0);
 const checkFix=new Function('unmountedRef','phaseRef','document','pos',success.slice(success.indexOf('if (unmountedRef.current)'),successEnd).replace('const sample: GpsSample','const sample')+'return true;');
 const checkError=new Function('unmountedRef','phaseRef','document',error.slice(error.indexOf('if (unmountedRef.current)'),errorEnd)+'return true;');
 const pos={timestamp:1700000000000,coords:{latitude:48,longitude:9,accuracy:3}};
 for(const phase of ['acquiring','ready','countdown']){
  const state={current:phase};
  assert.equal(checkFix({current:false},state,{visibilityState:'hidden'},pos),undefined);
  assert.equal(checkError({current:false},state,{visibilityState:'hidden'}),undefined);
  assert.equal(checkFix({current:false},state,{visibilityState:'visible'},pos),true);
  assert.equal(checkError({current:false},state,{visibilityState:'visible'}),true);
 }
 // Existing running path must still finalize an interrupted partial report.
 assert.equal(checkFix({current:false},{current:'running'},{visibilityState:'hidden'},pos),true);
 assert.equal(checkError({current:false},{current:'running'},{visibilityState:'hidden'}),true);
 assert.equal(checkFix({current:true},{current:'ready'},{visibilityState:'visible'},pos),undefined);
 assert.equal(checkError({current:true},{current:'ready'},{visibilityState:'visible'}),undefined);
 assert.match(success,/if \(stopAtDurationLimit\(observedNow\)\) return;\s*const prior = activeRef.current;/);
 assert.match(error,/if \(phaseRef.current === 'running'\) \{\s*interruptedRef.current = true;\s*setInterrupted\(true\);\s*stopRun\('stopped',/);
 const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 const overlay=map.slice(map.indexOf('function RaceOverlay('),map.indexOf('// Haversine distance in meters'));
 assert.match(overlay,/if \(pageHiddenRef.current \|\| document.visibilityState !== 'visible'\) return;\s*const receivedAtMs = Date.now\(\);/);
 assert.match(overlay,/const handleError = \(error: GeolocationPositionError\) => \{\s*if \(!active \|\| !isLive\(\) \|\| \(finishedRef.current && !abortBusyRef.current\)\) return;[\s\S]*?if \(finishedRef.current \|\| clockInvalidRef.current\) return;\s*if \(pageHiddenRef.current \|\| document.visibilityState !== 'visible'\) return;/);
});
