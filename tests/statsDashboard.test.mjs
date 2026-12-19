import {calculateActivityTotals,currentLocalWeekStart} from '../src/lib/runnerHistory.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateStatsOverview,formatStatsDistance,formatStatsTime,clampProgress,weeklyGoalDisplay} from '../src/lib/statsDashboard.ts';

const when=new Date(2026,10,19,13,0,0); // Thursday, in the viewer's local timezone
const owner={id:'duel-1',occurredAt:new Date(2026,10,17,12,0).toISOString(),distanceM:50,
 timeMs:14521,stepsCount:52,measuredDistanceM:53.5,completed:true,
 outcome:'won',opponentTimeMs:15000};
const ghost={id:'ghost-1',created_at:new Date(2026,10,19,9,0).toISOString(),target_distance_m:60,
 run_state:'finished',elapsed_ms:20000,observed_distance_m:74.8,steps_count:60,motion_permission:'granted'};
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('daily stats chart shows only finished server-recorded runs (no stopped ghost or unpaired duel)',()=>{
 const data=calculateStatsOverview(
  [owner,{...owner,id:'invalid',completed:false,outcome:'pending',measuredDistanceM:900}],
  [ghost,{...ghost,id:'stopped',run_state:'stopped',observed_distance_m:1000}],when);
 assert.deepEqual(data.days.map(d=>d.label),['MO','DI','MI','DO','FR','SA','SO']);
 assert.deepEqual(data.days.map(d=>d.sessions),[0,1,0,1,0,0,0]);
 assert.equal(data.completedDuels,1);
 assert.equal(data.ghostTrainings,1);
 assert.equal(data.soloTrainings,1);
 assert.equal(data.wins,1);
 assert.equal(data.losses,0);
 assert.equal(data.activeDaysThisWeek,2);
 assert.equal(Math.round(data.weeklyMeasuredDistanceM*10),1283);
 assert.equal(Math.round(data.totalRecordedDistanceM*10),1283);
 assert.equal(data.bestTimes[50],14521);
});
test('missing GPS readings remain unknown; track target distance is never substituted',()=>{
 const data=calculateStatsOverview([{...owner,measuredDistanceM:null}],[],when);
 assert.equal(data.weeklyMeasuredDistanceM,null);
 assert.equal(data.totalRecordedDistanceM,null);
 assert.equal(data.days[1].sessions,1);
});
test('weekly activity excludes last week and streak is based on distinct local dates',()=>{
 const lastWeek={...owner,id:'last',occurredAt:new Date(2026,10,14,8).toISOString()};
 const yesterday={...owner,id:'yesterday',occurredAt:new Date(2026,10,18,8).toISOString()};
 const data=calculateStatsOverview([owner,yesterday,lastWeek],[],when);
 assert.equal(data.currentStreak,2); // Tuesday and Wednesday; no run yet Thursday
 assert.equal(data.activeDaysThisWeek,2);
 assert.equal(data.days.reduce((a,d)=>a+d.sessions,0),2);
});
test('records and formats are honest in empty and solo-only accounts',()=>{
 const data=calculateStatsOverview([],[],when);
 assert.equal(data.completedDuels,0);
 assert.equal(data.currentStreak,0);
 assert.equal(data.weeklyMeasuredDistanceM,null);
 assert.equal(data.bestTimes[60],null);
 assert.equal(formatStatsDistance(null),'—');
 assert.equal(formatStatsDistance(50),'0,05 km');
 assert.equal(formatStatsTime(13420),'00:13,42');
 assert.equal(formatStatsTime(125678),'02:05,68');
 assert.equal(formatStatsTime(null),'—');
 assert.equal(clampProgress(-1),0);
 assert.equal(clampProgress(1.3),1);
});
test('weekly stats use the shared Street Rivals shell and dock even on the previous deep link',()=>{
 const screen=read('src/screens/StatsScreen.tsx');
 const css=read('src/styles/statsPerformance.css');
 const ledger=read('src/screens/AccountHistory.tsx');
 assert.match(ledger,/to="\/stats\?view=week"/);
 assert.match(screen,/<Screen title="Diese Woche" scene="standings" className="account-week" back="\/stats"/);
 assert.doesNotMatch(screen+ledger+css,/BottomNav|classic=1|runnit-stats|stats-v2|runnit-game-home/);
 assert.match(screen,/import '\.\.\/styles\/statsPerformance\.css'/);
 assert.match(css,/url\('\/street\/skyline-sprint\.webp'\)/);
 const art=readFileSync(new URL('../public/street/skyline-sprint.webp',import.meta.url));
 assert.equal(art.toString('ascii',0,4),'RIFF');
 assert.equal(art.toString('ascii',8,12),'WEBP');
 assert.ok(art.length>20000);
 assert.match(read('scripts/qa-account-history.mjs'),/page.goto\(origin\+'\/stats\?classic=1'\)/);
});
test('weekly trips use the authenticated history and the preference remains private',()=>{
 const screen=read('src/screens/StatsScreen.tsx');
 const goals=read('src/hooks/useStatsGoal.ts');
 const migration=read('supabase/migrations/20261119_001_runner_stats_preferences.sql');
 assert.match(screen,/useRunnerHistory\(userId,completeMode,sessionSignal\)/);
 assert.match(screen,/useStatsGoal\(userId\)/);
 assert.match(screen,/sessionSignal\?\.addEventListener\('abort',stop\)/);
 assert.match(screen,/sessionSignal\?\.removeEventListener\('abort',stop\)/);
 assert.match(screen,/if\(!userId\|\|expired\)return <Screen[\s\S]*?\/login\?next=%2Fstats[\s\S]*?return <WeeklyStats/);
 assert.match(goals,/from\('runner_stats_preferences'\)/);
 assert.match(goals,/\.upsert\(\{user_id:userId,weekly_distance_goal_m:next\}/);
 assert.match(migration,/enable row level security/i);
 assert.match(migration,/using \(user_id=\(select auth\.uid\(\)\)\)/);
});
test('week, goal and records use the normal reading order without dock overlap',()=>{
 const css=read('src/styles/statsPerformance.css');
 const screen=read('src/screens/StatsScreen.tsx');
 assert.match(screen,/id="stats-week"[\s\S]*?id="stats-form"[\s\S]*?id="stats-records"[\s\S]*?id="stats-duel"/);
 assert.match(screen,/<details className="week-goal">/);
 assert.match(screen,/Wochenziel anpassen/);
 assert.match(screen,/await goal\.save\(goalDraft\)/);
 assert.match(screen,/<details className="aero-glass week-history"/);
 assert.match(screen,/entries\.map\(e=>/);
 assert.match(css,/\.week-controls\s*\{[^}]*flex-wrap:wrap/);
 assert.match(css,/summary\s*\{[^}]*min-height:46px/);
 assert.match(css,/scroll-margin-bottom:var\(--aero-bottom\)/);
 assert.doesNotMatch(css,/\.aero-dock|\.aero-base|\.week-goal[^{}]*\{[^}]*position:absolute/);
});
test('entry transitions respect reduced motion and expose all seven server-backed day counts',()=>{
 const css=read('src/styles/statsPerformance.css');
 const screen=read('src/screens/StatsScreen.tsx');
 assert.match(screen,/data-active=\{active\}/);
 assert.match(screen,/<ActivityChart days=\{stats.days\}\/>/);
 assert.match(screen,/useEffect\(\(\)=>\{\s*setActive\(false\);\s*if\(!userId \|\| loading \|\| error\)return;\s*const frame=requestAnimationFrame\(\(\)=>setActive\(true\)\);\s*return\(\)=>cancelAnimationFrame\(frame\);\s*\},\[userId,loading,error\]\);/);
 assert.ok(screen.includes("d.sessions?Math.max(9,Math.round(d.sessions/high*100))+'%':'0%'"));
 assert.match(screen,/aria-label=\{'Abgeschlossene Läufe je Wochentag: '\+days.map/);
 assert.match(screen,/<span className="week-chart-label">Läufe pro Tag<\/span>\s*\{days.map/);
 assert.match(css,/\.week-chart-label\s*\{[^}]*grid-column:1\/-1/);
 assert.match(css,/\.week-chart i\s*\{[^}]*transform:scaleY\(0\)/);
 assert.match(css,/\.week-activity\[data-active=true\] \.week-chart i\s*\{transform:scaleY\(1\)/);
 const [base,motion]=css.split('@media(prefers-reduced-motion:no-preference)');
 assert.doesNotMatch(base,/transition:/);
 assert.match(motion,/week-speed-needle[^}]*transition:transform/);
 assert.match(motion,/week-speed-progress[^}]*transition:stroke-dashoffset/);
});
test('weekly totals retain zeroes, unknown measurements and daily consistency',()=>{
 const noGPS=calculateStatsOverview([{...owner,measuredDistanceM:null}],[],when);
 const zero=calculateStatsOverview([{...owner,measuredDistanceM:0}],[],when);
 assert.equal(noGPS.weeklyMeasuredDistanceM,null);
 assert.equal(zero.weeklyMeasuredDistanceM,0);
 assert.deepEqual(noGPS.days,zero.days);
 const screen=read('src/screens/StatsScreen.tsx');
 assert.match(screen,/totals.weeklySteps===null\?'—':totals.weeklySteps/);
 assert.match(screen,/weeklyGoalDisplay\(stats.weeklyMeasuredDistanceM,goalReady\?goal.goalM:null\)/);
 assert.match(screen,/label="STRECKE" value=\{weekly.distance\}/);
 assert.match(screen,/<strong>\{weekly.distance\} \/ \{formatStatsDistance\(/);
 assert.match(screen,/stats.activeDaysThisWeek/);
 assert.match(screen,/stats.currentStreak/);
});
test('decimal distances reach exactly one kilometre without forgiving a genuine shortfall',()=>{
 const runs=Array.from({length:10},(_,i)=>({...owner,id:'race-'+i,measuredDistanceM:95.3}));
 for(const gap of [0,.000001]){
   const last={...owner,measuredDistanceM:47-gap};
   const distance=calculateStatsOverview([...runs,last],[],when).weeklyMeasuredDistanceM;
   assert.equal(distance,1000-gap);
   assert.equal(weeklyGoalDisplay(distance,1000).percent,gap?99:100);
 }
});
test('only the measured finish reaches 100%, even when km or whole metres would round up',()=>{
 assert.deepEqual(weeklyGoalDisplay(996,1000),{distance:'996 m',percent:99,remaining:'Noch 4 m'});
 assert.deepEqual(weeklyGoalDisplay(999.99,1000),{distance:'999 m',percent:99,remaining:'Noch weniger als 1 m'});
 assert.deepEqual(weeklyGoalDisplay(996.75,1000),{distance:'996 m',percent:99,remaining:'Noch weniger als 4 m'});
 for(const goal of [1000,3000,5000,10000]){
   for(const distance of [goal*.995,goal-4,goal-.01]){
     const display=weeklyGoalDisplay(distance,goal);
     assert.equal(display.percent,99);
     assert.notEqual(display.distance,formatStatsDistance(goal));
     assert.ok(display.remaining);
   }
   for(const distance of [goal,goal+.01,goal+250]){
     assert.deepEqual(weeklyGoalDisplay(distance,goal),{distance:formatStatsDistance(distance),percent:100,remaining:null});
   }
 }
 assert.deepEqual(weeklyGoalDisplay(256,1000),{distance:'0,26 km',percent:26,remaining:null});
 assert.deepEqual(weeklyGoalDisplay(0,1000),{distance:'0,00 km',percent:0,remaining:null});
 assert.deepEqual(weeklyGoalDisplay(null,1000),{distance:'—',percent:null,remaining:null});
 assert.deepEqual(weeklyGoalDisplay(500,null),{distance:'0,50 km',percent:null,remaining:null});
});
test('goal selector is unavailable for an unconfirmed read or while saving',()=>{
 const screen=read('src/screens/StatsScreen.tsx');
 assert.match(screen,/goalReady&&<details className="week-goal"/);
 assert.match(screen,/id="stats-goal-select" value=\{goalDraft\} disabled=\{goal.saving\}/);
 assert.match(screen,/disabled=\{goal.saving\|\|goalDraft===goal.goalM\}/);
 assert.match(screen,/!goal.saving&&<button[^>]+onClick=\{goal.refresh\}/);
 assert.match(screen,/const goals = \[1000,3000,5000,10000\] as const/);
});
test('duel and training sections expose the separate counts and correct win rate',()=>{
 const screen=read('src/screens/StatsScreen.tsx');
 assert.match(screen,/stats\.completedDuels\?Math\.round\(stats\.wins\/stats\.completedDuels\*100\):null/);
 for(const field of ['completedDuels','wins','losses','ties','soloTrainings','trainingDays'])assert.ok(screen.includes('{stats.'+field+'}'));
 assert.match(screen,/winRate===null\?'—':winRate\+'%'/);
 assert.doesNotMatch(screen,/stats\.ghostTrainings/)
 assert.match(screen,/Solo und Ghost/)
});
test('training days count each local day once across solo and Ghost, independently of duels',()=>{
 const run=(day,hour,id,extra={})=>({...ghost,id,created_at:new Date(2026,10,day,hour,0).toISOString(),...extra});
 const runs=[ghost,run(19,0,'morning',{target_distance_m:60}),run(18,23,'late',{observed_distance_m:null}),
   run(16,12,'stop',{run_state:'stopped'}),run(20,1,'future'),run(15,9,'invalid',{elapsed_ms:0}),
   run(14,9,'invalid-date',{created_at:'unknown'})];
 const data=calculateStatsOverview([owner],runs,when);
 assert.equal(data.soloTrainings,3);
 assert.equal(data.trainingDays,2);
 assert.equal(data.soloMeasuredDistanceM,149.6);
 assert.equal(data.activeDaysThisWeek,3);
 assert.equal(calculateStatsOverview([owner],[],when).trainingDays,0);
});
test('gauge arc and needle agree at start, midpoint and finish',()=>{
 const screen=read('src/screens/StatsScreen.tsx');
 const css=read('src/styles/statsPerformance.css');
 const derive=new Function('fraction','clampProgress',screen.slice(screen.indexOf(' const progress=clampProgress'),screen.indexOf(' return <div className="week-speed"'))+'return {degrees,arc,circumference,progress};');
 assert.match(css,/transform:rotate\(155deg\)/);
 for(const [fraction,expected] of [[-1,-115],[0,-115],[.5,0],[1,115],[1.5,115]]){
   const {degrees,arc,circumference,progress}=derive(fraction,clampProgress);
   assert.equal(degrees,expected);
   assert.ok(Math.abs(155+arc*progress/circumference*360-(270+degrees))<1e-8);
 }
 assert.match(screen,/strokeDashoffset=\{active\?circumference-arc\*progress:circumference\}/);
});
test('record and performance tabs switch independently and never offer an archived sprint',()=>{
 const screen=read('src/screens/StatsScreen.tsx');
 const mode=new Function('recordChoice','stats','SPRINT_DISTANCES',
   screen.slice(screen.indexOf(' const recordMode='),screen.indexOf(' useEffect(()=>setGoalDraft'))+'return recordMode;');
 const solo=calculateStatsOverview([],[{...ghost,target_distance_m:60}],when);
 const paired=calculateStatsOverview([owner],[{...ghost,target_distance_m:60}],when);
 assert.equal(mode(undefined,solo,[50,60,100]),'ghost');
 assert.equal(mode('duel',solo,[50,60,100]),'duel');
 assert.equal(mode(undefined,paired,[50,60,100]),'duel');
 assert.equal(mode('ghost',paired,[50,60,100]),'ghost');
 assert.match(screen,/<ModeTabs mode=\{recordMode\} set=\{setRecordMode\}/);
 assert.match(screen,/<ModeTabs mode=\{performanceMode\} set=\{setPerformanceMode\}/);
 assert.match(screen,/SPRINT_DISTANCES\.map/);
 assert.doesNotMatch(screen,/Archiv · 75 m|bestTimes\[75\]/);
 assert.doesNotMatch(screen,/distance=75/);
});
 test('profile links directly to the existing private run archive',()=>{
 const profile=read('src/screens/ProfileScreen.tsx');
 const stats=read('src/screens/StatsScreen.tsx');
 assert.ok(profile.includes('to="/stats?history=1"'));
 assert.ok(stats.includes("new URLSearchParams(search).get('history')==='1'"));
 assert.ok(stats.includes('open={historyOpen}'));
 assert.ok(stats.includes('if(!historyRequested || !userId || loading || error)return;'));
 assert.ok(stats.includes('onToggle={event=>setHistoryOpen(event.currentTarget.open)}'));
 });

test('private Ghost records remain separate by distance and exclude stopped or future sessions',()=>{
 const data=calculateStatsOverview([owner],[ghost,{...ghost,id:'fast',elapsed_ms:10000},{...ghost,id:'stop',run_state:'stopped',elapsed_ms:1},{...ghost,id:'future',created_at:'2099-01-01',elapsed_ms:2}],when);
 assert.deepEqual(data.bestTimes,{50:14521,60:null,100:null});
 assert.deepEqual(data.ghostBestTimes,{50:null,60:10000,100:null});
 const page=read('src/screens/StatsScreen.tsx');
 assert.match(page,/recordMode==='duel'\?stats\.bestTimes\[d\]:stats\.ghostBestTimes\[d\]/);
});

test('run archive expands on demand without silently claiming complete lifetime data',()=>{
 const screen=read('src/screens/StatsScreen.tsx');
 assert.ok(screen.includes('useState(12)'));
 assert.ok(screen.includes('setHistoryLimit(12),[userId]'));
 assert.ok(screen.includes('allEntries.slice(0,historyLimit)'));
 assert.ok(screen.includes('entries.length<allEntries.length'));
 assert.ok(screen.includes('setHistoryLimit(n=>n+12)'));
 assert.ok(screen.includes('Ältere Daten können fehlen.'));
});

 test('stats reuses history totals without changing results or excluding valid zero distance',()=>{
 const races=[owner,{...owner,id:'lost',outcome:'lost',distanceM:100,timeMs:18000,measuredDistanceM:0},{...owner,id:'future',occurredAt:'2099-01-01',timeMs:1},{...owner,id:'pending',completed:false}];
 const ghosts=[ghost,{...ghost,id:'stopped',run_state:'stopped'}];
 const totals=calculateActivityTotals(races,ghosts,currentLocalWeekStart(when),when.getTime());
 const data=calculateStatsOverview(races,ghosts,when,totals);
 assert.deepEqual(data,calculateStatsOverview(races,ghosts,when));
 assert.deepEqual(data.bestTimes,{50:14521,60:null,100:18000});
 assert.equal(data.completedDuels,2);assert.equal(data.wins,1);assert.equal(data.losses,1);
 assert.equal(data.weeklyMeasuredDistanceM,totals.weeklyDistanceM);
 assert.equal(calculateStatsOverview([{...owner,measuredDistanceM:0}],[],when).weeklyMeasuredDistanceM,0);
 assert.match(read('src/screens/StatsScreen.tsx'),/calculateStatsOverview\(statisticsRaces,statisticsGhostSessions,now,totals\)/);
 });


test('Stats goal display does not present an unconfirmed default or stale save confirmation',async()=>{
 const screen=read('src/screens/StatsScreen.tsx');
 const start=screen.indexOf(' const goalReady=');
 const end=screen.indexOf(' const allEntries=',start);
 assert.ok(start>=0&&end>start);
 const derive=new Function('goal','stats','savedGoal','goalDraft',screen.slice(start,end)+'\nreturn {goalReady,goalMeasured,progress,saved};');
 for(const loading of [false,true]){
  for(const error of [null,'network']){
   for(const saving of [false,true]){
    for(const distance of [null,0,500,6000]){
     for(const [savedGoal,draft] of [[null,1000],[1000,1000],[1000,3000],[5000,1000]]){
      const ready=!loading&&!error;
      const measured=ready&&distance!==null;
      assert.deepEqual(derive({goalM:1000,loading,error,saving},{weeklyMeasuredDistanceM:distance},savedGoal,draft),
       {goalReady:ready,goalMeasured:measured,progress:measured?distance/1000:0,saved:ready&&!saving&&savedGoal===1000&&draft===1000});
     }
    }
   }
  }
 }
 assert.match(screen,/<SpeedGauge fraction=\{progress\} active=\{active&&goalReady\} percent=\{weekly.percent\} goalReady=\{goalReady\}\/>/);
 assert.match(screen,/aria-valuetext=\{weekly.percent===null\?undefined:weekly.percent\+' Prozent'\}/);
 assert.match(screen,/weekly.remaining&&<p>\{weekly.remaining\}<\/p>/);
 assert.match(screen,/formatStatsDistance\(goalReady\?goal.goalM:null\)/);
 assert.match(screen,/aria-valuenow=\{goalMeasured\?Math.min\(goal.goalM,stats.weeklyMeasuredDistanceM\?\?0\):undefined\}/);
 assert.match(screen,/aria-label=\{!goalReady\?'Wochenziel noch nicht bestätigt'/);
 assert.match(screen,/if\(goal.loading\|\|goal.error\|\|savedGoal!==goal.goalM\)setSavedGoal\(null\)/);
 const saveStart=screen.indexOf(' const saveGoal=async()=>');
 const saveEnd=screen.indexOf('\n return <Screen',saveStart);
 assert.ok(saveStart>=0&&saveEnd>saveStart);
 for(const confirmed of [false,true]){
  const values=[],calls=[];
  const save=new Function('goal','goalDraft','setSavedGoal',screen.slice(saveStart,saveEnd)+'\nreturn saveGoal;')(
   {save:async value=>{calls.push(value);return confirmed;}},5000,value=>values.push(value));
  await save();
  assert.deepEqual(calls,[5000]);
  assert.deepEqual(values,confirmed?[null,5000]:[null]);
 }
});

test('retired targets cannot change the active days, streak, totals or record slots',()=>{
 const retiredDuel={...owner,id:'old-duel',distanceM:75,timeMs:9000};
 const retiredGhost={...ghost,id:'old-ghost',target_distance_m:75,elapsed_ms:8500};
 assert.deepEqual(calculateStatsOverview([retiredDuel],[retiredGhost],when),calculateStatsOverview([],[],when));
 assert.deepEqual(calculateStatsOverview([owner,retiredDuel],[retiredGhost,ghost],when),calculateStatsOverview([owner],[ghost],when));
});
