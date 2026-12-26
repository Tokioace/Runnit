import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import ts from 'typescript';
import { privacyReturn, rankingPrivacy, dnaTabs } from '../src/lib/rankingPrivacy.ts';
import { writePref } from '../src/street/motion/settings.ts';

// Render the product screen, graph, radar, awards and account derivation.
// Only the network and the browser-only portrait are absent in this harness.
const root = new URL('../src/', import.meta.url);
const historyURL = new URL('hooks/useRunnerHistory.ts',root).href;
const hooks = registerHooks({
  resolve(specifier,context,next) {
    if (context.parentURL?.startsWith(root.href) && specifier.startsWith('.') && !/\.(css|tsx?)$/.test(specifier)) {
      specifier += /\/(Award|Runner|FormGraph|DnaRadar|RankingUI|shared)$/.test(specifier) ? '.tsx' : '.ts';
    }
    return next(specifier,context);
  },
  load(url,context,next) {
    if (!url.startsWith(root.href)) return next(url,context);
    const module = source=>({format:'module',source,shortCircuit:true});
    if (url===historyURL) return module('let history; export function set(data){history=data} export function useRunnerHistory(){return history}');
    if (url.endsWith('street/motion/Runner.tsx')) return module('export default function Runner(){return null}');
    if (url.endsWith('street/api.ts')) throw new Error('Isolated client imported into account DNA');
    if (url.endsWith('.css')) return module('');
    if (url.endsWith('.tsx')) return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText);
    return next(url,context);
  },
});
const {default:Screen} = await import('../src/screens/AccountDNA.tsx');
const {set} = await import(historyURL);
hooks.deregister();

const now = new Date('2026-03-10T12:00Z');
const stamp = days=>new Date(+now-days*86400000).toISOString();
const solo = (id,days,ms,distance=100,speed=null)=>({
  id,created_at:stamp(days),target_distance_m:distance,elapsed_ms:ms,run_state:'finished',max_speed_mps:speed,
});
const duel = {id:'one',occurredAt:stamp(1),distanceM:100,timeMs:12400,completed:true,outcome:'won',maxAccelMps2:4.2};
function render(query='',history={},props={}) {
  set({now,races:[],ghostSessions:[],...history});
  return renderToStaticMarkup(h(StaticRouter,{location:'/dna?'+query},h(Screen,{name:'Testpilot',userId:'owner',...props})));
}

test('Private month cup reflects the loaded sprint distance and links only to planning or history',()=>{
  const ghostSessions = [solo('first',2,11987),solo('second',0,11750)];
  const html = render('distance=100',{races:[duel],ghostSessions});
  assert.match(html,/Monatspokal/);
  assert.match(html,/3 von 3 Tagen/);
  assert.match(html,/Monatsbestzeit<\/b> 11,75 s/);
  assert.match(html,/href="\/stats\?distance=100"[^>]*>Meine Läufe · 100 m/);
  assert.equal((html.match(/data-lit="true"/g)||[]).length,3);
  const other = render('distance=50',{ghostSessions});
  assert.match(other,/0 von 3 Tagen/);
  assert.match(other,/href="\/races\?distance=50&amp;mode=solo"/);
  assert.doesNotMatch(other,/11,75 s|Monatsbestzeit/);
  const pause = render('distance=100',{ghostSessions});
  assert.match(pause,/2 von 3 Tagen/);
  assert.match(pause,/Pause/);
  assert.doesNotMatch(pause,/mode=solo/);
  for (const [history, props] of [[{loading:true},{}],[{error:'Offline'},{}],[{},{sessionSignal:AbortSignal.abort()}]]) {
    assert.doesNotMatch(render('distance=100',{ghostSessions,...history},props),/Monatspokal|11,75 s/);
  }
});

test('The cup keeps the sprint distance in history after a run and at the end of an empty month',()=>{
  const end = new Date(2026,2,31,12);
  for (const distance of [50,60,100]) {
    const query = 'distance='+distance;
    const afterRun = render(query,{ghostSessions:[solo('today',0,8123,distance)]});
    const empty = render(query,{now:end});
    assert.match(afterRun,/1 von 3 Tagen/);
    assert.match(empty,/0 von 3 Tagen/);
    assert.match(empty,/Am 1\. startet die nächste Runde/);
    for (const html of [afterRun,empty]) {
      assert.ok(html.includes('href="/stats?'+query+'"'));
      assert.ok(html.includes('Meine Läufe · '+distance+' m'));
      assert.doesNotMatch(html,/href="\/dna\?[^"]*tab=history"[^>]*>Meine Läufe/);
    }
  }
});

test('A local-only 60 m session cannot claim account progress for this month',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'__RUNNIT_LEGACY_951__');
  t.after(()=>original ? Object.defineProperty(globalThis,'__RUNNIT_LEGACY_951__',original) : delete globalThis.__RUNNIT_LEGACY_951__);
  Object.defineProperty(globalThis,'__RUNNIT_LEGACY_951__',{value:true,configurable:true});
  assert.doesNotMatch(render('distance=60'),/Monatspokal/);
  for (const meters of [50,100]) assert.match(render('distance='+meters),/Monatspokal/);
});

test('Account DNA compares non-overlapping 28-day periods without inventing motion or route evidence',()=>{
  const html = render('distance=100',{races:[duel],ghostSessions:[
    solo('one',0,12000,100,10),solo('two',2,12800),solo('edge',28,12700,100,7.5),
    solo('old',56,13000,100,8.5),solo('other',1,7100,60,11),solo('future',-1,5100,100,11.5),
    {...solo('cancel',1,4500,100,12.5),run_state:'aborted'},
  ]});
  for(const label of ['12,00 s','36 km/h','27 km/h','4,2 m/s²','0,33 s','100 %','Nur für dich sichtbar']) {
    assert.ok(html.includes(label),label);
  }
  assert.doesNotMatch(html,/39,6 km\/h|30,6 km\/h|41,4 km\/h|45 km\/h|freigegebene Wettkampfwerte/);
  const empty=render('distance=60',{races:[{...duel,archivedPersonal:true}]});
  assert.match(empty,/Noch keine Wertung/);
  assert.match(empty,/mode=solo&amp;distance=60/);
  assert.doesNotMatch(empty,/0 km\/h|0 m\/s²|0 %/);
});

test('Form uses ten newest selected finishes in time order and keeps millisecond differences',()=>{
  const ghostSessions = Array.from({length:11},(_,i)=>solo('g'+i,i,8000+i,60));
  ghostSessions.push(solo('edge',28,9100,60),solo('archive',0,10300,75));
  const html=render('distance=60&tab=form',{ghostSessions});
  assert.match(html,/Lauf 10 von 10/);
  assert.match(html,/8,009 s, 8,008 s, .*8,001 s, 8,000 s/);
  assert.match(html,/1 ms schneller/);
  assert.doesNotMatch(html,/8,010 s|9,100 s|10,300 s/);
  const history=render('tab=history',{ghostSessions});
  assert.doesNotMatch(history,/75 m|Archiv|10,30 s|distance=75/);
  assert.equal((history.match(/class="soc-line"/g)||[]).length,8);
});

test('DNA keeps the active sprint from Home across archive and Form without saving a new choice',async t=>{
  const {rememberSprint}=await import('../src/street/ui/sprintSelection.ts');
  t.after(()=>rememberSprint(''));
  const archive={ghostSessions:[solo('archived',0,12340,75,12)]};
  for(const distance of [50,60,100]){
    rememberSprint('distance='+distance+'&mode=ghost');
    const history=render('tab=history',archive);
    assert.doesNotMatch(history,/75 m|Archiv|12,34 s/);
    assert.match(history,/Hier erscheinen deine abgeschlossenen Läufe/);
    assert.ok(history.includes('distance='+distance+'&amp;from=dna&amp;tab=history'));
    const form=render('tab=form',archive);
    assert.ok(form.includes('aria-pressed="true">'+distance+' m</button>'));
    assert.ok(form.includes('href="/races?mode=solo&amp;distance='+distance+'"'));
    assert.doesNotMatch(form,/distance=75|75 m · Letzte|43,2 km\/h/);
    const explicit=distance===50?60:50;
    for(const [query,meters] of [['tab=form&distance='+explicit,explicit],['tab=form',distance]]){
      const empty=render(query,archive);
      assert.ok(empty.includes('<strong>'+meters+' m</strong><p>Keine Zeit in den letzten 28 Tagen.</p>'));
      assert.ok(empty.includes('href="/races?mode=solo&amp;distance='+meters+'"'));
      assert.doesNotMatch(empty,/Leistungsprofil|Bisherige Bestzeit|>Offen</);
    }
  }
  rememberSprint('distance=75');
  for(const query of ['tab=form','tab=form&distance=75']){
    const form=render(query,archive);
    assert.match(form,/mode=solo&amp;distance=100/);
    assert.doesNotMatch(form,/distance=75/);
  }
});

test('Empty Form keeps older measured peaks and duel totals without borrowing an archive value',()=>{
  const past={ghostSessions:[solo('edge',28,8350,60,9),solo('archive',1,12340,75,12)],races:[duel]};
  const html=render('tab=form&distance=60',past);
  assert.match(html,/Bisherige Bestzeit · 8,35 s/);
  assert.match(html,/32,4 km\/h/);
  assert.match(html,/Duellsiege<\/dt><dd>1\/1/);
  assert.doesNotMatch(html,/43,2 km\/h|4,2 m\/s²|>Offen<|soc-form/);
  const recent=render('tab=form&distance=100',past);
  assert.match(recent,/soc-form/);
  assert.doesNotMatch(recent,/ad-form-start|mode=solo/);
});

test('Only earned medals can be pinned, and the choice stays local to the account',t=>{
  const memory=new Map();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>previous ? Object.defineProperty(globalThis,'localStorage',previous) : delete globalThis.localStorage);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),
  }});
  assert.equal(writePref('owner','medal','first-win'),true);
  const pinned=render('tab=awards',{races:[duel]});
  assert.match(pinned,/Dein Abzeichen · FIRST WIN/);
  assert.match(pinned,/aria-label="FIRST WIN im Profil" aria-pressed="true"/);
  assert.doesNotMatch(pinned,/GHOST RUNNER im Profil/);
  assert.doesNotMatch(render('tab=awards',{races:[duel]},{userId:'other'}),/Dein Abzeichen · FIRST WIN/);
  assert.doesNotMatch(render('tab=awards'),/FIRST WIN im Profil|Dein Abzeichen · FIRST WIN/);
});

test('Account DNA hides prior measurements while loading, on failure and after sign-out',()=>{
  for (const [history,props,expected] of [
    [{loading:true},{},/Profil wird geladen/],
    [{error:'Offline'},{},/Erneut laden/],
    [{},{sessionSignal:AbortSignal.abort()},/erneut an/],
    [{},{userId:''},/erneut an/],
  ]) {
    const html=render('tab=awards',{races:[duel],...history},props);
    assert.match(html,expected);
    assert.doesNotMatch(html,/FIRST WIN|Testpilot|100 XP/);
  }
});

test('private DNA links keep exact finishes distinct and never put identities in the address',()=>{
  const ghostSessions=[solo('private-1',1,8123,60),solo('private-2',2,8124,60),solo('private-3',3,12340,75)];
  const html=render('tab=history',{ghostSessions,races:[duel]},{sessionSignal:new AbortController().signal});
  assert.match(html,/href="\/stats\?distance=60"/);
  assert.match(html,/href="\/stats\?distance=100"/);
  assert.doesNotMatch(html,/Archiv|75 m|12,34 s/);
  assert.match(html,/Training · 60 m/);
  assert.match(html,/1v1 · 100 m/);
  assert.match(html,/8,123 s/);
  assert.match(html,/8,124 s/);
  assert.equal((html.match(/class="soc-line"/g)||[]).length,3);
  assert.equal((html.match(/href="\/stats\?history=1"/g)||[]).length,4);
  assert.doesNotMatch(html,/distance=75|distance=50|private-[123]|historyTicket|personalRun/);
});

test('ranking consent returns only to a known DNA view and an active distance',()=>{
  for(const [tab] of dnaTabs)for(const distance of [50,60,100]){
    const url=rankingPrivacy(distance,tab);
    const params=new URL(url,'https://offline.invalid').searchParams;
    assert.ok(render('tab='+tab+'&distance='+distance).includes('href="'+url.replaceAll('&','&amp;')+'"'));
    assert.equal(privacyReturn(params).href,'/dna?distance='+distance+'&tab='+tab);
  }
  for(const search of ['from=dna&tab=form&distance=75','from=dna&tab=form&distance=60&distance=75',
    'from=dna&tab=history','distance=060','distance=100&distance=100']){
    assert.deepEqual(privacyReturn(new URLSearchParams(search)),{href:'/leaderboard',label:'Zur Rangliste'});
  }
  for(const search of ['from=dna&tab=//invalid&distance=60',
     'from=dna&tab=form&tab=history&distance=100',
     'from=dna&from=dna&tab=history&distance=100','next=https://example.invalid&distance=50']){
    assert.match(privacyReturn(new URLSearchParams(search)).href,/^\/leaderboard\?distance=(50|60|100)$/);
  }
});

test('retired runs cannot change any rendered DNA tab, earned medal or private link',()=>{
  const retired={ghostSessions:[solo('retired',0,12340,75,12)],races:[{...duel,distanceM:75}]};
  for (const [tab] of dnaTabs) {
    const query='distance=60&tab='+tab;
    const html=render(query,retired);
    assert.equal(html,render(query));
    assert.doesNotMatch(html,/75[ -]m|distance=75|12,34 s|43,2 km\/h|4,2 m\/s²/);
  }
});
