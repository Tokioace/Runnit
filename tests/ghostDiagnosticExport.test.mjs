import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportGhostDiagnostic, exportRaceDiagnostic } from '../src/lib/ghostDiagnosticExport.ts';

test('native diagnostic export passes exact JSON and filename to share bridge', async () => {
  const calls = [];
  const win = { Capacitor: { isNativePlatform: () => true, nativePromise: async (...args) => calls.push(args) } };
  await exportGhostDiagnostic(win, '{"steps":60}', 50);
  assert.deepEqual(calls, [['RunnitSensorProbe', 'shareDiagnostic', { json: '{"steps":60}', filename: 'runnit-ghost-run-50m.json' }]]);
});

test('native failure never silently falls back to unsupported browser download', async () => {
  const win = { Capacitor: { isNativePlatform: () => true, nativePromise: async () => { throw new Error('unavailable'); } } };
  await assert.rejects(exportGhostDiagnostic(win, '{}', 75), /unavailable/);
  await assert.rejects(exportGhostDiagnostic({ Capacitor: { isNativePlatform: () => true } }, '{}', 100), /Native export unavailable/);
});

test('web retains file download and schedules URL cleanup', async () => {
  const anchor = { click() { this.clicked = true; } };
  let cleanup;
  const win = { document: { createElement: () => anchor }, setTimeout: fn => { cleanup = fn; } };
  await exportGhostDiagnostic(win, '{}', 100);
  assert.equal(anchor.clicked, true);
  assert.equal(anchor.download, 'runnit-ghost-run-100m.json');
  assert.match(anchor.href, /^blob:/);
  cleanup();
  await assert.rejects(exportGhostDiagnostic(win, '{}', 10), /Invalid diagnostic distance/);
});

test('native export recognizes the same bridge as native diagnostics when platform helper is absent', async () => {
  for (const platform of [{}, {getPlatform: () => 'ios'}, {isNativePlatform: () => true}]) {
    const calls = [];
    const win = { Capacitor: {...platform, nativePromise: async (...args) => calls.push(args)} };
    await exportGhostDiagnostic(win, '{"steps":20}', 75);
    assert.deepEqual(calls, [['RunnitSensorProbe','shareDiagnostic',{json:'{"steps":20}',filename:'runnit-ghost-run-75m.json'}]]);
  }
  await assert.rejects(exportGhostDiagnostic({Capacitor:{getPlatform:()=> 'ios'}},'{}',50),/Native export unavailable/);
});

test('explicit web platform never invokes the native bridge', async () => {
  for (const platform of [{isNativePlatform:()=>false},{getPlatform:()=> 'web'}]) {
    const anchor={click(){this.clicked=true;}};
    let cleanup;
    const win={Capacitor:{...platform,nativePromise:async()=>assert.fail('native invocation on web')},
      document:{createElement:()=>anchor},setTimeout:fn=>{cleanup=fn;}};
    await exportGhostDiagnostic(win,'{}',50);
    assert.equal(anchor.clicked,true);
    cleanup();
  }
});

test('terminal export ignores repeated taps and releases its lock after success or failure',()=>{
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const action=source.slice(source.indexOf('const exportJson ='),source.indexOf('const reset ='));
 assert.match(action,/if \(!summary \|\| exportPendingRef.current \|\| !lifetime.current.isActive\(\)\) return;/);
 assert.match(action,/exportPendingRef.current = true;\s*setExportPending\(true\);\s*try \{\s*await exportGhostDiagnostic/);
 assert.match(action,/catch \{\s*if \(isLive\(\) && terminalReportRef.current === terminal\)/);
 assert.match(action,/finally \{[\s\S]*?if \(isLive\(\) && terminalReportRef.current === terminal\) \{\s*exportPendingRef.current = false;\s*setExportPending\(false\);/);
 assert.match(source,/disabled=\{exportPending\} aria-busy=\{exportPending\} onClick=\{exportJson\}/);
});

test('native share rejects inactive or transitioning presentation before writing a file',()=>{
 const source=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const action=source.slice(source.indexOf('func shareDiagnostic'),source.indexOf('func previewPing'));
 const guard=action.slice(action.indexOf('DispatchQueue.main.async'),action.indexOf('let directory'));
 for(const condition of ['UIApplication.shared.applicationState == .active','window.windowScene?.activationState == .foregroundActive','!presenter.isBeingPresented','!presenter.isBeingDismissed','presenter.transitionCoordinator == nil','presenter.presentedViewController == nil'])
  assert.ok(guard.includes(condition),condition);
 assert.match(guard,/call.reject\("Share sheet unavailable"\)\s*return/);
 assert.match(action,/data.write\(to: file, options: \[.atomic, .completeFileProtection\]\)/);
 assert.match(action,/activity.completionWithItemsHandler = \{[\s\S]*?removeItem\(at: directory\)[\s\S]*?call.resolve\(\)/);
});

test('native diagnostic files are scoped to one process-cleaned export namespace',()=>{
 const source=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const root=source.slice(source.indexOf('private static let diagnosticExportRoot:'),source.indexOf('public override func load()'));
 assert.match(root,/private static let diagnosticExportRoot: URL\? = \{/);
 assert.match(root,/manager\.temporaryDirectory\.appendingPathComponent\("runnit-diagnostic-exports-v1", isDirectory: true\)/);
 assert.match(root,/if manager\.fileExists\(atPath: root\.path\) \{\s*try manager\.removeItem\(at: root\)\s*\}\s*return root/);
 assert.match(root,/catch \{[\s\S]*?return nil/);
 assert.match(source,/public override func load\(\) \{[\s\S]*?_ = Self\.diagnosticExportRoot\s*observer =/);
 const share=source.slice(source.indexOf('func shareDiagnostic'),source.indexOf('func previewPing'));
 assert.match(share,/guard let root = Self\.diagnosticExportRoot else \{\s*call\.reject\("Could not prepare diagnostic file"\)\s*return\s*\}\s*let directory = root\.appendingPathComponent\(UUID\(\)\.uuidString, isDirectory: true\)/);
 assert.doesNotMatch(share,/temporaryDirectory/);
 assert.equal((share.match(/removeItem\(at: directory\)/g)||[]).length,2);
 assert.match(share,/data\.write\(to: file, options: \[.atomic, .completeFileProtection\]\)/);
});
test('shared diagnostic exporter preserves Ghost alias and uses allowlisted duel filenames on web and native', async () => {
 assert.equal(exportGhostDiagnostic,exportRaceDiagnostic);
 const nativeSource=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const share=nativeSource.slice(nativeSource.indexOf('func shareDiagnostic'),nativeSource.indexOf('func previewPing'));
 const allowed=[...share.matchAll(/"runnit-(?:ghost|duel)-run-(?:50|75|100)m\.json"/g)].map(m=>m[0].slice(1,-1));
 assert.equal(allowed.length,6);
 for(const target of [50,75,100]){
  const json=JSON.stringify({schema:'runnit-duel-diagnostic-v1',targetMeters:target});
  const filename='runnit-duel-run-'+target+'m.json';
  assert.ok(allowed.includes(filename));
  assert.ok(allowed.includes('runnit-ghost-run-'+target+'m.json'));
  const calls=[];
  await exportRaceDiagnostic({Capacitor:{nativePromise:async(...args)=>calls.push(args)}},json,target,'duel');
  assert.deepEqual(calls,[['RunnitSensorProbe','shareDiagnostic',{json,filename}]]);
  const anchor={click(){this.clicked=true;}};
  let cleanup;
  await exportRaceDiagnostic({document:{createElement:()=>anchor},setTimeout:fn=>{cleanup=fn;}},json,target,'duel');
  assert.equal(anchor.download,filename);
  assert.equal(anchor.clicked,true);
  cleanup();
 }
 await assert.rejects(exportRaceDiagnostic({},'{}',50,'other'),/Invalid diagnostic mode/);
 await assert.rejects(exportRaceDiagnostic({},'{}',25,'duel'),/Invalid diagnostic distance/);
});
test('duel export is confined to the live local report and has its own lifecycle and tap guard',()=>{
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const map=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
 assert.match(map,/referenceReport=\{race.referenceReport\}/);
 assert.match(source,/const canExportDiagnostic = !isDemo && status !== 'unavailable' && referenceReport\?\.targetMeters === targetDistanceM;/);
 assert.match(source,/return \(\) => lifetime.close\(\);\s*\}, \[duelId, userId, referenceReport\]\);/);
 const action=source.slice(source.indexOf('const exportJson ='),source.indexOf('const retrySubmission ='));
 assert.match(action,/if \(!canExportDiagnostic \|\| !referenceReport \|\| exportPendingRef.current \|\| !exportLifetime.current.isActive\(\)\) return;/);
 assert.match(action,/exportPendingRef.current = true;\s*setExportPending\(true\);\s*try \{\s*await exportRaceDiagnostic\(window, JSON.stringify\(referenceReport\), targetDistanceM, 'duel'\);/);
 assert.match(action,/catch \{\s*if \(isLive\(\)\) window.alert/);
 assert.match(action,/finally \{\s*if \(isLive\(\)\) \{\s*exportPendingRef.current = false;\s*setExportPending\(false\);/);
 assert.match(source,/\{canExportDiagnostic && \(\s*<button[^>]+disabled=\{exportPending\} aria-busy=\{exportPending\} onClick=\{exportJson\}/);
 assert.doesNotMatch(action,/supabase|localStorage|onRetrySubmit|onAbort/);
});
test('duel export action locks synchronously and ignores late completion after owner retirement',async()=>{
 const {createMeasurementLifetime}=await import('../src/lib/measurementLifetime.ts');
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const action=source.slice(source.indexOf('const exportJson ='),source.indexOf('const retrySubmission ='));
 const factory=new Function('canExportDiagnostic','referenceReport','exportPendingRef','exportLifetime','setExportPending','exportRaceDiagnostic','window','targetDistanceM',action+'return exportJson;');
 for(const retire of [false,true]){
  const lifetime=createMeasurementLifetime();lifetime.open();
  const lock={current:false},states=[],calls=[],alerts=[];
  let rejectExport;
  const report={targetMeters:50,schema:'runnit-duel-diagnostic-v1'};
  const win={alert:m=>alerts.push(m)};
  const run=factory(true,report,lock,{current:lifetime},v=>states.push(v),(...args)=>{calls.push(args);return new Promise((_,reject)=>{rejectExport=reject;});},win,50);
  const pending=run();
  await run();
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],[win,JSON.stringify(report),50,'duel']);
  if(retire){lifetime.close();lifetime.open();}
  rejectExport(Error('share'));await pending;
  assert.deepEqual(states,retire?[true]:[true,false]);
  assert.equal(alerts.length,retire?0:1);
  assert.equal(lock.current,retire);
 }
});

test('Ghost export lock belongs to the terminal run, not a delayed share from a discarded result', async () => {
 const {createMeasurementLifetime}=await import('../src/lib/measurementLifetime.ts');
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const action=source.slice(source.indexOf('const exportJson ='),source.indexOf('const reset ='));
 const reset=source.slice(source.indexOf('const reset ='),source.indexOf('const guardFinishExit ='));
 const layout=source.slice(source.indexOf('useLayoutEffect(() => {\n    lifetime.current.open();'),source.indexOf('}, [stopGps]);'));
 assert.match(reset,/terminalReportRef.current = null;/);
 assert.match(reset,/exportPendingRef.current = false;\s*setExportPending\(false\);/);
 assert.match(layout,/lifetime.current.open\(\);[\s\S]*?exportPendingRef.current = false;\s*setExportPending\(false\);/);
 const factory=new Function('summary','exportPendingRef','lifetime','terminalReportRef','activeRef','phaseRef','ghostTraceDiagnostics','gpsTraceOmittedRef','firstMotionOmittedMsRef','motionTraceRef','nativeTerminal','ghostNativeDiagnostic','gpsTraceRef','setExportPending','exportGhostDiagnostic','window',action+'return exportJson;');
 for(const target of [50,75,100]) for(const reopen of [false,true]) for(const fail of [false,true]){
  const life=createMeasurementLifetime(); life.open();
  const lock={current:false}, terminal={current:null}, states=[], alerts=[], pending=[];
  const setBusy=v=>states.push(v);
  const win={alert:m=>alerts.push(m)};
  const share=(...args)=>new Promise((resolve,reject)=>pending.push({args,resolve,reject}));
  const makeRun=()=>{
   const summary={target_distance_m:target,elapsed_ms:10000};
   terminal.current={summary,recordedAt:'2026-12-08T20:00:00Z'};
   return factory(summary,lock,{current:life},terminal,{current:{}},{current:'finished'},()=>({}),{current:0},{current:null},{current:[]},{current:null},()=>null,{current:[]},setBusy,share,win);
  };
  const old=makeRun(), oldPromise=old();
  await old();
  assert.equal(pending.length,1);
  // Execute the actual reset/setup lock statements; the terminal snapshot is retired.
  terminal.current=null;
  if(reopen){life.close();life.open();}
  const ownerReset=(reopen?layout:reset).match(/exportPendingRef.current = false;\s*setExportPending\(false\);/)[0];
  new Function('exportPendingRef','setExportPending',ownerReset)(lock,setBusy);
  const next=makeRun(), nextPromise=next();
  assert.equal(pending.length,2);
  if(fail) pending[0].reject(Error('old share')); else pending[0].resolve();
  await oldPromise;
  assert.equal(lock.current,true);
  assert.deepEqual(states,[true,false,true]);
  assert.equal(alerts.length,0);
  await next();
  assert.equal(pending.length,2);
  pending[1].resolve(); await nextPromise;
  assert.equal(lock.current,false);
  assert.deepEqual(states,[true,false,true,false]);
 }
});


test('only explicit Ghost native export passes the valid terminal run identity out of band', async () => {
 const id='00000000-0000-4000-8000-000000000001';
 const calls=[];
 const win={Capacitor:{nativePromise:async(...args)=>calls.push(args)}};
 const json=JSON.stringify({schema:'runnit-ghost-diagnostic-v1',target_distance_m:50});
 await exportGhostDiagnostic(win,json,50,'ghost',id);
 await exportGhostDiagnostic(win,json,50,'ghost','invalid-id');
 await exportRaceDiagnostic(win,json,50,'duel',id);
 assert.deepEqual(calls,[
   ['RunnitSensorProbe','shareDiagnostic',{json,filename:'runnit-ghost-run-50m.json',nativeRunId:id}],
   ['RunnitSensorProbe','shareDiagnostic',{json,filename:'runnit-ghost-run-50m.json'}],
   ['RunnitSensorProbe','shareDiagnostic',{json,filename:'runnit-duel-run-50m.json'}]
 ]);
 assert.ok(!json.includes(id));
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const action=source.slice(source.indexOf('const exportJson ='),source.indexOf('const reset ='));
 assert.match(action,/nativeTerminal\.current\?\.pending === false \? nativeTerminal\.current\.report : null/);
 assert.match(action,/nativeReport\?\.status === 'completed' \|\| nativeReport\?\.status === 'stopped' \? nativeReport\.runId : undefined/);
 assert.match(action,/exportGhostDiagnostic\(window, JSON\.stringify\(report\), summary\.target_distance_m, 'ghost', nativeRunId\)/);
 const report=action.slice(action.indexOf('const report = {'),action.indexOf('const isLive ='));
 assert.doesNotMatch(report,/nativeRunId|native_motion_trace/);
});

test('native raw orientation remains outside aggregate bridge and capture is reset for replacement runs', () => {
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const report=swift.slice(swift.indexOf('private func report()'),swift.indexOf('private func finish('));
 assert.doesNotMatch(report,/finalOrientationTrace|native_motion_trace|attitude_matrix/);
 const finish=swift.slice(swift.indexOf('private func finish('),swift.indexOf('func shareDiagnostic'));
 assert.match(finish,/finalOrientationTrace = nil/);
 assert.match(finish,/reason == "completed" \|\| reason == "stopped"/);
 assert.match(finish,/sprint\?\.finishSeconds\.map \{ go \+ \$0 \}/);
 assert.match(finish,/orientationTrace\(from: go, through: end, trueNorth: trueNorthFrame\)/);
 assert.ok(finish.indexOf('orientationTrace(from: go')<finish.indexOf('motionCapture = RunnitMotionCapture()'));
 assert.match(swift,/self\.motionCapture = RunnitMotionCapture\(\); self\.finalMotion = nil\s*self\.finalOrientationTrace = nil/);
 const share=swift.slice(swift.indexOf('func shareDiagnostic'),swift.indexOf('func previewPing'));
 assert.match(share,/RunnitMotionCapture\.localDiagnosticData\(data, filename: filename,/);
 assert.match(share,/requestedRunID: requestedRunID, runID: self\.runID, status: self\.status/);
 assert.match(share,/trace: self\.finalOrientationTrace/);
 assert.equal((swift.match(/startDeviceMotionUpdates\(/g)||[]).length,1);
});
