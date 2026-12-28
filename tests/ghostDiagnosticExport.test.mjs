import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportGhostDiagnostic, exportRaceDiagnostic, diagnosticExportMessage } from '../src/lib/ghostDiagnosticExport.ts';

test('native diagnostic export passes exact JSON and filename to share bridge', async () => {
  const calls = [];
  const win = { Capacitor: { isNativePlatform: () => true, nativePromise: async (...args) => calls.push(args) } };
  await exportGhostDiagnostic(win, '{"steps":60}', 50);
  assert.deepEqual(calls, [['RunnitSensorProbe', 'shareDiagnostic', { json: '{"steps":60}', filename: 'runnit-ghost-run-50m.json' }]]);
});

test('native failure never silently falls back to unsupported browser download', async () => {
  const win = { Capacitor: { isNativePlatform: () => true, nativePromise: async () => { throw new Error('unavailable'); } } };
  await assert.rejects(exportGhostDiagnostic(win, '{}', 60), /unavailable/);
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
    await exportGhostDiagnostic(win, '{"steps":20}', 60);
    assert.deepEqual(calls, [['RunnitSensorProbe','shareDiagnostic',{json:'{"steps":20}',filename:'runnit-ghost-run-60m.json'}]]);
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
 assert.match(action,/exportPendingRef.current = true;\s*setExportPending\(true\);\s*try \{[\s\S]*?const report = \{[\s\S]*?await exportGhostDiagnostic/);
 assert.match(action,/catch \(error\) \{\s*if \(isLive\(\) && terminalReportRef.current === terminal\)/);
 assert.match(action,/finally \{[\s\S]*?if \(isLive\(\) && terminalReportRef.current === terminal\) \{\s*exportPendingRef.current = false;\s*setExportPending\(false\);/);
 assert.match(source,/disabled=\{exportPending\} aria-busy=\{exportPending\} onClick=\{exportJson\}/);
});

test('native share rejects inactive or transitioning presentation before writing a file',()=>{
 const source=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const action=source.slice(source.indexOf('func shareDiagnostic'),source.indexOf('func previewPing'));
 const guard=source.slice(source.indexOf('private func diagnosticPresenter'),source.indexOf('private static weak var activeDiagnosticCall'));
 assert.match(action,/guard Self\.activeDiagnosticCall == nil,\s*let presenter = self\.diagnosticPresenter\(\)/);
 for(const condition of ['UIApplication.shared.applicationState == .active','window.isKeyWindow','window.windowScene?.activationState == .foregroundActive','!presenter.isBeingPresented','!presenter.isBeingDismissed','presenter.transitionCoordinator == nil','presenter.presentedViewController == nil'])
  assert.ok(guard.includes(condition),condition);
 assert.match(action,/call.reject\("Share sheet unavailable"\)\s*return/);
 assert.match(action,/output\.write\(to: file, options: \[.atomic, .completeFileProtection\]\)/);
});

test('native diagnostic share cleans up a refused presentation and ignores stale UIKit completions',()=>{
 const source=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const finish=source.slice(source.indexOf('private static func finishDiagnosticShare'),source.indexOf('func shareDiagnostic'));
 const share=source.slice(source.indexOf('func shareDiagnostic'),source.indexOf('func previewPing'));
 const ordered=(text,...steps)=>{
  let at=0;
  for(const step of steps){
   const next=text.indexOf(step,at);
   assert.ok(next>=0,step);
   at=next+step.length;
  }
 };
 assert.ok(source.includes('@MainActor private static weak var activeDiagnosticCall: CAPPluginCall?'));
 ordered(finish,'guard activeDiagnosticCall === call else { return }','clearDiagnosticDirectory(directory)',
  'activeDiagnosticCall = nil','guard removed else','RUNNIT_DIAGNOSTIC_CLEANUP','return','call.reject(failure)','else { call.resolve() }');
 ordered(share,'DispatchQueue.main.async','guard Self.activeDiagnosticCall == nil,',
  'call.reject("Share sheet unavailable")','return','!Self.clearDiagnosticDirectory(pending)',
  'RUNNIT_DIAGNOSTIC_CLEANUP','return','Self.activeDiagnosticCall = call',
  'DispatchQueue.global(qos: .userInitiated).async','try autoreleasepool','attachment?.addingOrientation(to: data)',
  'createDirectory(at: directory','try output.write','catch {','DispatchQueue.main.async',
  'Self.finishDiagnosticShare(call, directory: directory, failure: "Could not prepare diagnostic file")','return',
  'DispatchQueue.main.async','guard Self.activeDiagnosticCall === call','generation == self.diagnosticGeneration',
  'self.runID == runID','attachment == nil || self.finalOrientation != nil','self.bridge?.webView?.url == page',
  'self.diagnosticPresenter() === presenter','Self.finishDiagnosticShare','return','self.presentDiagnostic(',
  'UIActivityViewController','activity.completionWithItemsHandler = {','DispatchQueue.main.async',
  'Self.finishDiagnosticShare(call, directory: directory, failure: error == nil ? nil : "Diagnostic sharing failed")',
  'presenter.present(activity, animated: true)','if activity.presentingViewController == nil {',
  'activity.completionWithItemsHandler = nil',
  'Self.finishDiagnosticShare(call, directory: directory, failure: "Share sheet unavailable")');
 assert.equal((source.match(/self\?\.diagnosticGeneration = UUID\(\)/g)||[]).length,2);
 const worker=share.slice(share.indexOf('DispatchQueue.global'),share.indexOf('} catch {'));
 assert.doesNotMatch(worker,/self\.|call\.|presenter\.|UIActivity/);
 assert.doesNotMatch(share,/asyncAfter|scheduledTimer|call\.resolve\(|activeDiagnosticCall = nil/);
});

test('failed cleanup blocks another file and never reflects native paths to the runner',()=>{
 const source=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const cleanup=source.slice(source.indexOf('private static func clearDiagnosticDirectory'),source.indexOf('private static func finishDiagnosticShare'));
 assert.match(cleanup,/try FileManager.default.removeItem[\s\S]*?fileNoSuchFile[\s\S]*?pendingDiagnosticCleanup = directory\s*return false/);
 assert.match(cleanup,/pendingDiagnosticCleanup = nil\s*return true/);
 const message=diagnosticExportMessage({code:'RUNNIT_DIAGNOSTIC_CLEANUP',message:'private-path'});
 assert.match(message,/schon geteilt/);
 assert.doesNotMatch(message,/private-path|erneut versuchen/);
 assert.match(diagnosticExportMessage(null),/erneut versuchen/);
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
 assert.equal((source.match(/removeItem\(at: directory\)/g)||[]).length,1);
 assert.match(share,/output\.write\(to: file, options: \[.atomic, .completeFileProtection\]\)/);
});
test('shared diagnostic exporter preserves Ghost alias and uses allowlisted duel filenames on web and native', async () => {
 assert.equal(exportGhostDiagnostic,exportRaceDiagnostic);
 const nativeSource=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const share=nativeSource.slice(nativeSource.indexOf('func shareDiagnostic'),nativeSource.indexOf('func previewPing'));
 const allowed=[...share.matchAll(/"runnit-(?:ghost|duel)-run-(?:50|60|75|100)m\.json"/g)].map(m=>m[0].slice(1,-1));
 assert.equal(allowed.length,6);
 assert.doesNotMatch(share,/run-75m/);
 for(const target of [50,60,100]){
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
 assert.match(source,/const canExportDiagnostic = activeSprint && !isDemo && status !== 'unavailable' && referenceReport\?\.targetMeters === targetDistanceM;/);
 assert.match(source,/return \(\) => lifetime.close\(\);\s*\}, \[duelId, userId, referenceReport, rhythmDiagnosticReader\]\);/);
 const action=source.slice(source.indexOf('const exportJson ='),source.indexOf('const retrySubmission ='));
 assert.match(action,/if \(!canExportDiagnostic \|\| !referenceReport \|\| exportPendingRef.current \|\| !exportLifetime.current.isActive\(\)\) return;/);
 assert.match(action,/exportPendingRef.current = true;\s*setExportPending\(true\);\s*try \{\s*const report = rhythmDiagnosticReader \? \{ \.\.\.referenceReport, rhythm_diagnostic: rhythmDiagnosticReader\(\) \} : referenceReport;\s*await exportRaceDiagnostic\(window, JSON.stringify\(report\), targetDistanceM, 'duel'\);/);
 assert.match(action,/catch \(error\) \{\s*if \(isLive\(\)\) setExportError\(diagnosticExportMessage\(error\)\)/);
 assert.match(action,/finally \{\s*if \(isLive\(\)\) \{\s*exportPendingRef.current = false;\s*setExportPending\(false\);/);
 assert.match(source,/\{canExportDiagnostic && \(\s*<button[^>]+disabled=\{exportPending\} aria-busy=\{exportPending\} onClick=\{exportJson\}/);
 assert.doesNotMatch(action,/supabase|localStorage|onRetrySubmit|onAbort/);
});
test('duel export action locks synchronously and ignores late completion after owner retirement',async()=>{
 const {createMeasurementLifetime}=await import('../src/lib/measurementLifetime.ts');
 const source=readFileSync(new URL('../src/components/race/DuelFinishScreen.tsx',import.meta.url),'utf8');
 const action=source.slice(source.indexOf('const exportJson ='),source.indexOf('const retrySubmission ='));
 const factory=new Function('diagnosticExportMessage','canExportDiagnostic','referenceReport','exportPendingRef','exportLifetime','setExportPending','exportRaceDiagnostic','window','targetDistanceM','rhythmDiagnosticReader','setExportError',action+'return exportJson;').bind(null,diagnosticExportMessage);
 for(const retire of [false,true]){
  const lifetime=createMeasurementLifetime();lifetime.open();
  const lock={current:false},states=[],calls=[],messages=[];
  let rejectExport;
  const report={targetMeters:50,schema:'runnit-duel-diagnostic-v1'};
  const win={};
  let replays=0; const rhythm={diagnosticOnly:true,candidateCount:12};
  const run=factory(true,report,lock,{current:lifetime},v=>states.push(v),(...args)=>{calls.push(args);return new Promise((_,reject)=>{rejectExport=reject;});},win,50,()=>{replays++;return rhythm;},m=>messages.push(m));
  const pending=run();
  await run();
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],[win,JSON.stringify({...report,rhythm_diagnostic:rhythm}),50,'duel']);
  assert.equal(replays,1);
  assert.equal(Object.hasOwn(report,'rhythm_diagnostic'),false);
  if(retire){lifetime.close();lifetime.open();}
  rejectExport(Error('share'));await pending;
  assert.deepEqual(states,retire?[true]:[true,false]);
  assert.deepEqual(messages,retire?['']:['',diagnosticExportMessage(null)]);
  assert.equal(lock.current,retire);
 }
});

function ghostExportFactory(source){
 const action=source.slice(source.indexOf('const exportJson ='),source.indexOf('const reset ='));
 return new Function('diagnosticExportMessage','summary','exportPendingRef','lifetime','terminalReportRef','activeRef','phaseRef','ghostTraceDiagnostics','gpsTraceOmittedRef','firstMotionOmittedMsRef','motionTraceRef','nativeTerminal','ghostNativeDiagnostic','gpsTraceRef','setExportPending','exportGhostDiagnostic','window','ghostRhythmDiagnostic','setExportError','safeNumber',action+'return exportJson;').bind(null,diagnosticExportMessage);
}

test('a failed share stays inline on both results without presenting another native dialog',()=>{
 for(const path of ['screens/GhostRunScreen.tsx','components/race/DuelFinishScreen.tsx']){
  const source=readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
  const action=source.slice(source.indexOf('const exportJson =')).split('\n  };')[0];
  assert.doesNotMatch(action,/\balert\(/);
  assert.match(source,/role="alert">\{exportError\}<\/p>/);
  assert.match(action,/setExportError\(''\);[\s\S]*?setExportError\(diagnosticExportMessage\(error\)\)/);
 }
});

test('long synthetic Solo keeps its result on preparation failure, refused share and retry',async()=>{
 const {createMeasurementLifetime}=await import('../src/lib/measurementLifetime.ts');
 const {createGpsSprint,advanceLiveGpsSprint,syntheticPoint}=await import('../src/lib/sprintGps.ts');
 const {ghostSummary,ghostTraceDiagnostics,ghostRelativeGpsFix,safeNumber}=await import('../src/lib/ghostRunSummary.ts');
 const {ghostNativeDiagnostic}=await import('../src/lib/ghostNativeDiagnostic.ts');
 const {ghostRhythmDiagnostic}=await import('../src/lib/rhythmRaceDiagnostic.ts');
 const factory=ghostExportFactory(readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8'));
 const life=createMeasurementLifetime(); life.open();
 const duration=78000, gps=[], motion=Array.from({length:4680},(_,i)=>({
  t_ms:i*1000/60, steps:Math.floor(i/30), ax:0, ay:0, az:i%30===0?5:1, magnitude:i%30===0?5:1
 }));
 let state=createGpsSprint(100,0);
 for(let t=0;t<=duration+1000;t+=1000){
  const fix=syntheticPoint(100*t/duration,t,5);
  state=advanceLiveGpsSprint(state,fix,t);
  gps.push(ghostRelativeGpsFix(fix,state.origin,0));
 }
 const summary=Object.freeze(ghostSummary(state,156,motion.length,0,'granted',false,true));
 const terminal={current:{summary,recordedAt:'2026-01-01T12:00:00Z'}};
 const report={runId:'local-only',status:'completed',elapsedMs:30000,
  sprint:{targetM:100,startOffsetMs:1000,finishMs:null,invalid:false,distanceM:35}};
 const calls=[], messages=[], pending=[], lock={current:false};
 const win={Capacitor:{nativePromise:async(_plugin,_method,options)=>{
  calls.push(options);
  if(calls.length===1)throw Error('Share sheet unavailable');
 }}};
 let failPreparation=true;
 const run=factory(summary,lock,{current:life},terminal,{current:state},{current:'finished'},
  ghostTraceDiagnostics,{current:0},{current:null},{current:motion},{current:{pending:false,report}},
  ghostNativeDiagnostic,{current:gps},value=>pending.push(value),exportGhostDiagnostic,win,(...args)=>{
   if(failPreparation)throw Error('diagnostic unavailable');
   return ghostRhythmDiagnostic(...args);
  },value=>messages.push(value),safeNumber);
 await run();
 assert.equal(calls.length,0);
 assert.equal(lock.current,false);
 failPreparation=false;
 await run();
 await run();
 assert.deepEqual(pending,[true,false,true,false,true,false]);
 assert.deepEqual(messages,['',diagnosticExportMessage(null),'',diagnosticExportMessage(null),'']);
 assert.equal(calls.length,2);
 assert.equal(calls[0].json,calls[1].json);
 assert.equal(calls[1].filename,'runnit-ghost-run-100m.json');
 assert.equal(calls[1].nativeRunId,report.runId);
 assert.doesNotMatch(calls[1].json,/local-only|latitude|longitude/);
 const saved=JSON.parse(calls[1].json);
 assert.equal(saved.elapsed_ms,duration);
 assert.equal(saved.motion.length,4680);
 assert.equal(saved.native_orientation_trace,null);
 assert.equal(saved.native_diagnostic.elapsedMs,30000);
 assert.equal(terminal.current.summary,summary);
});

test('refused early share permits a second export of the same Ghost after the terminal reply',async()=>{
 const {createMeasurementLifetime}=await import('../src/lib/measurementLifetime.ts');
 const factory=ghostExportFactory(readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8'));
 const life=createMeasurementLifetime(); life.open();
 const summary={target_distance_m:60,elapsed_ms:10000};
 const terminal={current:{summary,recordedAt:'2026-12-08T20:00:00Z'}};
 const native={current:{pending:true,report:null}},lock={current:false},states=[],calls=[],messages=[];
 const win={Capacitor:{nativePromise:async(plugin,method,options)=>{
  calls.push({plugin,method,options});
  if(calls.length===1)throw Error('Share sheet unavailable');
 }}};
 const run=factory(summary,lock,{current:life},terminal,{current:{}},{current:'finished'},()=>({}),
  {current:0},{current:null},{current:[]},native,()=>null,{current:[]},v=>states.push(v),
  exportGhostDiagnostic,win,()=>({diagnosticOnly:true}),m=>messages.push(m));
 await run();
 assert.equal(lock.current,false);
 assert.deepEqual(messages,['',diagnosticExportMessage(null)]);
 const runId='00000000-0000-4000-8000-000000000001';
 native.current={pending:false,report:{runId,status:'completed',sprint:{targetM:60}}};
 await run();
 assert.deepEqual(states,[true,false,true,false]);
 assert.deepEqual(messages,['',diagnosticExportMessage(null),'']);
 assert.deepEqual(calls.map(({plugin,method,options})=>[plugin,method,JSON.parse(options.json).native_diagnostic_pending,options.nativeRunId]),[
  ['RunnitSensorProbe','shareDiagnostic',true,undefined],
  ['RunnitSensorProbe','shareDiagnostic',false,runId]
 ]);
});

test('Ghost export lock belongs to the terminal run, not a delayed share from a discarded result', async () => {
 const {createMeasurementLifetime}=await import('../src/lib/measurementLifetime.ts');
 const source=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 const reset=source.slice(source.indexOf('const reset ='),source.indexOf('const guardFinishExit ='));
 const layout=source.slice(source.indexOf('useLayoutEffect(() => {\n    lifetime.current.open();'),source.indexOf('}, [stopGps, user?.sessionSignal]);'));
 assert.match(reset,/terminalReportRef.current = null;/);
 assert.match(reset,/exportPendingRef.current = false;\s*setExportPending\(false\);/);
 assert.match(layout,/lifetime.current.open\(\);[\s\S]*?exportPendingRef.current = false;\s*setExportPending\(false\);/);
 const factory=ghostExportFactory(source);
 for(const target of [50,60,100]) for(const reopen of [false,true]) for(const fail of [false,true]){
  const life=createMeasurementLifetime(); life.open();
  const lock={current:false}, terminal={current:null}, states=[], messages=[], pending=[];
  const setBusy=v=>states.push(v);
  const win={};
  const share=(...args)=>new Promise((resolve,reject)=>pending.push({args,resolve,reject}));
  const makeRun=()=>{
   const summary={target_distance_m:target,elapsed_ms:10000};
   terminal.current={summary,recordedAt:'2026-12-08T20:00:00Z'};
   return factory(summary,lock,{current:life},terminal,{current:{}},{current:'finished'},()=>({}),{current:0},{current:null},{current:[]},{current:null},()=>null,{current:[]},setBusy,share,win,()=>({diagnosticOnly:true}),m=>messages.push(m));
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
  assert.deepEqual(messages,['','']);
  await next();
  assert.equal(pending.length,2);
  pending[1].resolve(); await nextPromise;
  assert.equal(lock.current,false);
  assert.deepEqual(states,[true,false,true,false]);
 }
});

test('orientation selector stays out of JSON and is scoped to the native Ghost export',async()=>{
 const calls=[];
 const win={Capacitor:{nativePromise:async(...args)=>calls.push(args)}};
 const id='00000000-0000-4000-8000-000000000001';
 const json='{"native_orientation_trace":null}';
 await exportRaceDiagnostic(win,json,50,'ghost',id);
 await exportRaceDiagnostic(win,json,50,'duel',id);
 assert.deepEqual(calls,[['RunnitSensorProbe','shareDiagnostic',{json,filename:'runnit-ghost-run-50m.json',nativeRunId:id}],['RunnitSensorProbe','shareDiagnostic',{json,filename:'runnit-duel-run-50m.json'}]]);
});
test('native orientation remains terminal, run-scoped and absent from live bridge report',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const report=swift.slice(swift.indexOf('private func report()'),swift.indexOf('private func finish('));
 assert.doesNotMatch(report,/finalOrientation|orientationTrace|attitude_matrix/);
 const share=swift.slice(swift.indexOf('func shareDiagnostic'),swift.indexOf('func previewPing'));
 for(const boundary of ['id == self.runID','RunnitOrientationTrace.localGhostTarget(nativeTarget, filename: filename)',
  'let trace = self.finalOrientation','RunnitDiagnosticAttachment(trace: trace, target: target, status: self.status',
  'armOffsetMs: self.sprintStartOffsetMs']) assert.ok(share.includes(boundary),boundary);
 const encoder=readFileSync(new URL('../native/ios-preview/RunnitSprintEstimator.swift',import.meta.url),'utf8');
 for(const boundary of ['payload["native_diagnostic_pending"] as? Bool == false','sprint["targetM"] as? Int == target',
  'diagnostic["diagnostic_only"] as? Bool == true','trace.matchesTerminalWindow(status: status',
  'reportedArmOffsetMs: sprint["startOffsetMs"] as? Double','augmented.count <= 16 * 1024 * 1024'])
  assert.ok(encoder.includes(boundary),boundary);
 assert.match(swift,/self\.finalOrientation = nil\s*self\.orientationRequested = call\.getString\("orientationTrace"\) == "local-export"/);
 const screen=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 assert.match(screen,/nativeTerminal\.current\?\.pending === false \? nativeTerminal\.current\.report : null/);
 assert.match(screen,/native_orientation_trace: null/);
});

test('native orientation retirement is ID scoped and terminal screen retirement invokes it',()=>{
 const swift=readFileSync(new URL('../native/ios-preview/RunnitSensorProbe.swift',import.meta.url),'utf8');
 const stop=swift.slice(swift.indexOf('func stopProbe'),swift.indexOf('guard status == "running"',swift.indexOf('func stopProbe')));
 assert.match(stop,/id == self\.runID[\s\S]*?let discardOrientation = call\.getString\("orientationTrace"\) == "discard"[\s\S]*?if discardOrientation \{ self\.orientationRequested = false \}[\s\S]*?self\.finish\("stopped"\)[\s\S]*?if discardOrientation \{ self\.finalOrientation = nil \}/);
 const screen=readFileSync(new URL('../src/screens/GhostRunScreen.tsx',import.meta.url),'utf8');
 assert.equal((screen.match(/nativeTerminal\.current\?\.retireOrientation\(\);\s*nativeTerminal\.current = null;/g)||[]).length,3);
});

test('retired targets cannot trigger native or browser sharing',async()=>{
  let shares=0;
  for(const mode of ['ghost','duel']){
    for(const win of [{Capacitor:{nativePromise:async()=>shares++}},{document:{createElement:()=>shares++}}]){
      await assert.rejects(exportRaceDiagnostic(win,'{}',75,mode),/Invalid diagnostic distance/);
    }
  }
  assert.equal(shares,0);
});
