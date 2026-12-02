import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportGhostDiagnostic } from '../src/lib/ghostDiagnosticExport.ts';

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
 assert.match(action,/finally \{\s*exportPendingRef.current = false;\s*if \(isLive\(\)\) setExportPending\(false\);/);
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
