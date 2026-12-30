import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import ts from 'typescript';
import { accountSprintProfile } from '../src/lib/accountSprintProfile.ts';

// Exercise HomeView, AccountProfile, ProfileView and FormGraph with the real history
// projection. No WebGL, transport, demo profile, or global browser state.
const root = new URL('../src/', import.meta.url);
const historyURL = new URL('hooks/useRunnerHistory.ts',root).href;
const hooks = registerHooks({
  resolve(specifier,context,next) {
    // Only the shared Home module also declares a preview wrapper.
    if (context.parentURL===new URL('street/ui/Home.tsx',root).href && specifier==='../api')
      return {url:'mock:home-preview',shortCircuit:true};
    if (context.parentURL?.startsWith(root.href) && specifier.startsWith('.') && !/\.(css|tsx?)$/.test(specifier)) {
      specifier += /\/(ProfileView|Home|Runner|Mascot|Award|FormGraph|shared|RankingUI)$/.test(specifier) ? '.tsx' : '.ts';
    }
    return next(specifier,context);
  },
  load(url,context,next) {
    if (url==='mock:home-preview') return {format:'module',source:'export function api(){throw Error("Unexpected preview request")}',shortCircuit:true};
    if (!url.startsWith(root.href)) return next(url,context);
    const module = source=>({format:'module',source,shortCircuit:true});
    if (url===historyURL) return module('let history; export function set(data){history=data} export function useRunnerHistory(){return history}');
    if (url.endsWith('street/motion/Runner.tsx')) return module('export default function Runner(){return null}');
    if (url.endsWith('street/social/shared.tsx')) return module(`
      export function profilePath(){throw Error("Account must use private DNA")}
      export const Badge=profilePath, noticeTime=profilePath,
        eventPath=profilePath, planTime=profilePath;
    `);
    if (url.endsWith('street/api.ts')) throw Error('Unexpected isolated client in account profile');
    if (url.endsWith('.css')) return module('');
    if (url.endsWith('.tsx')) return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText);
    return next(url,context);
  },
});
const {default:Screen} = await import('../src/screens/AccountProfile.tsx');
const {HomeView} = await import('../src/street/ui/Home.tsx');
const {ProfileView} = await import('../src/street/ui/ProfileView.tsx');
const {set} = await import(historyURL);
hooks.deregister();

const now = new Date('2026-03-10T12:00Z');
const solo = (days,elapsed_ms,target_distance_m,max_speed_mps=null)=>({
  id:'private-run-'+days,created_at:new Date(+now-days*86400000).toISOString(),
  target_distance_m,elapsed_ms,run_state:'finished',max_speed_mps,
});
function render(ghostSessions,races=[]){
  set({now,races,ghostSessions});
  return renderToStaticMarkup(h(StaticRouter,{location:'/profile'},h(Screen,{name:'Pilot',userId:'owner'})));
}
test('Home bell and tile distinguish requests, messages, appointments and mixed alerts',()=>{
  function links(accountAlerts,props={}){
    const html=renderToStaticMarkup(h(StaticRouter,{location:'/home?distance=50'},
      h(HomeView,{account:true,userId:'owner',accountAlerts,...props})));
    const anchors=html.match(/<a [^>]+>.*?<\/a>/gs);
    const href=link=>link.match(/href="([^"]+)"/)[1].replaceAll('&amp;','&');
    const bell=anchors.find(link=>link.includes('Meldung'));
    const tile=anchors.find(link=>link.includes('sr-rivals'));
    return {bell:href(bell),label:bell.match(/aria-label="([^"]+)"/)[1],
      tile:href(tile),caption:tile.match(/<p>([^<]+)/)[1],
      crew:href(anchors.find(link=>/Crew finden|Registrieren/.test(link)))};
  }
  for(const [requests,unread,plans,target,caption] of [
    [1,0,0,'/rivals?tab=contacts&filter=requests','Zu Anfragen'],
    [0,2,0,'/rivals?tab=contacts&open=inbox','Zur Chat-Lobby'],
    [0,0,3,'/rivals?tab=calendar','Zu Terminen'],
    [0,1,1,'/rivals','Zur Übersicht'],[1,0,1,'/rivals','Zur Übersicht'],
    [1,1,0,'/rivals','Zur Übersicht'],[1,2,1,'/rivals','Zur Übersicht'],
  ]){
    const total=requests+unread+plans;
    assert.deepEqual(links({requests,unread,plans}),{bell:target,tile:target,caption,
      label:total===1?'1 neue Meldung':total+' neue Meldungen',crew:'/rivals?tab=crew'});
  }
  const empty={bell:'/rivals',label:'Meldungen',tile:'/rivals?tab=calendar',caption:'Duell planen',crew:'/rivals?tab=crew'};
  assert.deepEqual(links(),empty);
  assert.deepEqual(links({requests:0,unread:0,plans:0}),empty);
  const stale={requests:0,unread:2,plans:0};
  assert.deepEqual(links(stale,{sessionSignal:AbortSignal.abort()}),empty);
  assert.deepEqual(links(stale,{userId:undefined}),{...empty,tile:'/rivals',caption:'Anmelden',crew:'/register'});
});

test('Home follows the selected distance, the profile follows the latest active finish',()=>{
  const duel = {id:'old',completed:true,outcome:'won',distanceM:75,timeMs:12340,occurredAt:solo(1).created_at};
  const races=[duel,{...duel,id:'loss',distanceM:50,timeMs:7100,outcome:'lost'},
    {...duel,id:'win',distanceM:100,timeMs:13200}];
  const training=[solo(0,8100,60)];
  const profile=accountSprintProfile(races,training,+now);
  const home=distance=>renderToStaticMarkup(h(StaticRouter,{location:'/home?distance='+distance},
    h(HomeView,{userId:'owner',account:true,snapshot:{profile}})));
  assert.match(home(50),/1v1-Siege 0\/1/);
  assert.doesNotMatch(home(60),/1v1-Siege|gewonnen/);
  assert.match(home(100),/1v1-Siege 1\/1/);
  const html=render(training,races);
  assert.match(html,/1v1-Siege.*über 60 m<\/span><\/dt><dd>Offen<\/dd>/);
  assert.doesNotMatch(html,/2 \/ 3/);
  const withDuel=render(training,[...races,{...duel,id:'sixty',distanceM:60,timeMs:8200}]);
  assert.match(withDuel,/1v1-Siege.*über 60 m<\/span><\/dt><dd>1 \/ 1<\/dd>/);
  const archiveOnly=render([],[duel]);
  assert.equal(archiveOnly,render([]));
  assert.match(archiveOnly,/mode=solo&amp;distance=100/);
  assert.doesNotMatch(archiveOnly,/1v1-Siege|distance=75/);
});
test('a legacy interrupted time stays in the account but earns no new flag or cup day',()=>{
  const profile=accountSprintProfile([], [{...solo(0,8300,60),interrupted:true}],+now);
  const html=renderToStaticMarkup(h(StaticRouter,{location:'/home?distance=60'},
    h(HomeView,{userId:'owner',account:true,snapshot:{profile,nowMs:+now}})));
  assert.doesNotMatch(html,/data-finished/);
  assert.ok(html.includes('Monatspokal </span>0/3'));
});
test('Home offers the selected guest demo or the matching private month cup, never both',()=>{
  const profile=accountSprintProfile([], [solo(0,8300,60),solo(1,7682,50),solo(2,7600,50)],+now);
  const snapshot={profile,nowMs:+now};
  const home=(distance,props)=>renderToStaticMarkup(h(StaticRouter,{location:'/home?distance='+distance},
    h(HomeView,{account:true,snapshot,...props})));
  for(const [distance,count] of [[50,2],[60,1],[100,0]]){
    const guest=home(distance,{});
    assert.ok(guest.includes('href="/demo?distance='+distance+'&amp;view=stadium"'));
    assert.doesNotMatch(guest,/Monatspokal|data-finished|8,30 s|7,60 s/);
    const privateView=home(distance,{userId:'owner'});
    assert.ok(privateView.includes('href="/dna?distance='+distance+'"'));
    assert.ok(privateView.includes('Monatspokal </span>'+count+'/3'));
    assert.doesNotMatch(privateView,/Stadion-Demo/);
    for (const props of [{snapshot:undefined},{failed:true},{sessionSignal:AbortSignal.abort()}]){
      assert.doesNotMatch(home(distance,{userId:'owner',...props}),/Monatspokal|data-finished/);
    }
  }
});
test('Home reserves Bestzeit for a measured time at the selected distance',()=>{
  function tile(distance,props){
    const html=renderToStaticMarkup(h(StaticRouter,{location:'/home?distance='+distance},
      h(HomeView,{account:true,...props})));
    return html.match(/<a [^>]*\bsr-records\b[^>]*>.*?<\/a>/s)[0];
  }
  for(const distance of [50,60,100]){
    const snapshot={profile:accountSprintProfile([],[solo(0,8120,distance)],+now)};
    const measured=tile(distance,{userId:'owner',snapshot});
    assert.match(measured,/Bestzeit<\/h2><strong data-record="true">8,12 s<\/strong>/);
    assert.ok(measured.includes('<p>'+distance+' m · Sprint</p>'));
    for(const props of [{},{snapshot},{failed:true}]){
      const other=distance===50?100:50;
      const history=tile(other,{userId:'owner',...props});
      assert.ok(history.includes('href="/stats?distance='+other+'"'));
      assert.match(history,/Deine Läufe<\/h2><strong data-record="false">/);
      assert.ok(history.includes(other+' m</strong><p>Zum Verlauf'));
      assert.doesNotMatch(history,/Bestzeit|8,12 s/);
    }
    const guest=tile(distance,{});
    assert.ok(guest.includes('href="/leaderboard?tab=records&amp;distance='+distance+'"'));
    assert.match(guest,/Rekorde<\/h2>.*Zur Rangliste/);
  }
});
test('an archive-only runner keeps the Home choice until a current finish exists',async()=>{
  const {rememberSprint}=await import('../src/street/ui/sprintSelection.ts');
  try {
    for(const choice of [60,50,100]){
      rememberSprint('distance='+choice+'&mode=ghost');
      assert.ok(render([solo(1,11111,75)]).includes('/races?mode=solo&amp;distance='+choice+'"'));
      assert.match(render([solo(1,8000,60)]),/Bestzeit · 60 m/);
    }
    rememberSprint('distance=75');
    assert.match(render([]),/mode=solo&amp;distance=100/);
  } finally {rememberSprint('');}
});
for(const distance of [50,60,100]){
  test('profile links, measured top speed and 28-day form use the same '+distance+' m finishes',()=>{
    const html=render([solo(1,8123,distance,9),solo(2,8413,distance,8),
      solo(0,12340,75,12),solo(3,6910,distance===50?60:50,11),solo(29,8010,distance)]);
    for(const text of ['Bestzeit · '+distance+' m','8,01 s','32,4','Form · '+distance+' m',
      '2 Läufe · 28 Tage','0,29 s schneller','8,12 s','8,41 s']){
      assert.ok(html.includes(text),text);
    }
    assert.equal(html.split('href="/dna?distance='+distance+'&amp;tab=form"').length-1,2);
    assert.doesNotMatch(html,/distance=75|75 m|12,34 s|Archiv|private-run-|39,6|43,2|Noch keine Zeit/);
  });
}
test('a 951 archive by itself never directs a runner to a retired sprint',()=>{
  const html=render([solo(0,12340,75,12)]);
  assert.equal(html,render([]));
  assert.match(html,/href="\/races\?mode=solo&amp;distance=100"/);
  assert.doesNotMatch(html,/distance=75|75 m|Archiv|12,34 s|Letzte Rennen/);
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

test('mixed snapshots keep a free route and active sprint in the two recent slots',()=>{
  const retired={id:'retired',distance:75,ms:12340,mode:'duel'};
  const route={id:'route',distance:321,ms:64100,mode:'route'};
  const sprint={id:'current',distance:60,ms:8130,mode:'ghost'};
  const data={...accountSprintProfile([],[],+now),distance:60,recent:[retired,route,sprint]};
  const html=renderToStaticMarkup(h(StaticRouter,{location:'/profile'},h(ProfileView,{account:true,name:'Pilot',userId:'owner',data})));
  assert.match(html,/321 m <small>Route/);
  assert.match(html,/60 m <small>Training/);
  assert.doesNotMatch(html,/75 m|12,34 s|distance=75/);
});
