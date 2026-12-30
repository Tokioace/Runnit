import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import ts from 'typescript';
import { raceHistoryFromServer, archivedPersonalTimes } from '../src/lib/runnerHistory.ts';

// Render the actual account screen with the application history mapper.
// Replace the network hook and Supabase client. No Supabase project or browser is needed.
const root = new URL('../src/', import.meta.url);
const historyURL = new URL('hooks/useRunnerHistory.ts',root).href;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(root.href) && specifier.startsWith('.') && !specifier.endsWith('.css')) {
      if (/\/(RaceCrest|AccountContacts|AccountCalendar|AccountCrews|AccountCrewChat|AccountSocial|RankingUI|Runner|AccountChat|ChatLobby|AccountReport|AccountPlans|AccountDuelCheckIn)$/.test(specifier)) specifier += '.tsx';
      else if (!specifier.endsWith('.ts')) specifier += '.ts';
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(root.href)) return next(url, context);
    const module = source => ({format:'module',source,shortCircuit:true});
    if (url.endsWith('street/motion/Runner.tsx')) return module('export default function Runner(){return null}');
    if (url.endsWith('lib/supabaseClient.ts')) return module('export const supabase={}');
    if (url===historyURL) return module('export let history; export function set(data){history=data} export function useRunnerHistory(){return history}');
    if (url.endsWith('.css')) return module('');
    if (url.endsWith('.tsx')) return module(ts.transpileModule(readFileSync(new URL(url),'utf8'), {
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText);
    return next(url,context);
  },
});
const {default:Screen,rivalDestinations} = await import('../src/screens/AccountRivals.tsx');
const {CalendarActions,confirmedAppointment,invitationLabel} = await import('../src/screens/AccountCalendar.tsx');
const {set} = await import(historyURL);
hooks.deregister();

const now = new Date('2026-11-19T13:00:00Z');
const created_at = '2026-11-19T12:00:00Z';
function duel(id, username, distance, mine, theirs, status='completed') {
  return raceHistoryFromServer('owner',
    [{duel_id:id,user_id:'owner',time_ms:mine,created_at}],
    [{id,host_user_id:'owner',challenger_user_id:'other-id',status,target_distance_m:distance,created_at}],
    new Map([[id,[{user_id:'owner',time_ms:mine},{user_id:'other-id',time_ms:theirs,username}]]]))[0];
}
function render(races, options={}, sessionSignal) {
  set({races,now,...options});
  return renderToStaticMarkup(h(StaticRouter,{location:'/rivals'},h(Screen,{userId:'owner',sessionSignal})));
}

test('only an active balance filter supplies a public distance to records, map and new duel setup',()=>{
  for(const distance of [50,60,100]){
    assert.deepEqual(rivalDestinations(distance),{
      records:'/leaderboard?tab=records&distance='+distance,
      map:'/map?distance='+distance,
      list:'/map?view=list&distance='+distance,
    });
  }
  for(const filter of ['Alle',75,'60','60&plan=1&peer=ignored&lat=1',0]){
    assert.deepEqual(rivalDestinations(filter),{
      records:'/leaderboard?tab=records',map:'/map',list:'/map?view=list',
    });
  }
});

test('Rivals keeps close outcomes, excludes retired distances, aborted and personal archives',()=>{
  const results = [
    {...duel('retired','Retired',100,10111,10112),distanceM:75},
    duel('paired','Synth',100,9111,9112), duel('draw','Synth',60,8040,8040),
    duel('cancelled','Removed',50,6100,6120,'abandoned'),
    ...archivedPersonalTimes([{id:'archive',occurred_at:created_at,target_distance_m:50,time_ms:7033}]),
  ];
  const html = render(results);
  assert.equal(render([results[0]]),render([]));
  for (const text of ['Synth','100 m','2 Duelle · 1 Remis','9,111 s','9,112 s','Sieg · 1 ms','1 : 0','/map?view=list','href="/map"']) {
    assert.ok(html.includes(text),text);
  }
  assert.doesNotMatch(html,/Removed|Retired|other-id|7,033|6,10 s|distance=75|75 m|Archiv|10,111 s/);
});

test('Rivals hides names and stale history on anonymization, refresh, error or session retirement',()=>{
  const older = duel('one','OldName',100,9100,9112);
  const html = render([duel('two',null,60,8000,8010),older]);
  assert.match(html,/Anonym/);
  assert.doesNotMatch(html,/OldName|other-id/);
  for(const [args,expected] of [
    [[{loading:true}],/wird geladen/], [[{error:'Offline'}],/Erneut laden/],
    [[{},AbortSignal.abort()],/erneut an/],
  ]){
    const stale = render([older],...args);
    assert.match(stale,expected);
    assert.doesNotMatch(stale,/OldName|9,10 s/);
  }
  assert.match(render([{...older,occurredAt:'2026-11-20T01:00:00Z'}]),/ersten bestätigten/);
});

test('Rivals, calendar and Crew expose the hub links, contacts stays focused',()=>{
  const sessionSignal=new AbortController().signal;
  for (const tab of ['', 'contacts', 'calendar', 'crew']){
    const location=tab?'/rivals?tab='+tab:'/rivals';
    const html=renderToStaticMarkup(h(StaticRouter,{location},h(Screen,{userId:'owner',sessionSignal})));
    const nav=html.match(/<nav class="rival-nav"[^>]*>(.*?)<\/nav>/)?.[1];
    if(tab==='contacts'){
      assert.match(html,/href="\/rivals"/);
      assert.doesNotMatch(html,/rival-nav|rival-more|Chat-Lobby|Termine|Duellbilanz|Crews/);
      continue;
    }
    assert.ok(nav,location);
    for (const detail of ['request','plan']) {
      assert.equal(nav.includes('rival-'+detail+'-count'),!tab)
      assert.equal(nav.includes('aria-describedby="rival-'+detail+'s"'),!tab)
    }
    assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map(m=>m[1]),[
      '/rivals?tab=contacts&amp;open=inbox','/rivals?tab=contacts','/rivals?tab=crew','/rivals?tab=calendar',
    ]);
    assert.doesNotMatch(html,/chat-lobby-row|soc-conversation|account-chat/);
    assert.equal((nav.match(/aria-current="page"/g)??[]).length,tab?1:0);
  }
});

test('a contact deep link needs a live account session and never supplies an action or peer',()=>{
  const screen=sessionSignal=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=contacts&action=accept&peer=stranger'},
    h(Screen,{userId:'owner',sessionSignal})));
  const session=new AbortController();
  assert.match(render([],{},session.signal),/href="\/rivals\?tab=contacts"/);
  const html=screen(session.signal);
  assert.match(html,/account-contacts/);
  assert.doesNotMatch(html,/stranger|Annehmen|Bestätigen/);
  session.abort();
  assert.doesNotMatch(screen(session.signal),/account-contacts|Aktualisieren/);
});

test('a restored lobby never accepts a peer or a chat action from the URL',()=>{
  const session=new AbortController();
  const render=()=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=contacts&open=inbox&chat=1&peer=stranger'},
    h(Screen,{userId:'owner',sessionSignal:session.signal})));
  const html=render();
  assert.match(html,/chat-lobby/);
  assert.doesNotMatch(html,/stranger|account-chat|soc-conversation|textarea/);
  session.abort();
  assert.doesNotMatch(render(),/chat-lobby|account-chat/);
});

test('a rematch cannot be rehydrated from a route or another login, even for the same account',()=>{
  const session=new AbortController().signal;
  const peer={id:'rival',state:'accepted',version:'v',name:'Secret Runner'};
  const draft={userId:'owner',session,distance:100,peer,ownDuelTime:'12,063 s'};
  const renderPlan=(rematch,tab='calendar')=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab='+tab+'&plan=1'},
    h(Screen,{userId:'owner',sessionSignal:session,rematch})));
  for(const invalid of [undefined,{...draft,distance:75},{...draft,userId:'someone'},{...draft,session:new AbortController().signal},
    {...draft,peer:{...peer,state:'blocked'}},{...draft,peer:{...peer,id:'owner'}},{...draft,peer:{...peer,version:null}}]){
    const html=renderPlan(invalid);
    assert.match(html,/account-calendar/);
    assert.doesNotMatch(html,/account-plans|Secret Runner|12,063 s|Deine Zeit im Duell/);
  }
  const old=renderPlan(draft,'contacts');
  assert.match(old,/account-contacts/);
  assert.doesNotMatch(old,/account-plans|1v1 planen|Secret Runner|12,063 s|Deine Zeit im Duell/);
  const checking=renderPlan(draft);
  assert.match(checking,/account-plans/);
  assert.match(checking,/1v1 planen/);
  assert.doesNotMatch(checking,/12,063 s|Deine Zeit im Duell/);
});

test('the calendar only advertises check-in for an admitted sprint inside the actual window',t=>{
  const slot=now.getTime(),hour=3600000;
  const ready={active:true,label:'Zum Check-in'};
  const later={active:false,label:'Privat vereinbart'};
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__});
  globalThis.__RUNNIT_LEGACY_951__=true;
  assert.deepEqual(confirmedAppointment(60,slot,slot),{active:false,label:'Termin ansehen'});
  for(const distance of [50,100])assert.deepEqual(confirmedAppointment(distance,slot,slot),ready);
  globalThis.__RUNNIT_LEGACY_951__=false;
  for(const offset of [-hour+1,0,hour-1])assert.deepEqual(confirmedAppointment(60,slot,slot+offset),ready);
  for(const offset of [-hour-1,-hour,hour])assert.deepEqual(confirmedAppointment(60,slot,slot+offset),later);
});

test('incoming 60 m proposals stay readable without offering an unavailable choice',t=>{
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__});
  globalThis.__RUNNIT_LEGACY_951__=true;
  for(const count of [1,2,4])assert.equal(invitationLabel(60,true,count),'Termin ansehen');
  for(const distance of [50,100])assert.equal(invitationLabel(distance,true,1),'Zeit wählen');
  assert.equal(invitationLabel(60,false,1),'Antwort offen');
  assert.equal(invitationLabel(60,false,2),'2 Vorschläge');
  globalThis.__RUNNIT_LEGACY_951__=false;
  assert.equal(invitationLabel(60,true,1),'Zeit wählen');
  assert.equal(invitationLabel(60,true,4),'4 Vorschläge');
});

test('calendar errors prioritize a labelled retry over planning without automatic requests',()=>{
  let calls=0;
  const refresh=()=>{calls++};
  const actions=(failed,loading=false)=>({failed,loading,refresh});
  const render=props=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=calendar'},
    h(CalendarActions,props)));
  const error=render(actions(true));
  const paused=render({...actions(true),offline:true});
  assert.match(paused,/<button[^>]*class="aero-button"[^>]*disabled=""[^>]*aria-label="Offline"/);
  assert.doesNotMatch(paused,/Erneut laden/);
  assert.match(error,/<a [^>]*class="aero-button"[^>]*href="\/rivals\?tab=calendar&amp;pick=1"[^>]*>.*1v1 planen<\/a><button[^>]*class="aero-cta"[^>]*aria-label="Erneut laden"/);
  assert.match(error,/<span>Erneut laden<\/span>/);
  assert.doesNotMatch(error,/disabled|Aktualisieren/);
  assert.equal(render(actions(true,true)),error.replace('aria-label="Erneut laden"','disabled="" aria-label="Erneut laden"'));
  assert.match(render(actions(false,true)),/<button[^>]*disabled=""[^>]*aria-label="Aktualisieren"/);
  assert.match(render(actions(false)),/<a [^>]*class="aero-cta"[^>]*href="\/rivals\?tab=calendar&amp;pick=1"[^>]*>.*1v1 planen<\/a><button[^>]*class="aero-button"/);
  assert.equal(calls,0);
  CalendarActions(actions(true)).props.children[1].props.onClick();
  assert.equal(calls,1);
  const session=new AbortController();
  const picker=()=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=calendar&pick=1&peer=stranger'},
    h(Screen,{userId:'owner',sessionSignal:session.signal})));
  const pending=picker();
  assert.match(pending,/calendar-picker/);
  assert.match(pending,/Kontakte laden/);
  assert.match(pending,/href="\/rivals\?tab=calendar"/);
  assert.doesNotMatch(pending,/stranger|calendar-runner|account-plans|account-contacts/);
  session.abort();
  assert.doesNotMatch(picker(),/calendar-picker|Kontakte laden/);
});

test('a calendar URL without a live selection cannot open a plan or reveal a peer',()=>{
  const screen=sessionSignal=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=calendar&plan=1&peer=stranger'},
    h(Screen,{userId:'owner',sessionSignal})));
  const session=new AbortController();
  const html=screen(session.signal);
  assert.match(html,/account-calendar/);
  assert.match(html,/class="calendar-notice aero-glass" role="status"/);
  assert.match(html,/Termine laden/);
  assert.doesNotMatch(html,/stranger|account-plans|Check-in/);
  session.abort();
  assert.doesNotMatch(screen(session.signal),/account-calendar|Termine laden/);
});

test('crew navigation cannot replay a membership decision or select by URL',()=>{
  const render=sessionSignal=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=crew&action=accept&crew=some-id&peer=stranger'},
    h(Screen,{userId:'owner',sessionSignal})));
  const html=render(new AbortController().signal);
  assert.match(html,/account-crews/);
  assert.match(html,/Crews laden/);
  assert.doesNotMatch(html,/some-id|stranger|Bestätigen|Annehmen|Erstellen/);
  assert.doesNotMatch(render(AbortSignal.abort()),/account-crews|Crews laden/);
});

test('a crew inbox link always enters the lobby before any group can be selected',()=>{
  for(const extra of ['','&chat=1','&chat=1&crew=some-id&peer=stranger&action=accept']){
    const location='/rivals?tab=crew&open=inbox'+extra;
    const screen=sessionSignal=>renderToStaticMarkup(h(StaticRouter,{location},
      h(Screen,{userId:'owner',sessionSignal})));
    const html=screen(new AbortController().signal);
    assert.match(html,/class="[^"]*chat-lobby"/);
    assert.match(html,/href="\/rivals\?tab=contacts&amp;open=inbox"/);
    assert.doesNotMatch(html,/some-id|stranger|Annehmen|Bestätigen|account-crews|account-chat|soc-conversation|textarea/);
    assert.doesNotMatch(screen(AbortSignal.abort()),/chat-lobby|account-crews|account-chat/);
  }
});
