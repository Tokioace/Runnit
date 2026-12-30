import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  choices, getCoach, getLook, initialLook, teamLook, matchesArt, parseLook, readPref, saveLook, shouldPlayIntro, writePref,
} from '../src/street/motion/settings.ts';
import { courseBends, distanceCue, initialCueState } from '../src/street/motion/cues.ts';

function installBrowser(t, reduced = false) {
  const values = new Map();
  const window = new EventTarget();
  window.matchMedia = () => ({ matches: reduced });
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  for (const [key, value] of Object.entries({window, localStorage})) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  return { window, localStorage };
}

test('Runner, coach and audio changes survive a reload, without crossing account or guest boundaries', t => {
  const { window } = installBrowser(t);
  const changes = [];
  for (const key of ['runnit:outfit','runnit:coach']) window.addEventListener(key, () => changes.push(key));
  const personalized = Object.fromEntries(Object.entries(choices).map(([field, options]) => [field, options.length - 1]));
  assert.equal(saveLook('one', personalized), true);
  assert.equal(writePref('one', 'coach', 'Zak'), true);
  assert.equal(writePref('one', 'audio', 'on'), true);
  assert.equal(writePref('one', 'pulse', 'on'), true);
  assert.deepEqual(changes, ['runnit:outfit', 'runnit:coach', 'runnit:coach', 'runnit:coach']);
  assert.deepEqual(getLook('one'), personalized);
  assert.equal(getCoach('one'), 'Zak');
  assert.equal(readPref('one', 'audio'), 'on');
  assert.equal(readPref('one', 'pulse'), 'on');
  for (const other of ['two', undefined]) {
    assert.deepEqual(getLook(other), teamLook(0, false));
    assert.equal(getCoach(other), 'Zoe');
    assert.equal(readPref(other, 'audio'), null);
    assert.equal(readPref(other, 'pulse'), null);
  }
});

test('a visor edit keeps legacy device looks and never reuses a different lens portrait', t => {
  installBrowser(t);
  const legacy = { ...initialLook, accessory:5, skin:3, tint:2 };
  const stored = JSON.stringify(legacy);
  writePref('other', 'runner', stored);
  writePref('one', 'runner', stored);
  assert.deepEqual(getLook('one'), legacy);
  let previous = legacy;
  for (const accessory of [6, 7, 0]) {
    const next = { ...legacy, accessory };
    assert.equal(saveLook('one', next), true);
    const current = getLook('one');
    assert.deepEqual(current, next);
    assert.equal(matchesArt(current, previous, readPref('one', 'runner')), false);
    assert.equal(matchesArt(current, next, readPref('one', 'runner')), true);
    assert.equal(readPref('other', 'runner'), stored);
    assert.deepEqual(getLook(undefined), teamLook(0, false));
    previous = next;
  }
});

test('a damaged pre-model outfit cannot validate a portrait, including after a resume', () => {
  const {model, ...legacy} = initialLook;
  assert.equal(matchesArt(initialLook, legacy, JSON.stringify(legacy)), true);
  for (const raw of ['{', 'null', '[]', JSON.stringify({...legacy, face:3}), JSON.stringify(initialLook)]) {
    assert.equal(matchesArt(initialLook, legacy, raw), false);
  }
  assert.equal(matchesArt({...initialLook, model:model+1}, legacy, JSON.stringify(legacy)), false);
});

test('Invalid cached cosmetics and disabled storage fall back safely without a false save confirmation', t => {
  const { localStorage } = installBrowser(t);
  assert.deepEqual(parseLook({ hair: 1, skin: -1, tint: 1.5, legs: '2', shoes: 99, extra: 1 }), { ...initialLook, hair: 1 });
  writePref('one', 'runner', '{');
  assert.deepEqual(getLook('one'), teamLook(0, false));
  localStorage.getItem = localStorage.setItem = () => { throw new Error('disabled'); };
  assert.deepEqual(getLook('one'), teamLook(0, false));
  assert.equal(saveLook('one', initialLook), false);
  assert.equal(writePref('one', 'pulse', 'on'), false);
});

test('The automatic intro plays once per browser and respects reduced motion', t => {
  const { window } = installBrowser(t, true);
  assert.equal(shouldPlayIntro(), false);
  window.matchMedia = () => ({ matches: false });
  assert.equal(shouldPlayIntro(), true);
  writePref(undefined, 'intro', 'seen');
  assert.equal(shouldPlayIntro(), false);
});

test('Route cues skip stale samples, pause after gaps and suppress uncertain comparisons', () => {
  const state = initialCueState();
  const route = (time, metres, delta) => distanceCue(state, time, true, metres, delta);
  assert.equal(route(0, 1700), undefined);
  assert.equal(route(15000, 1488, -4).text, 'Noch etwa 1490 Meter. Du liegst vorne.');
  assert.equal(route(25000, 1000), undefined);
  assert.equal(route(40000, 465), undefined);
  assert.equal(route(60000, null), undefined);
  assert.equal(route(70000, 398), undefined);
  assert.equal(route(90000, 300, NaN).text, 'Noch etwa 300 Meter.');
  assert.equal(route(110000, 199, 1).text, 'Noch etwa 200 Meter.');
  assert.equal(route(130000, 98, 3).text, 'Noch etwa 100 Meter. Dein Ghost liegt vorne.');
  assert.equal(route(160000, 0), undefined);
});

test('Sprint signals never queue speech or play stale crossings after loss of position', () => {
  const state = initialCueState();
  const sprint = (time, metres) => distanceCue(state, time, false, metres);
  assert.equal(sprint(0, 100), undefined);
  assert.deepEqual(sprint(3500, 74), { pulse: 35, text: '' });
  assert.equal(sprint(4200, 50), undefined);
  assert.equal(sprint(6000, NaN), undefined);
  assert.equal(sprint(8100, 22), undefined);
  assert.deepEqual(sprint(9000, 19), { pulse: 35, text: '' });
  assert.equal(sprint(12000, 2), undefined);
  assert.equal(sprint(12500, 0), undefined);
});

test('Route comparisons announce a record reference only for a clear lead over that selected ghost', () => {
  function text(ghostGapM, recordGhost) {
    const state = initialCueState();
    distanceCue(state, 0, true, 600);
    return distanceCue(state, 20000, true, 500, -3, { ghostGapM, recordGhost }).text;
  }
  for (const ambiguous of [null, NaN, Infinity, 0, 5, -12, 30]) {
    assert.equal(text(ambiguous, true), 'Noch etwa 500 Meter.');
  }
  assert.equal(text(44, false), 'Noch etwa 500 Meter. Du liegst vorne.');
  assert.equal(text(44, true), 'Noch etwa 500 Meter. Du liegst vor dem Rekord-Ghost.');
  assert.equal(text(-44, true), 'Noch etwa 500 Meter. Dein Ghost liegt vorne.');
});

test('A bad clock sample retires the crossing before the next valid observation', () => {
  const state = initialCueState();
  distanceCue(state, 0, true, 600);
  assert.equal(distanceCue(state, NaN, true, 500), undefined);
  assert.equal(distanceCue(state, 13000, true, 490), undefined);
  assert.equal(distanceCue(state, 31000, true, 400).text, 'Noch etwa 400 Meter.');
});

test('Bend previews use only isolated changes of course in the supplied running direction', () => {
  const course = [[0,0],[.001,0],[.001,.001],[.002,.001]];
  assert.deepEqual(courseBends(course, [0,111,222,333]), [
    { at: 111, direction: 'links' }, { at: 222, direction: 'rechts' },
  ]);
  assert.deepEqual(courseBends(course, [0,100,110,220]), []);
  assert.deepEqual(courseBends(course, [0,111,222,NaN]), []);
  assert.deepEqual(courseBends(course, [0,111,222]), []);
  assert.deepEqual(courseBends([[1,1],[1,1.001],[1,1.002]], [0,111,222]), []);
  assert.deepEqual(courseBends([[1,1],[1,1.001],[1,1]], [0,111,222]), []);
  assert.deepEqual(courseBends([[179.999,0],[-179.999,0],[-179.999,.001]], [0,222,333]), []);
});

test('Optional direction and split hints share a cooldown and do not replay near, stale or missed bends', () => {
  const bends = [{at:110,direction:'links'}, {at:220,direction:'rechts'}, {at:355,direction:'links'}];
  const state = initialCueState();
  const cue = (ms, m) => distanceCue(state, ms, true, m === null ? null : 490 - m, null, { bends, progressM:m });
  assert.equal(cue(0,0), undefined);
  assert.equal(cue(14000,50).text, 'Die geplante Strecke führt gleich nach links.');
  assert.equal(cue(15000,55), undefined);
  assert.equal(cue(22000,90), undefined);
  assert.equal(cue(31000,null), undefined);
  assert.equal(cue(37000,170), undefined);
  assert.equal(cue(40000,174), undefined);
  assert.equal(cue(51000,190).text, 'Noch etwa 300 Meter.');
  assert.equal(cue(70000,330), undefined);
});
