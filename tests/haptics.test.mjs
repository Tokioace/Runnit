import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { nativeHaptic, nativeHapticsAvailable } from '../src/lib/nativeHaptics.ts';

const origin = 'capacitor://localhost';
const kinds = ['preview', 'reaction', 'finish'];
function host(pathname = '/home') {
  const calls = [];
  const win = globalThis.window = {
    location:{href:origin + pathname, pathname},
    document:{visibilityState:'visible', hidden:false},
    Capacitor:{
      getPlatform:()=>'ios',
      isNativePlatform:()=>true,
      isPluginAvailable:name=>name === 'RunnitHaptics',
      nativePromise:async (...args)=>{ calls.push(args); },
    },
  };
  win.top = win;
  return {win, calls};
}

function unavailable() {
  assert.equal(nativeHapticsAvailable(), false);
  for (const kind of kinds) assert.doesNotThrow(() => { nativeHaptic(kind); });
}

describe('native feedback', () => {
  let original;
  beforeEach(() => { original = Object.getOwnPropertyDescriptor(globalThis, 'window'); });
  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete globalThis.window;
  });

  test('SSR and missing or throwing bridge accessors are silent', () => {
    delete globalThis.window;
    unavailable();
    const {win, calls} = host();
    Object.defineProperty(win, 'Capacitor', {get(){ throw Error('unavailable'); }});
    unavailable();
    assert.deepEqual(calls, []);
  });

  test('only the exact route and kind cross the native bridge, without query data', () => {
    const {win, calls} = host();
    for (const [expected, paths] of [
      ['preview', ['/settings','/home','/coach']],
      ['reaction', ['/start']],
      ['finish', ['/demo','/ghost-run','/map','/routes']],
    ]) {
      for (const page of paths) {
        win.location = {href:origin + page + '?distance=60&run=private', pathname:page};
        assert.equal(nativeHapticsAvailable(), true);
        assert.equal(calls.length, 0);
        for (const kind of [...kinds, 'unknown', null, ['finish'], {kind:expected}]) {
          assert.doesNotThrow(() => { nativeHaptic(kind); });
        }
        assert.deepEqual(calls.splice(0), [['RunnitHaptics','feedback',{kind:expected, page}]]);
      }
    }
  });

  test('remote, disguised, nested, stale and fragment routes fail closed', () => {
    const {win, calls} = host();
    for (const href of [
      'https://localhost/home', 'capacitor://remote/home', 'capacitor://localhost.evil/home',
      'capacitor://name@localhost/home', 'capacitor://localhost:8000/home', 'CAPACITOR://localhost/home',
      ...['/home/', '/home/extra', '//home', '/%68ome', '/a/../home', '/%2e/home', '/start#',
        '/map?distance=60#private', '/home%2F', '/HOME', '/races?next=/home', '/auth/callback', '/'].map(path=>origin+path),
    ]) {
      win.location = {href, pathname:new URL(href).pathname};
      unavailable();
    }
    win.location = {href:origin + '/home', pathname:'/start'};
    unavailable();
    win.location = {href:origin + '/home', pathname:'/home'};
    win.top = {};
    unavailable();
    assert.deepEqual(calls, []);
  });

  test('availability requires visible native iOS with an explicit plugin response on every call', () => {
    for (const change of [
      win=>{ delete win.Capacitor; },
      win=>{ delete win.Capacitor.nativePromise; },
      win=>{ delete win.Capacitor.getPlatform; },
      win=>{ delete win.Capacitor.isNativePlatform; },
      win=>{ delete win.Capacitor.isPluginAvailable; },
      win=>{ win.Capacitor.getPlatform = ()=>'android'; },
      win=>{ win.Capacitor.isNativePlatform = ()=>'true'; },
      win=>{ win.Capacitor.isNativePlatform = ()=>false; },
      win=>{ win.Capacitor.isPluginAvailable = ()=>false; },
      win=>{ win.Capacitor.isPluginAvailable = ()=>1; },
      win=>{ win.Capacitor.isPluginAvailable = ()=>{ throw Error('blocked'); }; },
      win=>{ win.document.hidden = true; },
      win=>{ win.document.visibilityState = 'hidden'; },
      win=>{ win.Capacitor.isPluginAvailable = ()=>{ win.location.href = origin + '/profile'; return true; }; },
    ]) {
      const {win, calls} = host();
      assert.equal(nativeHapticsAvailable(), true);
      change(win);
      unavailable();
      assert.deepEqual(calls, []);
    }
  });

  test('a failed or delayed pulse cannot throw, retry or enqueue feedback for a later page', async () => {
    const {win} = host('/demo');
    let count = 0, resolve;
    win.Capacitor.nativePromise = () => {
      count++;
      if (count === 1) throw Error('unavailable');
      if (count === 2) return Promise.reject(Error('busy'));
      return new Promise(done=>{ resolve = done; });
    };
    for (let i=0; i<3; i++) assert.doesNotThrow(() => { nativeHaptic('finish'); });
    assert.equal(count, 3);
    win.document.hidden = true;
    nativeHaptic('finish');
    win.document.hidden = false;
    win.location = {href:origin + '/map', pathname:'/map'};
    resolve();
    await setImmediate();
    assert.equal(count, 3);
  });
});
