import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {browseRankingRegion,emptyRegionSelection,rankingQuery} from '../src/lib/leaderboardRegion.ts';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('Leaderboard shares the Street Rankings shell and navigation, without generic PageFrame', () => {
  const s=read('src/screens/LeaderboardScreen.tsx');assert.match(s,/<Screen title="Street Rankings"/);assert.match(s,/record-board/);assert.doesNotMatch(s,/<BottomNav|runnit-legends|arena-screen/);assert.doesNotMatch(s,/<PageFrame/);
});

test('Leaderboard removes all fictional names, levels and fantasy points', () => {
  const s=read('src/screens/LeaderboardScreen.tsx');assert.doesNotMatch(s,/SpeedKaze|NightRunner|AeroFox|RunHikari|showcase|Demo-Punkte|Demo-Level/);assert.match(s,/list_beta_duel_leaderboard/);
});

test('Leaderboard uses meaningful wins and independent distance rankings', () => {
  const s=read('src/screens/LeaderboardScreen.tsx');for(const x of ['Rivalen','Wertung','Rekorde','SPRINT_DISTANCES.map'])assert.ok(s.includes(x),x);assert.match(s,/role="tablist"/);assert.match(s,/aria-selected/);assert.doesNotMatch(s,/friends|Freunde|FRIENDS/);
});

test('avatar art and skyline are local static assets, no remote profile data or photo permissions', () => {
  const avatar = read('src/components/leaderboard/ArcadeAvatar.tsx');
  const screen = read('src/screens/LeaderboardScreen.tsx');
  const css = read('src/styles/leaderboardArcade.css');
  for (const variant of ['speed','night','aero','player','hikari']) {
    assert.match(avatar, new RegExp('\\b' + variant + ':'));
  }
  assert.match(avatar, /viewBox="0 0 88 88"/);
  assert.match(css, /background:url\('\/runnit-ranking-city\.svg'\)/);
  assert.doesNotMatch(avatar, /fetch\(|https?:\/\//);
  assert.doesNotMatch(screen, /Date\.now\(\)|Math\.random\(\)/);
});

test('Leaderboard and Stats reuse the five-slot navigation dock', () => {
  const app=read('src/App.tsx')
  for(const route of ['stats','leaderboard']){
    const block=app.split('<Route path="/'+route+'"')[1].split('<Route path=')[0]
    assert.equal((block.match(/<Nav /g)||[]).length,1)
    assert.match(block,/ account\s*\/>/)
  }
  for(const page of ['LeaderboardScreen','StatsScreen','ProfileScreen'])assert.doesNotMatch(read('src/screens/'+page+'.tsx'),/<BottomNav/)
  assert.match(read('src/screens/DashboardScreen.tsx'),/<BottomNav/)
});

test('guests can browse only opted-in public results without an account', () => {
  const page=read('src/screens/LeaderboardScreen.tsx');
  const sql=read('supabase/migrations/20261118092642_runnit_public_opt_in_beta_ranking_20261118.sql');
  assert.match(page,/list_beta_duel_leaderboard/);
  assert.doesNotMatch(page,/if \(!userId\) \{[^\n]*return;/);
  assert.match(sql,/u\.leaderboard_opt_in IS TRUE/);
  assert.match(sql,/TO authenticated, anon/);
});

test('three live competition tabs retain the five-slot dock without an internal Arena route', () => {
  const css=read('src/styles/accountRankings.css');
  const screen=read('src/screens/LeaderboardScreen.tsx');
  const app=read('src/App.tsx');
  assert.match(screen,/Rivalen/);assert.match(screen,/Wertung/);assert.match(screen,/Rekorde/);
  assert.match(screen,/list_beta_runnit_records/);assert.match(screen,/summarizeRivals/);
  assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(screen,/aria-selected/);assert.doesNotMatch(screen,/<BottomNav/);
  assert.doesNotMatch(screen,/>ARENA</);
  assert.match(app,/displayName=\{auth.user\?\.displayName\}/);
});

 test('regional browsing is feature-gated and does not modify membership or Rivals', () => {
  const s=read('src/screens/LeaderboardScreen.tsx');
  assert.match(s,/VITE_BETA_REGIONS_ENABLED === 'true'/);
  assert.match(s,/regionsEnabled&&\(tab==='records'\|\|\(tab==='ladder'&&eloEnabled\)\)/);
  assert.match(s,/list_beta_runnit_regional_elo/);
  assert.match(s,/list_beta_runnit_regional_records/);
  assert.match(s,/regional\?query:null/);
  assert.match(s,/if\(regional&&!regionArgs\)/);
  assert.doesNotMatch(s,/runner_ranking_regions|confirmRankingMembership|\.upsert\(/);
 });

 test('automatic region detection requires opt-in, granted permission and no manual region',()=>{
 const s=read('src/screens/LeaderboardScreen.tsx');
 assert.match(s,/!regional\|\|!autoRegion\|\|scope==='global'\|\|regionState\.browsing/);
 assert.match(s,/permission\.state!=='granted'/);
 assert.match(s,/if\(!enabled&&autoPending\.current\)regionPending\.current\?\.abort\(\)/);
 assert.match(s,/detectRankingRegion\(automatic\?prev:returnToCurrentRegion\(prev\),hit\.region\)/);
 assert.match(s,/void locateRegion\(true\)/);
 });

test('regional lookup reports missing permission without automatic browser prompt and preserves country scope',()=>{
 const s=read('src/screens/LeaderboardScreen.tsx');
 assert.match(s,/navigator\.permissions\?\.query/);
 assert.match(s,/!permission\|\|permission\.state!=='granted'/);
 assert.match(s,/setAutoNeedsPermission\(true\)/);
 assert.match(s,/setScope\(previous=>previous==='city'&&!hit\.region\.cityId\?'country':previous\)/);
 assert.match(s,/if\(!automatic\)\{setRegionOpen\(false\);setRegionHits\(\[\]\);\}/);
});
test('navigation retires pending region requests and native Escape closes the filter with focus restored',()=>{
 const s=read('src/screens/LeaderboardScreen.tsx');
 assert.match(s,/\[location\.key,tab\]/);
 assert.match(s,/if\(regionPending\.current\)\{if\(autoPending\.current\)autoAttempted\.current=false;regionPending\.current\.abort\(\);\}/);
 assert.match(s,/onCancel=\{event=>\{event.preventDefault\(\);closeOptions\(\);\}\}/);
 assert.match(s,/aria-label="Schließen" onClick=\{closeOptions\}/);
 const handlers=s.slice(s.indexOf(' const closeRegion=useCallback'),s.indexOf(' useEffect(',s.indexOf(' const closeOptions=')));
 const create=new Function('useCallback','autoPending','regionPending','setRegionOpen','setRegionHits','setRegionMessage',
   'regional','query','setScope','previousScope','optionsDialog','optionsButton',handlers+'\nreturn closeOptions;');
 for(const query of [null,{scope:'city'}]){
   const controller=new AbortController(),events=[];
   const close=create(fn=>fn,{current:false},{current:controller},()=>{},()=>{},()=>{},
     true,query,scope=>events.push(scope),{current:'global'},
     {current:{close:()=>events.push('close')}},{current:{focus:options=>events.push(options)}});
   close();
   assert.ok(controller.signal.aborted);
   assert.deepEqual(events,[...query?[]:['global'],'close',{preventScroll:true}]);
 }
});

test('cancelling an incomplete city change keeps the country just chosen in the same records dialog',()=>{
 const s=read('src/screens/LeaderboardScreen.tsx');
 const click=s.split('aria-pressed={scope===item} onClick={()=>{')[1].split('}}>')[0];
 const close=s.slice(s.indexOf(' const closeOptions='),s.indexOf(' useEffect(',s.indexOf(' const closeOptions=')));
 const change=new Function('item','scope','query','previousScope','regionState','rankingQuery','setScope',
   'autoPending','autoAttempted','regionPending','setRegionOpen','setRegionHits','setRegionMessage',click);
 const cancel=new Function('query','previousScope','setScope','closeRegion','optionsDialog','optionsButton',
   'const regional=true;'+close+'\ncloseOptions();');
 const previous={current:'city'},noop=()=>{};
 let scope='city',state=browseRankingRegion(emptyRegionSelection,{
   countryCode:'DE',countryName:'Deutschland',cityId:'osm:N:1',cityName:'Berlin',
 });
 const choose=item=>change(item,scope,rankingQuery(state,scope),previous,state,rankingQuery,
   value=>{scope=value;},{},{},{},noop,noop,noop);
 choose('country');
 state=browseRankingRegion(state,{countryCode:'FR',countryName:'Frankreich',cityId:null,cityName:null});
 choose('city');
 assert.equal(rankingQuery(state,scope),null);
 cancel(rankingQuery(state,scope),previous,value=>{scope=value;},noop,{},{});
 assert.deepEqual(rankingQuery(state,scope),{scope:'country',countryCode:'FR'});
});

test('one top-layer filter keeps category, distance and region out of the results panel',()=>{
 const s=read('src/screens/LeaderboardScreen.tsx');
 const css=read('src/styles/recordOptions.css');
 const dialog=s.slice(s.indexOf('createPortal(<dialog'),s.indexOf('</dialog>'));
 assert.match(s,/optionsDialog.current\?\.showModal\(\)/);
 assert.match(s,/aria-haspopup="dialog" aria-label=\{filterName\}/);
 assert.match(s,/,document\.body\)\}/);
 assert.match(dialog,/tab==='records'&&!legacyTotals&&<label className="record-picker"/);
 assert.match(dialog,/tab==='records'&&metric==='times'&&<div[^>]*aria-label="Renndistanz"/);
 assert.match(dialog,/\{regionControls\}/);
 assert.doesNotMatch(s.slice(s.indexOf('<div ref={contentRef}')),/record-picker|Renndistanz|\{regionControls\}/);
 assert.match(css,/dialog\.record-options\s*\{[^}]*overflow-y:auto;[^}]*overscroll-behavior:contain;/);
 assert.match(css,/\.soc-caption \.record-filter\s*\{[^}]*min-height:44px;/);
 assert.match(s,/autoRegion\?'city':'global'/);
 assert.match(s,/closeComparison=\{\(\)=>setSelected\(undefined\)\}/);
 assert.match(s,/if\(!hit\)\{if\(automatic\)setAutoNeedsPermission\(true\)/);
});


test('Legends region permission and GPS deadlines release only their own request without transmitting retired fixes',async()=>{
 const {withRequestDeadline}=await import('../src/lib/requestDeadline.ts');
 const s=read('src/screens/LeaderboardScreen.tsx');
 const start=s.indexOf(' const locateRegion=useCallback');
 const end=s.indexOf(' useEffect(',start);
 assert.ok(start>=0&&end>start);
 const body=s.slice(start,end).replace('new Promise<GeolocationPosition>','new Promise');
 const mountStart=s.lastIndexOf(' useEffect(',start);
 const mount=new Function('useEffect','regionPending','regionActive','sessionSignal','return '+s.slice(mountStart,start).trim());
 const create=new Function('useCallback','regionPending','autoPending','regionActive','navigator','geocoder','setRegionBusy','setRegionMessage','setAutoNeedsPermission','setRegionState','setScope','setRegionOpen','setRegionHits','detectRankingRegion','returnToCurrentRegion','withRequestDeadline',body+'\nreturn locateRegion;');
 for(const scenario of ['permission-timeout','permission-denied','permission-missing','permission-retired','gps-timeout','gps-retired','gps-logout','manual-timeout','manual-success','automatic-success','superseded']){
  const pending={current:null},auto={current:false},active={current:true};
  const calls=[],updates=[];let releasePermission,releaseGps,started;
  const waiting=new Promise(resolve=>{started=resolve;});
  const automatic=!scenario.startsWith('manual');
  const permissionStalls=['permission-timeout','permission-retired'].includes(scenario);
  const position={coords:{latitude:48,longitude:9}};
  const navigator={permissions:scenario==='permission-missing'?undefined:{query:args=>{
   calls.push(['permission',args]);if(permissionStalls)return new Promise(resolve=>{releasePermission=resolve;started();});
   return Promise.resolve({state:scenario==='permission-denied'?'denied':'granted'});
  }},geolocation:{getCurrentPosition:(resolve,reject,opts)=>{
   calls.push(['gps',opts]);releaseGps=resolve;started();
   if(scenario.endsWith('success'))resolve(position);
  }}};
  const region={countryCode:'DE',countryName:'Deutschland',cityId:null,cityName:null};
  const set=name=>value=>updates.push([name,typeof value==='function'?value('city'):value]);
  const bounded=(fn,ms,parent)=>{assert.equal(ms,15000);assert.equal(parent,pending.current.signal);return withRequestDeadline(fn,10,parent);};
  const locate=create(fn=>fn,pending,auto,active,navigator,{locate:async(lat,lng,signal)=>{calls.push(['geocoder',lat,lng,signal.aborted]);return {region};}},set('busy'),set('message'),set('permission'),set('region'),set('scope'),set('open'),set('hits'),(_,r)=>r,p=>p,bounded);
  const login=new AbortController();
  const close=mount(fn=>fn(),pending,active,login.signal);
  const result=locate(automatic);
  let successor;
  if(['permission-retired','gps-retired','superseded'].includes(scenario)){
   await waiting;pending.current.abort();
   if(scenario==='superseded'){successor=new AbortController();pending.current=successor;auto.current=false;}
  }
  if(scenario==='gps-logout'){
   await waiting;
   const request=pending.current;
   login.abort();
   assert.equal(request.signal.aborted,true);
   assert.equal(active.current,false);
  }
  await result;
  assert.equal(pending.current,successor??null);
  if(successor||scenario==='gps-logout')assert.equal(updates.some(v=>v[0]==='busy'&&v[1]===false),false);
  else assert.deepEqual(updates.at(-1),['busy',false]);
  const success=scenario.endsWith('success');
  assert.equal(calls.filter(v=>v[0]==='geocoder').length,success?1:0);
  assert.equal(calls.filter(v=>v[0]==='gps').length,scenario.startsWith('permission-')?0:1);
  if(!automatic)assert.equal(calls.some(v=>v[0]==='permission'),false);
  if(success)assert.deepEqual(calls.at(-1),['geocoder',48,9,false]);
  if(['permission-timeout','permission-denied','permission-missing','gps-timeout'].includes(scenario))assert.ok(updates.some(v=>v[0]==='permission'&&v[1]===true));
  const snapshot=JSON.stringify(updates),count=calls.length;
  releasePermission?.({state:'granted'});releaseGps?.(position);
  await Promise.resolve();await Promise.resolve();
  if(scenario==='gps-logout')await locate(true);
  assert.equal(calls.length,count);assert.equal(JSON.stringify(updates),snapshot);
  close();
 }
 assert.match(s,/withRequestDeadline\(\(\)=>Promise.resolve\(navigator.permissions\?\.query\(\{name:'geolocation'\}\)\),15000,controller.signal\)/);
 assert.match(s,/getCurrentPosition\(resolve,reject,\{enableHighAccuracy:false,timeout:10000,maximumAge:60000\}\)\),15000,controller.signal\)/);
});
