import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { registerHooks } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import ts from 'typescript';
import { teamLook } from '../src/street/motion/settings.ts';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

const root = new URL('../src/', import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(root.href) && specifier.startsWith('.') && !/\.tsx?$/.test(specifier)) {
      specifier += /\/(PageFrame|BottomNav|AnimatedRunner|Runner)$/.test(specifier) ? '.tsx' : '.ts';
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(root.href) || !url.endsWith('.tsx')) return next(url, context);
    return { format:'module', shortCircuit:true, source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext, jsx:ts.JsxEmit.ReactJSX},
    }).outputText };
  },
});
const { default: Lab } = await import('../src/screens/SprintArenaLabScreen.tsx');
const { default: Marker } = await import('../src/components/ui/AnimatedRunner.tsx');
hooks.deregister();

test('the lab shows the active profile in exactly one lane, including local guest looks', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{getItem:key=>storage.get(key) ?? null} });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const key = id => 'runnit:street:v1:' + JSON.stringify([id, 'runner']);
  const render = userId => renderToStaticMarkup(h(StaticRouter, {location:'/sprint-lab'}, h(Lab, {userId})));
  storage.set(key('private-lab-owner'), JSON.stringify(teamLook(1,false)));
  storage.set(key(null), JSON.stringify(teamLook(0,false)));
  for (const [id, name] of [['private-lab-owner', 'zoe'], [undefined, 'zak']]) {
    const html = render(id);
    const rival = html.indexOf('aria-label="RIVAL · SIM:');
    assert.ok(rival > 0);
    assert.deepEqual(html.match(/\/street\/athletes\/\w+-portrait\.webp/g), ['/street/athletes/' + name + '-portrait.webp']);
    assert.match(html.slice(0, rival), /data-view="portrait"/);
    assert.doesNotMatch(html.slice(rival), /data-view="portrait"/);
    assert.doesNotMatch(html, /private-lab-owner|runnit-sprint-(?:arm|leg)|🏃/);
  }
  // A customized owner must not inherit the guest portrait or the team defaults.
  const look = { ...teamLook(1,false), top:8, legs:7 };
  const portrait = 'data:image/webp;base64,AAAA';
  storage.set(key('private-lab-owner'), JSON.stringify(look));
  const art = 'runnit:street:v1:' + JSON.stringify(['private-lab-owner','runnerArt']);
  storage.set(art, JSON.stringify({look,portrait}));
  assert.ok(!render('private-lab-owner').includes(portrait), 'Do not accept a pre-RCB2 portrait of the same outfit');
  storage.set(art, JSON.stringify({rig:'rcb2',look,portrait}));
  const custom = render('private-lab-owner');
  assert.equal(custom.split(portrait).length, 2);
  assert.doesNotMatch(custom, /\/street\/athletes\//);
  assert.ok(!render().includes(portrait));
  storage.set(key('private-lab-owner'), '{');
  const unavailable = render('private-lab-owner');
  assert.match(unavailable, /data-unavailable="true"/);
  assert.doesNotMatch(unavailable, /\/street\/athletes\//);
});

test('a simulated rival never mounts a portrait, even with an owner passed by mistake', () => {
  const rival = renderToStaticMarkup(h(Marker, { moving:true, rival:true, userId:'private-lab-owner' }));
  assert.match(rival, /aria-hidden="true"/);
  assert.match(rival, /chevrons-right/);
  assert.doesNotMatch(rival, /data-view=|private-lab-owner|<image/);
});

test('motion-safe highlights stop separately at each simulated finish', () => {
  const screen = read('src/screens/SprintArenaLabScreen.tsx');
  assert.ok(screen.includes('moving={isRunning && !race.youFinished}'));
  assert.ok(screen.includes('moving={isRunning && !race.rivalFinished}'));
  assert.match(screen, /motion-reduce:transition-none/);
  for (const rival of [false,true]) {
    assert.match(renderToStaticMarkup(h(Marker, {moving:true,rival})), /motion-safe:animate-pulse/);
    assert.doesNotMatch(renderToStaticMarkup(h(Marker, {moving:false,rival})), /animate-pulse/);
  }
});

test('ZIEL is outside the clipped race track, independent of the runner and checkered stripe', () => {
  const screen = read('src/screens/SprintArenaLabScreen.tsx');
  // This footer comes AFTER the lane closes and before its progress bar.
  assert.match(screen, /<AnimatedRunner moving=\{moving\} rival=\{rival\}[^>]*\/>\s*<\/span>\s*<\/div>\s*<div className="flex items-center justify-between/);
  assert.match(screen, /px-2 py-1 text-emerald-200">ZIEL<\/span>/);
  assert.match(screen, /backgroundImage: 'repeating-linear-gradient\(180deg/);
  assert.doesNotMatch(screen, /absolute bottom-1 right-2[^\n]*>ZIEL<\/span>/);
});

test('new preview animations stay isolated from measured races and backend', () => {
  const runner = read('src/components/ui/AnimatedRunner.tsx');
  const screen = read('src/screens/SprintArenaLabScreen.tsx');
  for (const prohibited of ['navigator.geolocation', 'devicemotion', 'supabase.from(', 'submitDuelResult(', 'createDuel(']) {
    assert.equal((runner + screen).includes(prohibited), false, prohibited);
  }
});
