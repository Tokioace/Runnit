import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProbeReport,createNativeProbe,nativeReferenceDifference,nativeStepDifference} from '../src/lib/nativeSensorProbe.ts';
const id='00000000-0000-4000-8000-000000000001';
const report={runId:id,status:'running',elapsedMs:1000,gpsFixes:1,rejectedFixes:0,accuracyM:3,motionSamples:50,motionGaps:0,motionAvailable:true};
test('only bounded aggregate diagnostics cross JS bridge',()=>{
 assert.deepEqual(parseProbeReport({...report,latitude:42,motionRaw:[1]}),report);
 for(const invalid of [{...report,elapsedMs:31000},{...report,accuracyM:NaN},{...report,gpsFixes:1.2},{...report,motionGaps:51},{...report,status:'verified'}])assert.equal(parseProbeReport(invalid),null);
 assert.equal(parseProbeReport(report,'other'),null);
});
test('permission status is distinct from actual capture',async()=>{
 for(const status of ['permission-requested','permission-denied']){
  const api=createNativeProbe({nativePromise:async()=>({status})});assert.equal(await api.start(),status);
 }
});
test('probe commands scoped to native run ID and reject cross-run data',async()=>{
 const calls=[];
 const api=createNativeProbe({nativePromise:async(plugin,method,options)=>{
  assert.equal(plugin,'RunnitSensorProbe');calls.push([method,options]);
  return method==='stopProbe'?{...report,status:'stopped'}:report;
 }});
 assert.deepEqual(await api.start(),report);
 assert.deepEqual(await api.read(id),report);
 assert.equal((await api.stop(id)).status,'stopped');
 await assert.rejects(api.read('bad'));
 assert.deepEqual(calls,[['startProbe',{}],['readProbe',{runId:id}],['stopProbe',{runId:id}]]);
});
test('native hard stop, foreground lifecycle and no upload in diagnostic',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const swift=read('native/ios-preview/RunnitSensorProbe.swift');
 assert.match(swift,/willResignActiveNotification/);
 assert.match(swift,/timeInterval: 30/);
 assert.match(swift,/allowsBackgroundLocationUpdates = false/);
 assert.match(swift,/stopUpdatingLocation/);
 assert.match(swift,/stopDeviceMotionUpdates/);
 // Allow only explicit local validation and tangent-plane projection; never bridge raw coordinates.
 assert.match(swift,/CLLocationCoordinate2DIsValid\(fix\.coordinate\)/);
 assert.doesNotMatch(swift.replaceAll('CLLocationCoordinate2DIsValid(fix.coordinate)', 'localValidityCheck')
  .replace('RunnitLocalPlane(latitude: fix.coordinate.latitude, longitude: fix.coordinate.longitude)', 'localPlane')
  .replace('plane.project(latitude: fix.coordinate.latitude, longitude: fix.coordinate.longitude)', 'localProjection'),/\.coordinate|URLSession|UserDefaults/);
 const payload=swift.slice(swift.indexOf('private func report()'),swift.indexOf('private func finish('));
 assert.doesNotMatch(payload,/coordinate|latitude|longitude|fusion\.timeline|fusionPlane/);
 assert.match(payload,/result\["experimentalFusion"\] = fusionSummary\(fusion, failed: false\)/);
 const summary=swift.slice(swift.indexOf('private func fusionSummary('),swift.indexOf('private func retainFusionFailure('));
 assert.doesNotMatch(summary,/coordinate|latitude|longitude|fusionPlane|\.position\b|\.velocity\b/);
 assert.match(summary,/\["accepted": fusion.accepted, "failed": unusable\]/);
 assert.deepEqual([...summary.matchAll(/summary\["([^"]+)"\]/g)].map(m=>m[1]).sort(),['crossingQuality','crossingSeconds','crossingUncertaintySeconds','distanceM','gpsAgeSeconds','positionUncertaintyM','speedMps','stateOffsetMs','velocityUncertaintyMps']);
 assert.deepEqual(parseProbeReport({...report,experimentalFusion:{accepted:1,failed:false,latitude:42}}),report);
 assert.match(swift,/latestFixTimestamp\.map\(\{ fix.timestamp > \$0 \}\) \?\? true/);
 assert.match(swift,/latestGoodFix = fix.horizontalAccuracy <= 15 && CLLocationCoordinate2DIsValid\(fix.coordinate\) \? fix : nil/);
 assert.match(swift,/desiredAccuracy = kCLLocationAccuracyBestForNavigation/);
 assert.match(swift,/pausesLocationUpdatesAutomatically = false/);
 assert.doesNotMatch(read('src/screens/NativeSensorScreen.tsx'),/supabase|localStorage|fetch\(/);
 assert.match(read('src/App.tsx'),/isNativeAuthRuntime\(\) && <Route path="\/native-sensors"/);
});

test('sprint bridge accepts only consistent experimental finish aggregates',()=>{
 const sprint={targetM:50,distanceM:53,accepted:12,rejected:2,invalid:false,finishMs:7000};
 const completed={...report,status:'completed',elapsedMs:9000,sprint};
 assert.deepEqual(parseProbeReport({...completed,sprint:{...sprint,anchor:[1,2]}}),completed);
 for(const bad of [{...sprint,targetM:10},{...sprint,finishMs:10000},{...sprint,invalid:true},{...sprint,accepted:1},{...sprint,distanceM:49}])assert.equal(parseProbeReport({...completed,sprint:bad}),null);
 assert.equal(parseProbeReport({...completed,status:'running'}),null);
});
test('reference comparison validates decimal input and never invents a finish',()=>{
 assert.ok(Math.abs(nativeReferenceDifference(7250,'7,00')-.25)<.00001);
 for(const value of ['', '0','abc','31','1e1'])assert.equal(nativeReferenceDifference(7000,value),null);
 assert.equal(nativeReferenceDifference(null,'7'),null);
});
test('arm command is explicit and scoped to supported distance and run',async()=>{
 const api=createNativeProbe({nativePromise:async(plugin,method,options)=>{
  assert.equal(method,'armSprint');assert.deepEqual(options,{runId:id,targetM:'50'});return {...report,sprint:{targetM:50,distanceM:0,accepted:0,rejected:0,invalid:false,finishMs:null}};
 }});
 await api.arm(id,50);await assert.rejects(api.arm(id,10));await assert.rejects(api.arm('bad',50));
});

test('motion summary validates cadence, window and coverage, discards raw data',()=>{
 const motionAnalysis={candidates:20,samples:50,gaps:0,coverage:.9,cadenceSpm:200,state:'sprint-like',window:'probe'};
 assert.deepEqual(parseProbeReport({...report,motionAnalysis:{...motionAnalysis,raw:[1]}}),{...report,motionAnalysis});
 for(const bad of [{...motionAnalysis,samples:51},{...motionAnalysis,candidates:51},{...motionAnalysis,gaps:1},{...motionAnalysis,coverage:.2},{...motionAnalysis,cadenceSpm:100},{...motionAnalysis,window:'sprint'},{...motionAnalysis,state:'verified'}])assert.equal(parseProbeReport({...report,motionAnalysis:bad}),null);
});
test('manual step count is a separate diagnostic comparison',()=>{
 assert.equal(nativeStepDifference(26,'25'),1);
 assert.equal(nativeStepDifference(0,'0'),0);
 for(const value of ['', '-1','25.2','1e2','301'])assert.equal(nativeStepDifference(25,value),null);
});

test('arm rejects missing, wrong-distance, invalid or terminal sprint acknowledgement',async()=>{
 const sprint={targetM:50,distanceM:0,accepted:0,rejected:0,invalid:false,finishMs:null};
 const retired={...report,sprint:{...sprint,targetM:75}};
 assert.equal(parseProbeReport(retired),null);
 await assert.rejects(createNativeProbe({nativePromise:async()=>retired}).arm(id,50),/Invalid sensor response/);
 for(const raw of [report,{...report,sprint:{...sprint,targetM:60}},
  {...report,sprint:{...sprint,invalid:true}},{...report,status:'stopped',sprint}]){
  const api=createNativeProbe({nativePromise:async()=>raw});
  await assert.rejects(api.arm(id,50),/Invalid sprint start confirmation/);
 }
});
test('start requires a fresh running probe without an armed sprint',async()=>{
 const sprint={targetM:50,distanceM:0,accepted:0,rejected:0,invalid:false,finishMs:null};
 for(const raw of [{...report,status:'completed'},{...report,sprint}]){
  const api=createNativeProbe({nativePromise:async()=>raw});
  await assert.rejects(api.start(),/Invalid sensor start confirmation/);
 }
});
test('stop cannot acknowledge an ongoing probe and accepts an already completed probe',async()=>{
 const running=createNativeProbe({nativePromise:async()=>report});
 await assert.rejects(running.stop(id),/Invalid sensor stop confirmation/);
 const completed=createNativeProbe({nativePromise:async()=>({...report,status:'completed'})});
 assert.equal((await completed.stop(id)).status,'completed');
});


test('native diagnostic releases the pending start lock independently of visibility and generation',()=>{
 const screen=readFileSync(new URL('../src/screens/NativeSensorScreen.tsx',import.meta.url),'utf8');
 const start=screen.slice(screen.indexOf('const start=async'),screen.indexOf('const arm=async'));
 assert.match(start,/finally\s*\{\s*starting\.current=false;[\s\S]*?if\(mounted\.current\)setBusy\(false\);/);
 assert.doesNotMatch(start,/else if\(!document\.hidden\)setBusy/);
 const retired=start.slice(start.indexOf('if(ticket!==generation.current||document.hidden)'),start.indexOf("if(typeof result==='string'){"));
 assert.match(retired,/if\(!mounted\.current\)\{\s*void bridge\.stop\(result\.runId\)/);
 assert.match(retired,/starting\.current=false;\s*run\.current=result\.runId;\s*await stop\(\);/);
 assert.match(screen,/mounted\.current=true;/);
 assert.match(screen,/return \(\)=>\{\s*mounted\.current=false;\s*\+\+generation\.current;/);
});

test('failed native stop does not leave a stale running report visible',()=>{
 const screen=readFileSync(new URL('../src/screens/NativeSensorScreen.tsx',import.meta.url),'utf8');
 const stop=screen.slice(screen.indexOf('const stop=async'),screen.indexOf('useEffect(()=>'));
 assert.match(stop,/catch\{if\(ticket===generation\.current&&mounted\.current\)\{setReport\(null\);setNotice\('Stopp nicht bestätigt/);
});


test('arming retires earlier polling responses and errors without cancelling the new sprint',()=>{
 const screen=readFileSync(new URL('../src/screens/NativeSensorScreen.tsx',import.meta.url),'utf8');
 const arm=screen.slice(screen.indexOf('const arm=async'),screen.indexOf('const sprint=report'));
 assert.match(arm,/const ticket=\+\+generation\.current;\s*arming\.current=true;/);
 assert.match(screen,/if\(ticket!==generation\.current\|\|id!==run\.current\|\|arming\.current\)return;/);
 assert.match(screen,/if\(ticket===generation\.current&&id===run\.current\)\{setNotice\('Sensorverbindung unterbrochen\.'/);
});
test('repeated background or stop events do not discard a pending stop confirmation',()=>{
 const screen=readFileSync(new URL('../src/screens/NativeSensorScreen.tsx',import.meta.url),'utf8');
 const stop=screen.slice(screen.indexOf('const stop=async'),screen.indexOf('useEffect(()=>'));
 assert.match(stop,/if\(!run\.current&&!starting\.current\)return;\s*const ticket=\+\+generation\.current;/);
});

 test('precise location loss disables fusion for the remainder of the native probe',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/private func disableFusionForPermissionLoss\(\) \{\s*fairPlayGPSPrevious = nil; fairPlayDisplacementContradictionTime = nil\s*fusionPermissionLost = true\s*stationaryEvidence = RunnitStationaryEvidence\(\)\s*retainFusionFailure\(\)\s*fusion = nil; fusionPlane = nil/);
 assert.match(swift,/if age <= 1, stationaryAtGO, self.trueNorthFrame, !self.fusionPermissionLost, self.gps.accuracyAuthorization == .fullAccuracy/);
 assert.match(swift,/if self.gps.accuracyAuthorization != .fullAccuracy \{ self.disableFusionForPermissionLoss\(\) \}/);
 assert.match(swift,/else if status == "running", manager.accuracyAuthorization != .fullAccuracy/);
 const start = swift.slice(swift.indexOf('@objc public func startProbe'), swift.indexOf('@objc public func armSprint'));
 assert.match(start,/self\.fusionPermissionLost = false\s*self\.magneticQualityReady = false\s*self\.trueNorthFrame/);
});

test('native fusion requires calibrated magnetic field quality',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/self\.magneticQualityReady = false/);
 assert.match(swift,/let magneticReady = data\.magneticField\.accuracy == \.high \|\| data\.magneticField\.accuracy == \.medium/);
 assert.match(swift,/if !magneticReady \|\| contradictsRest \{\s*self\.retainFusionFailure\(\); self\.fusion = nil; self\.fusionPlane = nil\s*\}/);
 assert.match(swift,/self\.motionAvailable, self\.magneticQualityReady,/);
});

test('native bias is learned only before sprint and frozen at arm',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/if self\.sprint == nil \{[\s\S]*?if self\.trueNorthFrame, self\.magneticQualityReady, !self\.fusionPermissionLost/);
 assert.match(swift,/self\.sprintBias = stationaryAtGO \? self\.stationaryBias\.estimate\(at: uptime\) : nil\s*self\.stationaryBias = RunnitStationaryBias\(\)\s*self\.sprint = estimator/);
 assert.match(swift,/east: p\.east - \(self\.sprintBias\?\.east \?\? 0\), north: p\.north - \(self\.sprintBias\?\.north \?\? 0\)/);
 assert.match(swift,/stationaryBias = RunnitStationaryBias\(\); sprintBias = nil/);
});

test('stationary velocity update is one-shot at arm with independent live evidence',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/if self\.sprint == nil \{\s*let rate = data\.rotationRate\s*self\.stationaryEvidence\.motion/);
 assert.match(swift,/stationaryEvidence\.gps\(time: started \+ fix\.timestamp\.timeIntervalSince\(startedWall\),\s*speed: fix\.speed, accuracy: fix\.speedAccuracy\)/);
 assert.match(swift,/let stationaryAtGO = self\.stationaryEvidence\.confirmed\(at: uptime\)/);
 assert.equal((swift.match(/filter\.observeStationary\(/g)||[]).length,1);
 assert.match(swift,/fusionPermissionLost = true\s*stationaryEvidence = RunnitStationaryEvidence\(\)/);
});

test('native GPS velocity uses same fix timestamp and rejects invalid metadata',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const estimator=readFileSync(new URL('../native/ios-preview/RunnitSprintEstimator.swift',import.meta.url),'utf8');
 assert.match(swift,/guard RunnitGPSVelocity\.isValid\(speed: fix\.speed, speedAccuracy: fix\.speedAccuracy, course: fix\.course, courseAccuracy: fix\.courseAccuracy\) else \{ return nil \}/);
 assert.match(estimator,/RunnitGPSVelocity\.isValid\(speed: speed, speedAccuracy: speedAccuracy, course: course, courseAccuracy: courseAccuracy\) else \{ return false \}/);
 assert.match(estimator,/speedAccuracy\.isFinite && speedAccuracy >= 0 && speedAccuracy <= 2/);
 assert.match(estimator,/courseAccuracy\.isFinite && courseAccuracy >= 0 && courseAccuracy <= 30/);
 assert.match(swift,/return RunnitGPSVelocity\(speed: fix\.speed, speedAccuracy: fix\.speedAccuracy,\s*course: fix\.course, courseAccuracy: fix\.courseAccuracy\)/);
 assert.match(swift,/fusion\?\.observe\(time: uptime \+ seconds,\s*east: p\.east, north: p\.north, accuracy: fix\.horizontalAccuracy, velocity: velocity\)/);
});

test('fusion watchdog checks freshness without sensor callbacks and stops on finish',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/Timer\(timeInterval: 0\.1, repeats: true\) \{ \[weak self\] _ in\s*guard let self = self, self.status == "running", self.runID == currentID else \{ return \}\s*self\.checkFusionWatchdog\(\)/);
 assert.match(swift,/gpsAge <= 3, fusion.isMotionFresh\(at: now\)/);
 assert.match(swift,/fusionWatchdog\?\.invalidate\(\); fusionWatchdog = nil/);
 assert.match(swift,/private func report\(\) -> \[String: Any\] \{\s*checkFusionWatchdog\(\)/);
});

test('native fusion retains aggregate diagnostics and clears them on next probe',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/self\.finalFusion = nil/);
 assert.match(swift,/if fusion == nil, let finalFusion = finalFusion \{ result\["experimentalFusion"\] = finalFusion \}/);
 assert.match(swift,/if let fusion = fusion \{\s*let finishTime = sprintUptime\.flatMap \{ go in sprint\?\.finishSeconds\.map \{ go \+ \$0 \} \}\s*let incomplete = finishTime\.map \{ !fusion\.hasCoverage\(through: \$0\) \} \?\? false\s*finalFusion = fusionSummary\(fusion, failed: reason != "completed" \|\| incomplete, finishTime: finishTime\)/);
 assert.match(swift,/filter\?\.positionUncertaintyM/);
 assert.match(swift,/filter\?\.velocityUncertaintyMps/);
});

test('fusion bridge retains only bounded sprint aggregates and ignores malformed diagnostics',()=>{
 const base={...report,sprint:{targetM:50,distanceM:0,accepted:0,rejected:0,invalid:false,finishMs:null}};
 const experimentalFusion={accepted:1,failed:false,positionUncertaintyM:3,velocityUncertaintyMps:0.5,gpsAgeSeconds:0.2};
 assert.deepEqual(parseProbeReport({...base,experimentalFusion:{...experimentalFusion,latitude:42,raw:[1]}}),{...base,experimentalFusion});
 for(const bad of [{...experimentalFusion,accepted:2},{...experimentalFusion,positionUncertaintyM:NaN},{...experimentalFusion,velocityUncertaintyMps:-1},{...experimentalFusion,gpsAgeSeconds:31},{...experimentalFusion,failed:'false'}]){
  assert.deepEqual(parseProbeReport({...base,experimentalFusion:bad}),base);
 }
 assert.deepEqual(parseProbeReport({...report,experimentalFusion}),report);
});

test('diagnostic fusion starts only with fresh anchor and confirmed rest',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/if age <= 1, stationaryAtGO,[\s\S]*?let goAccuracy = RunnitKalmanPlane\.goAnchorAccuracy\(accuracyM: fix\.horizontalAccuracy, age: age\),\s*var filter = RunnitKalmanPlane\(time: uptime, accuracyM: goAccuracy\) \{\s*_ = filter.observeStationary\(at: uptime\)/);
 assert.match(swift,/guard age >= 0, age <= 3, uptime - self.started <= 15/);
});

test('predicted fusion metrics require a healthy accepted fix and complete pair',()=>{
 const base={...report,sprint:{targetM:50,distanceM:0,accepted:0,rejected:0,invalid:false,finishMs:null}};
 const experimentalFusion={accepted:1,failed:false,distanceM:2,speedMps:3};
 assert.deepEqual(parseProbeReport({...base,experimentalFusion}),{...base,experimentalFusion});
 for(const bad of [{...experimentalFusion,failed:true},{...experimentalFusion,accepted:0},{...experimentalFusion,speedMps:undefined},{...experimentalFusion,distanceM:-1}]){
  assert.deepEqual(parseProbeReport({...base,experimentalFusion:bad}),base);
 }
});

test('crossing diagnostics retain only consistent healthy pairs',()=>{
 const base={...report,elapsedMs:6000,sprint:{targetM:50,distanceM:0,accepted:0,rejected:0,invalid:false,finishMs:null}};
 const fusion={accepted:1,failed:false};
 const crossing={crossingQuality:'lowUncertainty',crossingSeconds:6,crossingUncertaintySeconds:0.1};
 assert.deepEqual(parseProbeReport({...base,experimentalFusion:{...fusion,...crossing}}),{...base,experimentalFusion:{...fusion,...crossing}});
 for(const bad of [{...crossing,crossingUncertaintySeconds:0.2},{...crossing,crossingSeconds:0},{...crossing,crossingSeconds:31},{...crossing,crossingUncertaintySeconds:undefined}]){
  assert.deepEqual(parseProbeReport({...base,experimentalFusion:{...fusion,...bad}}),{...base,experimentalFusion:fusion});
 }
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/RunnitNativeFusion\(filter: filter, targetM: target\)/);
});

test('native ballistic capture uses gravity-inclusive force only after GO',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/if let go = self.sprintUptime, data.timestamp > go \{\s*let g = data.gravity/);
 assert.match(swift,/hypot\(hypot\(a.x \+ g.x, a.y \+ g.y\), a.z \+ g.z\) \* 9.80665/);
 assert.match(swift,/self.ballistic.push\(time: data.timestamp, specificForce: force,\s*rotationRate: hypot\(hypot\(rate.x, rate.y\), rate.z\)\)/);
 assert.match(swift,/self.sprintStart = now; self.sprintUptime = uptime\s*self.ballistic = RunnitBallisticCapture\(\)/);
 assert.match(swift,/finalBallistic = ballistic.summarize\(from: go, through: go \+ crossing\)/);
 assert.doesNotMatch(swift,/result\["(?:ballistic|finalBallistic)"\]/);
});

test('native FairPlay GPS displacement uses precise in-window segments',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/if !fusionPermissionLost, manager.accuracyAuthorization == .fullAccuracy, seconds > 0,\s*seconds <= \(measurement.finishSeconds \?\? .infinity\)/);
 assert.match(swift,/distance: fix.distance\(from: prior\), startAccuracy: prior.horizontalAccuracy,\s*endAccuracy: fix.horizontalAccuracy, interval: fix.timestamp.timeIntervalSince\(prior.timestamp\)/);
 assert.match(swift,/if evidence == \.inconsistent \{[\s\S]*?let time = uptime \+ seconds\s*fairPlayDisplacementContradictionTime = min\(fairPlayDisplacementContradictionTime \?\? time, time\)/);
 assert.match(swift,/private func disableFusionForPermissionLoss\(\) \{\s*fairPlayGPSPrevious = nil; fairPlayDisplacementContradictionTime = nil/);
 assert.doesNotMatch(swift,/result\["fairPlayDisplacement(?:ContradictionTime)?"\]/);
});

test('FairPlay bridge accepts only final bounded diagnostic states',()=>{
 const base={...report,status:'completed',elapsedMs:8000,gpsFixes:8,sprint:{targetM:50,distanceM:50,accepted:7,rejected:0,invalid:false,finishMs:6000}};
 for(const state of ['review','insufficient']){
  assert.deepEqual(parseProbeReport({...base,experimentalFairPlay:state}),{...base,experimentalFairPlay:state});
 }
 for(const state of ['noContradiction','verified',true,null,{state:'review',latitude:42}]){
  assert.deepEqual(parseProbeReport({...base,experimentalFairPlay:state}),base);
 }
 assert.deepEqual(parseProbeReport({...report,experimentalFairPlay:'review'}),report);
 const timeout={...base,sprint:{...base.sprint,finishMs:null}};
 assert.deepEqual(parseProbeReport({...timeout,experimentalFairPlay:'review'}),timeout);
 assert.equal(parseProbeReport({...base,experimentalFairPlay:'review'},'other'),null);
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/if status == "completed", let sprint = sprint, !sprint.invalid, sprint.finishSeconds != nil,\s*let assessment = finalFairPlay \{\s*result\["experimentalFairPlay"\] = assessment.rawValue/);
});

test('native watchdog invalidates armed sprint on clock discontinuity even without GPS or fusion',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const watchdog=swift.slice(swift.indexOf('private func checkFusionWatchdog()'),swift.indexOf('private func report()'));
 assert.match(watchdog,/guard status == "running" else \{ return \}/);
 assert.match(watchdog,/abs\(Date\(\)\.timeIntervalSince\(start\) - \(now - go\)\) > 1 \{\s*sprint\?\.invalidate\(\)\s*accuracy = nil\s*finish\("sensor-error"\)\s*return/);
 assert.ok(watchdog.indexOf('finish("sensor-error")') < watchdog.indexOf('guard let fusion = fusion'));
});

test('out-of-order GPS fixes cannot mutate newer native preparation or active evidence',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const gps=swift.slice(swift.indexOf('public func locationManager(_ manager: CLLocationManager, didUpdateLocations'));
 const order=gps.indexOf('if let latest = latestFixTimestamp, fix.timestamp <= latest');
 assert.ok(order>=0 && order<gps.indexOf('if sprint == nil {',order) && order<gps.indexOf('stationaryEvidence.gps(') && order<gps.indexOf('stationaryEvidence = RunnitStationaryEvidence()') && order<gps.indexOf('fixes += 1') && order<gps.indexOf('guard CLLocationCoordinate2DIsValid(fix.coordinate) else') && order<gps.indexOf('fusion?.observe(') && order<gps.indexOf('measurement.accept('));
 assert.ok(gps.indexOf('age >= 0, age <= 3')<order);
 assert.ok(order<gps.indexOf('latestGoodFix = fix.horizontalAccuracy'));
 assert.doesNotMatch(gps,/if sprint != nil, let latest = latestFixTimestamp/);
 assert.match(gps,/if let latest = latestFixTimestamp, fix.timestamp <= latest \{\s*rejected \+= 1; continue\s*\}/);
});

test('invalid active GPS coordinates cannot reach native sprint distance calculations',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const active=swift.slice(swift.indexOf('if var measurement = sprint, let anchor'),swift.indexOf('if accepted { sprintPrevious = fix }'));
 const guard=active.indexOf('guard CLLocationCoordinate2DIsValid(fix.coordinate) else');
 assert.ok(guard>=0 && guard<active.indexOf('fix.distance(from: anchor)') && guard<active.indexOf('fix.distance(from: previous)'));
 assert.match(active,/guard CLLocationCoordinate2DIsValid\(fix\.coordinate\) else \{\s*rejected \+= 1\s*fairPlayGPSPrevious = nil\s*retainFusionFailure\(\); fusion = nil; fusionPlane = nil\s*continue\s*\}/);
});

test('native pre-start stationary evidence requires valid GPS coordinates',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const gps=swift.slice(swift.indexOf('public func locationManager(_ manager: CLLocationManager, didUpdateLocations'),swift.indexOf('public func locationManager(_ manager: CLLocationManager, didFailWithError'));
 assert.match(gps,/if sprint == nil \{\s*if manager.accuracyAuthorization == .fullAccuracy, fix.horizontalAccuracy <= 15,\s*CLLocationCoordinate2DIsValid\(fix.coordinate\) \{\s*stationaryEvidence\.gps\([\s\S]*?\} else \{ stationaryEvidence = RunnitStationaryEvidence\(\) \}/);
});

test('native bridge strips future fusion crossings without losing the GPS report',()=>{
 for(const targetM of [50,60,100]){
  const base={...report,elapsedMs:8000,sprint:{targetM,distanceM:0,accepted:0,rejected:0,invalid:false,finishMs:null}};
  const fusion={accepted:1,failed:false};
  for(const crossingSeconds of [8,8.1]){
   const crossing={crossingSeconds,crossingUncertaintySeconds:0.1,crossingQuality:'lowUncertainty'};
   assert.deepEqual(parseProbeReport({...base,experimentalFusion:{...fusion,...crossing}}),{...base,experimentalFusion:{...fusion,...crossing}});
  }
  assert.deepEqual(parseProbeReport({...base,experimentalFusion:{...fusion,crossingSeconds:8.101,crossingUncertaintySeconds:0.1,crossingQuality:'lowUncertainty'}}),{...base,experimentalFusion:fusion});
 }
});

test('native terminal fusion summary suppresses stale GPS estimates even between watchdog ticks',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const summary=swift.slice(swift.indexOf('private func fusionSummary'),swift.indexOf('private func retainFusionFailure'));
 assert.match(summary,/let stale = fusion.accepted > 0 && !fusion.isGPSFresh\(at: now\)/);
 assert.match(summary,/let unusable = failed \|\| fusion.failed \|\| predicted == nil \|\| stale \|\| !fusion.isMotionFresh\(at: now\)/);
 assert.match(summary,/"failed": unusable/);
 assert.match(summary,/if !unusable, let state = snapshot, fusion.accepted > 0, let go = sprintUptime/);
 assert.match(summary,/unusable \? \.invalid : fusion.crossingQuality\(at: now\)/);
 assert.match(summary,/fusion.gpsAge\(at: now\)/);
});

test('native FairPlay uses the same frozen fusion validity as terminal diagnostics',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const finish=swift.slice(swift.indexOf('private func finish('),swift.indexOf('// User-initiated'));
 assert.equal((finish.match(/finalFusion = fusionSummary\(/g)||[]).length,1);
 assert.match(finish,/let usableFusion = finalFusion\?\["failed"\] as\? Bool == false \? fusion : nil/);
 assert.ok(finish.indexOf('finalFusion = fusionSummary(')<finish.indexOf('let usableFusion'));
 assert.match(finish,/let fusion = usableFusion \{\s*let end = go \+ crossing/);
 assert.match(finish,/let samples = usableFusion\?\.timeline\.fairPlaySamples \?\? \[\]/);
 assert.match(finish,/finalBallistic = ballistic\.summarize\(from: go, through: go \+ crossing\)/);
 assert.match(finish,/samples: samples, displacementContradictionTime: fairPlayDisplacementContradictionTime,/);
});

test('native finish snapshot has an explicit relative time and never invalidates independent crossing evidence',()=>{
 const base={...report,status:'completed',elapsedMs:8000,sprint:{targetM:50,distanceM:51,accepted:2,rejected:0,invalid:false,finishMs:6000}};
 const fusion={accepted:1,failed:false,crossingQuality:'lowUncertainty',crossingSeconds:5.9,crossingUncertaintySeconds:0.1};
 assert.deepEqual(parseProbeReport({...base,experimentalFusion:fusion}),{...base,experimentalFusion:fusion});
 const snapshot={...fusion,distanceM:49,speedMps:7,stateOffsetMs:6000};
 assert.deepEqual(parseProbeReport({...base,experimentalFusion:snapshot}),{...base,experimentalFusion:snapshot});
 for(const offset of [-1,NaN,Infinity,8101]){
  const {stateOffsetMs,...withoutOffset}=snapshot;
  assert.deepEqual(parseProbeReport({...base,experimentalFusion:{...snapshot,stateOffsetMs:offset}}),{...base,experimentalFusion:withoutOffset});
 }
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/let snapshot = finishTime == nil \? predicted : fusion.finishState\(at: finishTime!\)/);
 assert.match(swift,/summary\["stateOffsetMs"\] = \(state.time - go\) \* 1000/);
});

test('native GPS candidate is supplied before the same fix advances fusion',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const gps=swift.slice(swift.indexOf('public func locationManager(_ manager: CLLocationManager, didUpdateLocations'));
 const accepted=gps.indexOf('measurement.accept(');
 const candidate=gps.indexOf('fusion?.setFinishCandidate(measurement.crossing.map { uptime + $0 })');
 const correction=gps.indexOf('fusion?.observe(');
 assert.ok(accepted>=0 && candidate>accepted && correction>candidate);
});

test('native sprint time bounds exclude probe preparation for every distance',()=>{
 for(const targetM of [50,60,100]){
  const sprint={targetM,distanceM:targetM,accepted:2,rejected:0,invalid:false,finishMs:6000,startOffsetMs:3000};
  const base={...report,status:'completed',elapsedMs:9000,sprint};
  assert.deepEqual(parseProbeReport(base),base);
  assert.ok(parseProbeReport({...base,sprint:{...sprint,finishMs:6100}}));
  assert.equal(parseProbeReport({...base,sprint:{...sprint,finishMs:6101}}),null);
  for(const startOffsetMs of [-1,NaN,Infinity,9001,null]){
   assert.equal(parseProbeReport({...base,sprint:{...sprint,startOffsetMs}}),null);
  }
  const fusion={accepted:1,failed:false,crossingQuality:'lowUncertainty',crossingSeconds:6,crossingUncertaintySeconds:0.1,distanceM:targetM,speedMps:7,stateOffsetMs:6000};
  assert.deepEqual(parseProbeReport({...base,experimentalFusion:fusion}),{...base,experimentalFusion:fusion});
  const bad={...fusion,crossingSeconds:6.101,stateOffsetMs:6101};
  const {crossingQuality,crossingSeconds,crossingUncertaintySeconds,stateOffsetMs,...remaining}=bad;
  assert.deepEqual(parseProbeReport({...base,experimentalFusion:bad}),{...base,experimentalFusion:remaining});
 }
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 assert.match(swift,/self.elapsed = uptime - self.started\s*self.sprintStartOffsetMs = self.elapsed \* 1000/);
 assert.match(swift,/metrics\["startOffsetMs"\] = offset/);
 assert.match(swift,/self.sprintStartOffsetMs = nil/);
 const finish=swift.slice(swift.indexOf('private func finish('),swift.indexOf('// User-initiated'));
 assert.doesNotMatch(finish,/sprintStartOffsetMs = nil/);
});

test('invalid native start acknowledgement retires only the returned running probe',async()=>{
 const badStarts=[
  {...report,elapsedMs:31000},
  {...report,motionGaps:51},
  {...report,sprint:{targetM:50,distanceM:0,accepted:0,rejected:0,invalid:false,finishMs:null}},
  {...report,status:'unknown'},
  Object.fromEntries(Object.entries(report).filter(([key])=>key!=='status')),
 ];
 for(const raw of badStarts){
  const calls=[];let running=false;
  const api=createNativeProbe({nativePromise:async(plugin,method,options)=>{
   assert.equal(plugin,'RunnitSensorProbe');calls.push([method,options]);
   if(method==='stopProbe'){assert.equal(options.runId,id);assert.equal(running,true);running=false;return {...report,status:'stopped'};}
   assert.equal(method,'startProbe');assert.equal(running,false);running=true;
   return calls.length===1?raw:report;
  }});
  await assert.rejects(api.start('passive'),/Invalid sensor (response|start confirmation)/);
  assert.deepEqual(calls,[['startProbe',{permissionMode:'passive'}],['stopProbe',{runId:id}]]);
  assert.equal(running,false);
  assert.deepEqual(await api.start('passive'),report);
 }
});
test('failed cleanup preserves original start error; no unknown ID is stopped',async()=>{
 const calls=[];
 const api=createNativeProbe({nativePromise:async(_plugin,method,options)=>{
  calls.push([method,options]);
  if(method==='stopProbe')throw Error('cleanup failed');
  return {...report,elapsedMs:31000};
 }});
 await assert.rejects(api.start(),/Invalid sensor response/);
 assert.deepEqual(calls,[['startProbe',{}],['stopProbe',{runId:id}]]);
 for(const raw of [null,{...report,runId:'bad'},{...report,runId:undefined},{...report,status:'completed'},{status:'permission-denied',runId:id}]){
  const calls=[];
  const api=createNativeProbe({nativePromise:async(_plugin,method)=>{calls.push(method);return raw;}});
  if(raw?.status==='permission-denied')assert.equal(await api.start(), 'permission-denied');
  else await assert.rejects(api.start());
  assert.deepEqual(calls,['startProbe']);
 }
 const rejected=[];
 const failure=createNativeProbe({nativePromise:async(_plugin,method)=>{rejected.push(method);throw Error('Probe already running');}});
 await assert.rejects(failure.start(),/Probe already running/);
 assert.deepEqual(rejected,['startProbe']);
});

test('native pre-GO location outage retires readiness and requires acquisition after the error',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const start=swift.indexOf('public func locationManager(_ manager: CLLocationManager, didFailWithError');
 const end=swift.indexOf('private func disableFusionForPermissionLoss',start);
 assert.ok(start>=0&&end>start);
 const handler=swift.slice(start,end);
 assert.match(handler,/guard status == "running" else \{ return \}/);
 assert.match(handler,/if \(error as\? CLError\)\?\.code == \.locationUnknown \{\s*if sprint == nil \{/);
 assert.match(handler,/let errorAt = Date\(\)\s*let uptime = ProcessInfo\.processInfo\.systemUptime/);
 assert.match(handler,/guard abs\(errorAt\.timeIntervalSince\(startedWall\) - \(uptime - started\)\) <= 1 else \{\s*finish\("sensor-error"\); return\s*\}/);
 const boundary=handler.indexOf('latestFixTimestamp = max(latestFixTimestamp ?? errorAt, errorAt)');
 assert.ok(boundary>handler.indexOf('guard abs('));
 assert.match(handler,/latestFixTimestamp = max\(latestFixTimestamp \?\? errorAt, errorAt\)\s*latestGoodFix = nil\s*accuracy = nil\s*stationaryEvidence = RunnitStationaryEvidence\(\)\s*\} else \{[\s\S]*?sprint\?\.invalidate\(\)\s*accuracy = nil\s*finish\("sensor-error"\)\s*\}\s*return\s*\}\s*finish\("sensor-error"\)/);
 const gps=swift.slice(swift.indexOf('public func locationManager(_ manager: CLLocationManager, didUpdateLocations'),start);
 assert.match(gps,/if let latest = latestFixTimestamp, fix.timestamp <= latest \{\s*rejected \+= 1; continue\s*\}/);
 assert.ok(gps.indexOf('fix.timestamp <= latest')<gps.indexOf('latestGoodFix = fix.horizontalAccuracy'));
 const arm=swift.slice(swift.indexOf('public func armSprint('),swift.indexOf('public func locationManager(_ manager: CLLocationManager, didUpdateLocations'));
 assert.match(arm,/let fix = self.latestGoodFix else \{ call.reject\("Sprint not ready"\); return \}/);
});

test('native active location outage retires only the diagnostic and cannot publish a crossing or FairPlay',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const start=swift.indexOf('public func locationManager(_ manager: CLLocationManager, didFailWithError');
 const handler=swift.slice(start,swift.indexOf('private func disableFusionForPermissionLoss',start));
 const active=handler.slice(handler.indexOf('stationaryEvidence = RunnitStationaryEvidence()'));
 assert.match(active,/sprint\?\.invalidate\(\)\s*accuracy = nil\s*finish\("sensor-error"\)/);
 const finish=swift.slice(swift.indexOf('private func finish(_ reason:'),swift.indexOf('// User-initiated local file sharing'));
 assert.match(finish,/guard status == "running" else \{ return \}/);
 assert.match(finish,/finalFusion = fusionSummary\(fusion, failed: reason != "completed" \|\| incomplete/);
 assert.match(finish,/else \{ finalFairPlay = nil \}/);
 assert.match(finish,/gps.stopUpdatingLocation\(\)\s*motion.stopDeviceMotionUpdates\(\)/);
 const gps=swift.slice(swift.indexOf('public func locationManager(_ manager: CLLocationManager, didUpdateLocations'),start);
 assert.match(gps,/guard status == "running" else \{ return \}/);
 const interrupted={...report,status:'sensor-error',accuracyM:null,
   sprint:{targetM:50,distanceM:51,accepted:4,rejected:0,invalid:true,finishMs:null},
   experimentalFairPlay:'review'};
 const parsed=parseProbeReport(interrupted);
 assert.equal(parsed.sprint.invalid,true);
 assert.equal(parsed.sprint.finishMs,null);
 assert.equal(parsed.experimentalFairPlay,undefined);
 assert.equal(parseProbeReport({...interrupted,sprint:{...interrupted.sprint,finishMs:500}}),null);
});

test('native preparation clock violations retire readiness before GPS or watchdog reports',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const watchdog=swift.slice(swift.indexOf('private func checkFusionWatchdog()'),swift.indexOf('private func report()'));
 assert.match(watchdog,/let start = sprintStart \?\? startedWall\s*let go = sprintUptime \?\? started\s*if abs\(Date\(\)\.timeIntervalSince\(start\) - \(now - go\)\) > 1/);
 assert.ok(watchdog.indexOf('finish("sensor-error")')<watchdog.indexOf('guard let fusion = fusion'));
 const gps=swift.slice(swift.indexOf('public func locationManager(_ manager: CLLocationManager, didUpdateLocations'),swift.indexOf('public func locationManager(_ manager: CLLocationManager, didFailWithError'));
 assert.match(gps,/if sprint == nil \{ checkFusionWatchdog\(\) \}\s*guard status == "running" else \{ return \}\s*for fix in locations/);
 assert.ok(gps.indexOf('checkFusionWatchdog()')<gps.indexOf('latestGoodFix = fix.horizontalAccuracy'));
 const finish=swift.slice(swift.indexOf('private func finish(_ reason:'),swift.indexOf('// User-initiated local file sharing'));
 assert.match(finish,/latestGoodFix = nil; latestFixTimestamp = nil; sprintAnchor = nil; sprintPrevious = nil/);
 assert.match(swift,/private func report\(\) -> \[String: Any\] \{\s*checkFusionWatchdog\(\)/);
 assert.match(swift,/let watchdog = Timer\(timeInterval: 0.1, repeats: true\)/);
});

test('native truncation evidence crosses the bridge without mislabeling probe callback gaps',()=>{
 const motionAnalysis={candidates:20,samples:3000,gaps:1,coverage:.99,cadenceSpm:null,state:'incomplete',window:'probe'};
 const packet={...report,elapsedMs:24000,motionSamples:3002,motionGaps:0,motionAnalysis};
 assert.deepEqual(parseProbeReport(packet),packet);
 // Aggregate callback gaps and retained-window gaps are distinct quantities.
 const empty={...motionAnalysis,candidates:0,samples:0,gaps:0,coverage:0};
 assert.deepEqual(parseProbeReport({...packet,motionAnalysis:empty}).motionAnalysis,empty);
 assert.equal(parseProbeReport({...packet,motionAnalysis:{...empty,gaps:1}}),null);
 assert.equal(parseProbeReport({...packet,motionAnalysis:{...motionAnalysis,state:'sprint-like',cadenceSpm:200}}),null);
});

test('delayed pre-GO motion may disprove rest but never updates active fusion quality or prediction',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const a=swift.indexOf('self.motion.startDeviceMotionUpdates('), b=swift.indexOf('@objc public func armSprint',a);
 const motion=swift.slice(a,b);
 const capture=motion.indexOf('self.motionCapture.push('),permission=motion.indexOf('self.disableFusionForPermissionLoss()');
 const late=motion.indexOf('let latePreparation ='),fail=motion.indexOf('if !magneticReady || contradictsRest'),retire=motion.indexOf('if latePreparation { return }');
 const quality=motion.indexOf('self.magneticQualityReady = magneticReady'),prediction=motion.indexOf('self.fusion?.push(');
 assert.ok(a>=0&&b>a&&capture>=0&&capture<permission&&permission<late&&late<fail&&fail<retire&&retire<quality&&quality<prediction);
 assert.match(motion,/let latePreparation = self\.sprintUptime\.map \{ data\.timestamp <= \$0 \} \?\? false/);
 assert.match(motion,/let contradictsRest = latePreparation && !RunnitStationaryEvidence\.supportsRest\(/);
 assert.match(motion,/if !magneticReady \|\| contradictsRest \{\s*self\.retainFusionFailure\(\); self\.fusion = nil; self\.fusionPlane = nil\s*\}\s*if latePreparation \{ return \}/);
 assert.match(motion,/self\.trueNorthFrame, self\.fusion != nil, data\.timestamp > \(self\.sprintUptime \?\? \.infinity\)/);
});

test('native late GPS preparation fixes use the existing rest gate without entering active fusion',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const gps=swift.slice(swift.indexOf('public func locationManager(_ manager: CLLocationManager, didUpdateLocations'),swift.indexOf('public func locationManager(_ manager: CLLocationManager, didFailWithError'));
 const order=gps.indexOf('if let latest = latestFixTimestamp, fix.timestamp <= latest');
 const clock=gps.indexOf('if abs(Date().timeIntervalSince(start)');
 const valid=gps.indexOf('guard CLLocationCoordinate2DIsValid(fix.coordinate) else');
 const late=gps.indexOf('if seconds <= 0, fusion != nil,');
 const accept=gps.indexOf('measurement.accept(seconds: seconds,');
 const correction=gps.indexOf('if seconds > 0, let plane = fusionPlane');
 assert.ok(order>=0&&order<clock&&clock<valid&&valid<late&&late<accept&&accept<correction);
 assert.match(gps,/if seconds <= 0, fusion != nil,\s*\(fix.horizontalAccuracy > 15 \|\| !RunnitStationaryEvidence\.supportsGPSRest\(speed: fix.speed, accuracy: fix.speedAccuracy\)\) \{\s*retainFusionFailure\(\); fusion = nil; fusionPlane = nil\s*\}/);
 assert.match(gps,/fusion\?\.observe\(time: uptime \+ seconds,[\s\S]*?\} else if seconds > 0 \{ retainFusionFailure\(\); fusion = nil; fusionPlane = nil \}/);
 assert.match(gps,/if accepted \{ sprintPrevious = fix \}/);
 assert.match(gps,/if measurement.finishSeconds != nil \{ finish\("completed"\); return \}/);
});

test('native GPS velocity validates raw sensor quality before correlation noise weighting',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSprintEstimator.swift',import.meta.url),'utf8');
 const start=swift.indexOf('mutating func observeGPSVelocity('),end=swift.indexOf('mutating func observeStationary(',start);
 const method=swift.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.ok(method.indexOf('RunnitGPSVelocity.isValid(')<method.indexOf('let scale = correlatedWithPosition'));
 assert.match(method,/let scale = correlatedWithPosition \? 2\.0 : 1\.0/);
 assert.match(swift,/next\.observeGPSVelocity\(at: time, speed: v\.speed,\s*speedAccuracy: v\.speedAccuracy, course: v\.course,\s*courseAccuracy: v\.courseAccuracy, correlatedWithPosition: true\)/);
});

test('native deadline and watchdog retire with their original run ID',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const start=swift.slice(swift.indexOf('@objc public func startProbe'),swift.indexOf('@objc public func armSprint'));
 assert.match(start,/self.runID = UUID\(\).uuidString.lowercased\(\)\s*let currentID = self.runID/);
 for(const [name,action] of [['deadline','finish("completed")'],['watchdog','checkFusionWatchdog()']]){
  const block=start.slice(start.indexOf('let '+name+' = Timer('),start.indexOf('\n            }',start.indexOf('let '+name+' = Timer(')));
  const guard=block.match(/guard let self = self, self.status == "running", self.runID == currentID else \{ return \}/);
  assert.ok(guard,name+' missing owner guard');
  assert.ok(block.indexOf(guard[0])<block.indexOf('self.'+action));
  assert.equal((block.match(/self\.runID == currentID/g)||[]).length,1);
 }
 const finish=swift.slice(swift.indexOf('private func finish(_ reason:'),swift.indexOf('// User-initiated local file sharing'));
 assert.match(finish,/timer\?\.invalidate\(\); timer = nil\s*fusionWatchdog\?\.invalidate\(\); fusionWatchdog = nil/);
});

test('native stop can explicitly retire local orientation without changing legacy stop options',async()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const calls=[];
 const response={runId:id,status:'stopped',elapsedMs:100,gpsFixes:0,rejectedFixes:0,accuracyM:null,
  motionSamples:0,motionGaps:0,motionAvailable:false};
 const api=createNativeProbe({nativePromise:async(...args)=>{calls.push(args);return response;}});
 await api.stop(id);await api.stop(id,true);
 assert.deepEqual(calls,[['RunnitSensorProbe','stopProbe',{runId:id}],
  ['RunnitSensorProbe','stopProbe',{runId:id,orientationTrace:'discard'}]]);
});
