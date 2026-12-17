import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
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

// Exercise the real generator without site packages, TTS models or audio writes.
async function plan(...args) {
  const generator = fileURLToPath(new URL('../scripts/street-coach-voices.py',import.meta.url));
  const { stdout } = await promisify(execFile)('python3', ['-I','-S','-B',generator,'--plan',...args]);
  return JSON.parse(stdout);
}
function checkAudioPath(t) {
  audio(t);
  const paths = [];
  const fetch = globalThis.fetch;
  globalThis.fetch = async path => { paths.push(path); return fetch(path); };
  return file => {
    assert.deepEqual(paths.splice(0),['/street/voice/'+file]);
    const bytes = readFileSync(new URL('../public/street/voice/'+file,import.meta.url));
    assert.ok(bytes.length>1000 && bytes.subarray(0,3).toString()==='ID3',file);
  };
}

test('both coach versions keep all ten chapters and seven hints on the expected MP3 paths', async t => {
  const check = checkAudioPath(t);
  const account = await plan('tour');
  const street = await plan('--mode','street','tour');
  assert.equal(Object.keys(account).length,34);
  assert.deepEqual(Object.keys(street),Object.keys(account));
  for (const coach of ['Zak','Zoe']) {
    const lines = {
      0:`Hey, ich bin ${coach}! Ich zeige dir, wie du dein erstes Rennen startest. Mit wem möchtest du trainieren?`,
      1:'Wähle 50, 60 oder 100 Meter. Prüfe vor Ort die freie Strecke und plane genug Platz zum Bremsen ein.',
      2:'Lege Start, Wegpunkte und Ziel fest. Speichere sensible Strecken privat.',
      3:'Im Solo-Modus läufst du ohne Gegner. Warte vor dem Start auf guten GPS-Empfang.',
      4:'Miss dich mit einer aufgezeichneten Leistung. Vergleiche nur Läufe über dieselbe Distanz.',
      5:'Finde ein Duell auf der Karte. Sobald beide bereit sind, startet der gemeinsame Countdown.',
      6:'Vergleiche deine Duelle und finde Gegner auf der Karte.',
      7:'Vergleiche Zeiten in deiner Stadt und weltweit. Achte immer auf die gewählte Distanz.',
      8:'Deine Läufe, Einstellungen und dein Profil findest du hier.',
      9:'Gestalte deinen Runner. Speichere dein Outfit, damit es dich auf diesem Gerät begleitet.',
      races:'Wähle eine Distanz und prüfe die Strecke vor Ort.',
      routes:'Prüfe die Wege und halte private Startorte geheim.',
      solo:'Warte auf guten GPS-Empfang.',
      ghost:'Ein Ghost braucht eine passende Aufzeichnung.',
      live:'Öffne nur an einem sicheren Ort ein Duell.',
      rivals:'Finde andere Runner über ihren Namen und vereinbare ein Duell.',
      leaderboard:'Vergleiche Zeiten über dieselbe Distanz.',
    };
    for (const [key,text] of Object.entries(lines)) {
      const file = coach+'-'+key+'.mp3';
      assert.equal(account[file],text);
      assert.equal(street[file],key==='6'?'Verabrede dich im Chat mit deiner Crew zu einem Lauf.':text);
      const cancel = narrate(coach,key,assert.fail);
      await settle();
      cancel();
      check(file);
    }
  }
});

test('standalone race generation covers both route packs and all 150 time ranges', async t => {
  const check = checkAudioPath(t);
  const packs = await plan('race');
  assert.deepEqual(await plan('tour','race'),{...await plan('tour'),...packs});
  const ranges = JSON.parse(readFileSync(new URL('../src/street/motion/voiceRanges.json',import.meta.url)));
  assert.equal(Object.keys(packs).length,2);
  for (const coach of ['Zak','Zoe']) {
    const file = coach+'-route.mp3';
    const route = routeVoice(coach);
    await settle();
    route.close();
    check(file);
    assert.equal(Object.keys(packs[file]).length,75);
    assert.deepEqual(Object.keys(packs[file]).sort(),Object.keys(ranges[coach]).sort());
    for (const [key,text] of Object.entries(packs[file])) {
      if (/^\d+$/.test(key)) assert.equal(text,key);
      const [start,duration] = ranges[coach][key];
      assert.ok(start>=0 && duration>0);
    }
  }
});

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
