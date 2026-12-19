import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { playArcadeFinishSfx, setEffectsVolume, setRaceAudioMuted } from '../src/lib/arcadeRaceAudio.ts';

const hooks = registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.includes('/street/motion/') && id.startsWith('.') && !id.endsWith('.ts')) {
      return next(id + '.ts', context);
    }
    return next(id, context);
  },
});
const { scheduleCelebration } = await import('../src/street/motion/stadiumSound.ts').finally(() => hooks.deregister());

function stage(t) {
  const timers = new Set(), pulses = [], workers = [], nodes = [];
  const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  function source() {
    const node = {
      frequency: param(),
      connect(to) { this.output = to; return to; }, disconnect() {},
      start() { this.playing = true; }, stop(at) { if (at === undefined) this.playing = false; },
    };
    nodes.push(node);
    return node;
  }
  const ctx = Object.assign(new EventTarget(), {
    state: 'running', currentTime: 0, sampleRate: 100, destination: {},
    createBuffer: () => ({ getChannelData: () => new Float32Array(180) }),
    createOscillator: source, createBufferSource: source,
    createGain: () => ({ gain: param(), connect(to) { this.output = to; return to; }, disconnect() {} }),
    createBiquadFilter: () => ({ frequency: param(), Q: {}, connect(to) { this.output = to; return to; } }),
  });
  const globals = {
    window: Object.assign(new EventTarget(), {
      AudioContext: class { constructor() { return ctx; } },
      setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    }),
    Worker: class {
      constructor() { workers.push(this); }
      postMessage() {}
      terminate() { this.stopped = true; }
      reply() { this.onmessage({ data: { left: [0], right: [0], rate: 24000, trim: .8 } }); }
    },
    document: new EventTarget(),
    navigator: { vibrate(pattern) { pulses.push(pattern); return true; } },
    localStorage: { getItem(key) { return key.endsWith('["runner","pulse"]') ? 'on' : null; } },
    fetch: async () => ({ ok: false }),
  };
  // The unavailable announcer reel settles asynchronously.
  t.after(() => new Promise(resolve => setImmediate(resolve)));
  for (const [key, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (before) Object.defineProperty(globalThis, key, before);
      else delete globalThis[key];
    });
  }
  t.after(() => {
    ctx.state = 'closed';
    setRaceAudioMuted(false);
    setEffectsVolume(1);
  });
  return { ctx, workers, nodes, pulses, advance() { for (const fn of timers) fn(); timers.clear(); } };
}

test('returning before the victory delay expires never replays sound or vibration', t => {
  const { advance, workers, pulses } = stage(t);
  const win = scheduleCelebration('win', 'runner', true, 440);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  document.hidden = false;
  advance();
  assert.equal(workers.length, 0);
  assert.deepEqual(pulses, []);
  win.close();
});

test('audio mute during the delay preserves opted-in haptics, pagehide cancels them', t => {
  const { advance, workers, pulses } = stage(t);
  const win = scheduleCelebration('win', 'runner', true, 440);
  setRaceAudioMuted(true);
  setRaceAudioMuted(false);
  advance();
  assert.equal(workers.length, 0);
  assert.deepEqual(pulses, [[45, 75, 90]]);
  window.dispatchEvent(new Event('pagehide'));
  win.close();
  assert.deepEqual(pulses, [[45, 75, 90], 0]);
});

test('muting while synthesizing retires the worker and any late callback', t => {
  const { advance, workers, nodes } = stage(t);
  const win = scheduleCelebration('win', 'runner', true, 440);
  advance();
  setEffectsVolume(0);
  setEffectsVolume(1);
  assert.equal(workers[0].stopped, true);
  workers[0].reply();
  assert.equal(nodes.length, 0);
  win.close();
});

test('crowd uses latest gain with announcer mix, follows changes and stops at mute', t => {
  const { advance, workers, nodes, pulses } = stage(t);
  const win = scheduleCelebration('win', 'other', true, 440);
  advance();
  setEffectsVolume(.5);
  workers[0].reply();
  assert.equal(nodes[0].output.gain.value, .8 * .52 * .5);
  setEffectsVolume(.25);
  assert.equal(nodes[0].output.gain.value, .8 * .52 * .25);
  setRaceAudioMuted(true);
  assert.equal(nodes[0].playing, false);
  win.close();
  assert.deepEqual(pulses, []);
});

test('finish chimes and noise share a live fader and retire on hide or zero volume', t => {
  const { nodes } = stage(t);
  playArcadeFinishSfx();
  assert.equal(nodes.length, 3);
  setEffectsVolume(.3);
  assert.ok(nodes.every(n => n.playing));
  const bus = nodes[0].output.output;
  assert.equal(bus.gain.value, .3);
  assert.equal(nodes[1].output.output, bus);
  assert.equal(nodes[2].output.output.output, bus);
  setEffectsVolume(0);
  setEffectsVolume(1);
  assert.ok(nodes.every(n => !n.playing));
  playArcadeFinishSfx();
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  playArcadeFinishSfx();
  assert.equal(nodes.length, 6);
  assert.ok(nodes.every(n => !n.playing));
});

test('native finish requires current opt-in and a live result even when sound is muted', t => {
  const { advance, pulses } = stage(t);
  const calls = [];
  window.location = { href: 'capacitor://localhost/map?duel=private', pathname: '/map' };
  window.document = document;
  document.visibilityState = 'visible';
  window.Capacitor = {
    getPlatform: () => 'ios', isNativePlatform: () => true,
    isPluginAvailable: name => name === 'RunnitHaptics',
    nativePromise: async (...args) => { calls.push(args); },
  };
  const skipped = scheduleCelebration('win', 'runner', false, 440);
  skipped.close();
  advance();
  scheduleCelebration('training', 'runner', false, 440);
  scheduleCelebration('win', 'other', false, 440);
  advance();
  assert.deepEqual(calls, []);
  const win = scheduleCelebration('win', 'runner', false, 440);
  advance();
  win.close();
  assert.deepEqual(calls, [['RunnitHaptics', 'feedback', { kind: 'finish', page: '/map' }]]);
  assert.deepEqual(pulses, []);
});

test('a bundled WebView cannot bypass sampling protection via a vibration polyfill', async t => {
  const { pulses } = stage(t);
  const { webPulse, webVibrationAvailable } = await import('../src/lib/nativeHaptics.ts');
  for (const pathname of ['/ghost-run', '/routes', '/map', '/demo', '/settings']) {
    window.location = { href: 'capacitor://localhost'+pathname, pathname };
    assert.equal(webVibrationAvailable(), false);
    for (const pattern of [100, 35, 75, [90,60,90], 0]) assert.equal(webPulse(pattern), false);
  }
  assert.deepEqual(pulses, []);
});
