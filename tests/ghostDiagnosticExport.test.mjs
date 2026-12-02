import test from 'node:test';
import assert from 'node:assert/strict';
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
