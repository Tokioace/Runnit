import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import ts from 'typescript';

// Exercise AccountProfile, ProfileView and FormGraph with the real history
// projection. No WebGL, transport, demo profile, or global browser state.
const root = new URL('../src/', import.meta.url);
const historyURL = new URL('hooks/useRunnerHistory.ts',root).href;
const hooks = registerHooks({
  resolve(specifier,context,next) {
    if (context.parentURL?.startsWith(root.href) && specifier.startsWith('.') && !/\.(css|tsx?)$/.test(specifier)) {
      specifier += /\/(ProfileView|Home|Runner|Mascot|Award|FormGraph|shared)$/.test(specifier) ? '.tsx' : '.ts';
    }
    return next(specifier,context);
  },
  load(url,context,next) {
    if (!url.startsWith(root.href)) return next(url,context);
    const module = source=>({format:'module',source,shortCircuit:true});
    if (url===historyURL) return module('let history; export function set(data){history=data} export function useRunnerHistory(){return history}');
    if (url.endsWith('street/motion/Runner.tsx')) return module('export default function Runner(){return null}');
    if (url.endsWith('street/ui/Home.tsx')) return module('export function Wordmark(){return null} export function Level(){return null}');
    if (url.endsWith('street/social/shared.tsx')) return module('export function profilePath(){throw Error("Account must use private DNA")}');
    if (url.endsWith('street/api.ts')) throw Error('Unexpected isolated client in account profile');
    if (url.endsWith('.tsx')) return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText);
    return next(url,context);
  },
});
const {default:Screen} = await import('../src/screens/AccountProfile.tsx');
const {set} = await import(historyURL);
hooks.deregister();

const now = new Date('2026-03-10T12:00Z');
const solo = (days,elapsed_ms,target_distance_m,max_speed_mps=null)=>({
  id:'private-run-'+days,created_at:new Date(+now-days*86400000).toISOString(),
  target_distance_m,elapsed_ms,run_state:'finished',max_speed_mps,
});
function render(ghostSessions){
  set({now,races:[],ghostSessions});
  return renderToStaticMarkup(h(StaticRouter,{location:'/profile'},h(Screen,{name:'Pilot',userId:'owner'})));
}
for(const distance of [50,60,100]){
  test('profile links, measured top speed and 28-day form use the same '+distance+' m finishes',()=>{
    const html=render([solo(1,8123,distance,9),solo(2,8413,distance,8),
      solo(0,12340,75,12),solo(3,6910,distance===50?60:50,11),solo(29,8010,distance)]);
    for(const text of ['Bestzeit · '+distance+' m','8,01 s','32,4','Form · '+distance+' m',
      '2 Läufe · 28 Tage','0,29 s schneller','Archiv · 75 m','12,34 s']){
      assert.ok(html.includes(text),text);
    }
    assert.equal(html.split('href="/dna?distance='+distance+'&amp;tab=form"').length-1,2);
    assert.doesNotMatch(html,/distance=75|private-run-|39,6|43,2|Noch keine Zeit/);
  });
}
test('a 951 archive by itself never directs a runner to a retired sprint',()=>{
  const html=render([solo(0,12340,75,12)]);
  assert.match(html,/Archiv · 75 m/);
  assert.match(html,/href="\/races\?mode=solo&amp;distance=100"/);
  assert.doesNotMatch(html,/distance=75|Form · 75|Bestzeit · 75/);
});

test('the profile pairs exact times with the millisecond margin and keeps the chart readable',()=>{
  for(const [previous,delta] of [[8124,'1 ms'],[8146,'23 ms']]){
    const html=render([solo(1,8123,60),solo(2,previous,60)]);
    const before=(previous/1000).toFixed(3).replace('.',',')+' s';
    assert.match(html,/<dd>8,123 s<\/dd>/);
    assert.ok(html.includes('<strong>'+before+'</strong>'));
    assert.ok(html.includes('Zeiten in chronologischer Reihenfolge: '+before+', 8,123 s'));
    assert.ok(html.includes(delta+' schneller'));
  }
  const mixed=render([solo(1,8123,60),solo(2,8124,50),solo(3,8146,60)]);
  assert.match(mixed,/<strong>8,12 s<\/strong>/);
  assert.doesNotMatch(mixed,/8,124 s/);
  const older=render([solo(30,8123,60),solo(31,8124,60)]);
  assert.match(older,/<strong>8,124 s<\/strong>/);
  assert.doesNotMatch(older,/Form · 60 m/);
});
