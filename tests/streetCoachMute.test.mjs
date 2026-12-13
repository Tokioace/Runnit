import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { setEffectsVolume, setRaceAudioMuted } from '../src/lib/arcadeRaceAudio.ts?coach';

// Mirror Vite's TS and JSON resolution for these modules under Node.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes('/street/motion/')) {
      // Keep other audio tests' shared contexts out of this synthetic session.
      if (specifier === '../../lib/arcadeRaceAudio') return next(specifier + '.ts?coach', context);
      if (specifier === './voiceRanges.json') return { ...next(specifier, context), importAttributes: { type: 'json' } };
      if (specifier.startsWith('.') && !specifier.endsWith('.ts')) return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  },
});
const [{ narrate, routeVoice }, { ping }] = await Promise.all([
  import('../src/street/motion/voice.ts'), import('../src/street/motion/useRaceCoach.ts'),
]).finally(() => hooks.deregister());

const settle = () => new Promise(resolve => setImmediate(resolve));
function audio(t) {
  const sources = [];
  const ctx = Object.assign(new EventTarget(), {
    state: 'running', currentTime: 0, destination: {},
    async decodeAudioData() { return {}; },
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} };
    },
    createBufferSource() {
      const node = {
        frequency: {}, connect(level) { this.level = level; return level; },
        start() { this.playing = true; }, stop(at) { if (!at) this.playing = false; }, disconnect() {},
      };
      sources.push(node);
      return node;
    },
    createOscillator() { return this.createBufferSource(); },
  });
  const { window, document, fetch } = globalThis;
  globalThis.window = { AudioContext: class { constructor() { return ctx; } } };
  globalThis.document = new EventTarget();
  globalThis.fetch = async () => ({ ok: true, async arrayBuffer() { return new ArrayBuffer(8); } });
  t.after(() => {
    ctx.state = 'closed';
    setRaceAudioMuted(false);
    setEffectsVolume(1);
    Object.assign(globalThis, { window, document, fetch });
  });
  return { ctx, sources };
}

test('race mute suppresses all coach cues even with nonzero effects volume', async t => {
  const { sources } = audio(t);
  const notices = [];
  setRaceAudioMuted(true);
  narrate('Zoe', '0', msg => notices.push(msg));
  const route = routeVoice('Zak');
  await settle();
  route.play('Noch etwa 50 Meter.');
  ping();
  assert.deepEqual(notices, ['Rennsignale stumm.']);
  assert.equal(sources.length, 0);
  route.close();
});

test('muting during decode retires the tutorial request even if sound is restored', async t => {
  const { ctx, sources } = audio(t);
  const pending = Promise.withResolvers();
  ctx.decodeAudioData = () => pending.promise;
  let ended = 0;
  const cancel = narrate('Zak', '1', assert.fail, () => ended++);
  await settle();
  setRaceAudioMuted(true);
  setRaceAudioMuted(false);
  pending.resolve({});
  await settle();
  assert.equal(sources.length, 0);
  assert.equal(ended, 1);
  cancel();
  assert.equal(ended, 1);
});

test('active voices track volume and a mute cancels scheduled words and pings', async t => {
  const { sources } = audio(t);
  const route = routeVoice('Zoe');
  narrate('Zak', '2', assert.fail);
  await settle();
  route.play('Noch etwa 50 Meter.');
  assert.equal(sources.length, 4);
  setEffectsVolume(.25);
  assert.ok(sources.every(node => node.playing && node.level.gain.value === .25));
  ping();
  assert.equal(sources.length, 5);
  setEffectsVolume(0);
  setEffectsVolume(1);
  assert.ok(sources.every(node => !node.playing));
  route.play('Die geplante Strecke führt gleich nach links.');
  assert.equal(sources.length, 6);
  assert.ok(sources.at(-1).playing);
  setRaceAudioMuted(true);
  assert.equal(sources.at(-1).playing, false);
  route.close();
});

test('closing a route retires its last cue, and stale cancellation cannot stop the replacement', async t => {
  const { sources } = audio(t);
  const route = routeVoice('Zak');
  await settle();
  const stale = route.play('Die geplante Strecke führt gleich nach links.');
  route.play('Die geplante Strecke führt gleich nach rechts.');
  stale();
  assert.deepEqual(sources.map(node => node.playing), [false, true]);
  route.close();
  assert.ok(sources.every(node => !node.playing));
});
