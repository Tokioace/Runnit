import test from 'node:test';
import assert from 'node:assert/strict';
import {archivedPersonalTimes, calculateActivityTotals, currentLocalWeekStart, personalBest50, raceHistoryFromServer} from '../src/lib/runnerHistory.ts';
import {calculateStatsOverview} from '../src/lib/statsDashboard.ts';
import {runnerMedals} from '../src/lib/runnerMedals.ts';
import {profilePerformance} from '../src/lib/profilePerformance.ts';
import {performanceHistory} from '../src/lib/performanceHistory.ts';

// Reference oracle for future complete statistics, independent of bounded UI reads.
// Use local calendar days so the weekly/streak contract is timezone-independent.
const now = new Date(2026, 10, 18, 12);
const stamp = offset => new Date(2026, 10, 18 + offset, 10).toISOString();
const week = currentLocalWeekStart(now);
const owner = 'runner-A', rival = 'runner-B';

function referenceHistory() {
  const own=[], duels=[], pairs=new Map();
  function add(id, day, distance, time, other, steps, status='completed') {
    own.push({duel_id:id,user_id:owner,time_ms:time,steps_count:steps,distance_m:distance,created_at:stamp(day)});
    duels.push({id,status,target_distance_m:distance,host_user_id:owner,challenger_user_id:rival,created_at:stamp(day)});
    if(other!==null) pairs.set(id,[{user_id:owner,time_ms:time},{user_id:rival,time_ms:other}]);
  }
  for(let n=0;n<202;n++) add('recent-'+n,0,50,8000,7000,20);
  add('old-tie',-1,75,11000,11000,30);
  add('old-win',-2,100,13000,15000,40);
  add('old-best',-3,50,6000,7000,24);
  add('pending',0,50,2000,null,100);
  add('future',1,50,1000,2000,100);
  add('abandoned',0,50,1000,2000,100,'abandoned');
  const archive=archivedPersonalTimes([{id:'archive',occurred_at:stamp(0),target_distance_m:50,time_ms:1000,steps_count:100,distance_m:50}]);
  const races=[...raceHistoryFromServer(owner,own,duels,pairs),...archive]
    .sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)||a.id.localeCompare(b.id));
  const recentGhost={created_at:stamp(0),target_distance_m:50,run_state:'finished',elapsed_ms:9000,
    observed_distance_m:50,steps_count:25,motion_permission:'granted',motion_samples:100};
  const ghosts=Array.from({length:205},(_,n)=>({...recentGhost,id:'ghost-'+n,
    motion_permission:n===0?'denied':'granted',motion_samples:n===1?0:100}));
  ghosts.push({...recentGhost,id:'old-75',created_at:stamp(-1),target_distance_m:75,elapsed_ms:10000,observed_distance_m:75,steps_count:30},
    {...recentGhost,id:'old-100',created_at:stamp(-2),target_distance_m:100,elapsed_ms:12000,observed_distance_m:100,steps_count:40},
    {...recentGhost,id:'stopped',run_state:'stopped',elapsed_ms:null},
    {...recentGhost,id:'future',created_at:stamp(1),elapsed_ms:1000});
  ghosts.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||a.id.localeCompare(b.id));
  return {races,ghosts};
}

test('complete personal statistics include older bests, wins and weekly sessions beyond the display cap',()=>{
  const {races,ghosts}=referenceHistory();
  const totals=calculateActivityTotals(races,ghosts,week,now.getTime());
  assert.deepEqual(totals,{
    completedDuels:204,wins:2,losses:202,ties:0,recordedSessions:410,
    weeklySessions:409,weeklySteps:9195,weeklyStepSessions:407,weeklyDistanceM:20550,
    best50Ms:6000,best60Ms:null,best100Ms:13000,ghostBestTimes:{50:9000,60:null,100:12000}
  });
  assert.deepEqual(personalBest50(totals),{timeMs:6000,mode:'duel'});
  const recent=calculateActivityTotals(races.slice(0,150),ghosts.slice(0,150),week,now.getTime());
  assert.equal(recent.best50Ms,8000);
  assert.equal(recent.wins,0);
  assert.equal(recent.ghostBestTimes[100],null);
  assert.ok(recent.weeklySessions<totals.weeklySessions);
  // Archive, future, incomplete and abandoned data cannot create a record.
  assert.equal(races.find(r=>r.id==='archive').completed,false);
});

test('dashboard and medals keep full-history meaning independently of the visible list',()=>{
  const {races,ghosts}=referenceHistory();
  const full=calculateStatsOverview(races,ghosts,now);
  assert.equal(full.completedDuels,204);
  assert.equal(full.ghostTrainings,206);
  assert.equal(full.soloTrainings,206);
  assert.equal(full.soloMeasuredDistanceM,10350);
  assert.equal(full.totalRecordedDistanceM,20600);
  assert.equal(full.weeklyMeasuredDistanceM,20550);
  assert.equal(full.activeDaysThisWeek,2);
  assert.equal(full.currentStreak,1);
  assert.equal(full.days.reduce((n,day)=>n+day.sessions,0),409);
  assert.equal(full.days.reduce((n,day)=>n+day.measuredDistanceM,0),20550);
  const medals=runnerMedals(races,ghosts,now.getTime());
  assert.equal(medals.length,4);
  assert.deepEqual(medals.filter(m=>!m.earned).map(m=>m.id),['triple-distance']);
  const withSixty=[...ghosts,{...ghosts.find(g=>g.id==='old-75'),id:'sixty',target_distance_m:60,observed_distance_m:60}];
  assert.ok(runnerMedals(races,withSixty,now.getTime()).every(m=>m.earned));
  const recent=runnerMedals(races.slice(0,150),ghosts.slice(0,150),now.getTime());
  assert.equal(recent.find(m=>m.id==='first-win').earned,false);
  assert.equal(recent.find(m=>m.id==='triple-distance').earned,false);
  const capped=calculateStatsOverview(races.slice(0,150),ghosts.slice(0,150),now);
  assert.equal(capped.currentStreak,1);
});

test('profile maxima retain older measurements beyond 200 rows without accepting invalid motion',()=>{
  const duel={max_speed_mps:5,max_accel_mps2:2,step_length_m_avg:1,steps_count:20,time_ms:10000};
  const ghost={max_speed_mps:5,max_accel_mps2:2,steps_count:25,elapsed_ms:12500,observed_distance_m:50,
    target_distance_m:50,motion_permission:'granted',motion_samples:100,motion_gaps:0,interrupted:false};
  const duels=[...Array.from({length:200},()=>({...duel})),
    {...duel,max_speed_mps:12,max_accel_mps2:10,step_length_m_avg:2.5},
    {...duel,max_speed_mps:20,max_accel_mps2:60,step_length_m_avg:5,steps_count:1000,metrics_json:{motionEvidence:'incomplete'}}];
  const ghosts=[...Array.from({length:200},()=>({...ghost})),
    {...ghost,max_speed_mps:11,max_accel_mps2:9,steps_count:40,elapsed_ms:10000},
    {...ghost,max_speed_mps:20,max_accel_mps2:60,steps_count:1000,motion_gaps:1}];
  assert.deepEqual(profilePerformance(duels.slice(0,200),ghosts.slice(0,200)),
    {speed:5,acceleration:2,stride:2,cadence:120});
  assert.deepEqual(profilePerformance(duels,ghosts),{speed:12,acceleration:10,stride:2.5,cadence:240});
});

test('large aggregate input is not constrained by function argument spread limits',()=>{
  const ghost={id:'synthetic',created_at:stamp(0),target_distance_m:50,run_state:'finished',elapsed_ms:9000,
    observed_distance_m:50,steps_count:25,motion_permission:'granted',motion_samples:100,max_speed_mps:5,max_accel_mps2:2};
  // This stresses numeric reducers, not database identity validation.
  const many=Array(150000).fill(ghost);
  const totals=calculateActivityTotals([],many,week,now.getTime());
  assert.equal(totals.ghostBestTimes[50],9000);
  assert.equal(totals.recordedSessions,150000);
  assert.equal(profilePerformance([],many).speed,5);
});


// Model the test-only SQL projection; the production reducers remain the oracle.
const motionKeys=['motionEvidence','motionSamples','motionCoverage','motionGapCount'];
const compactEvidence=e=>e&&typeof e==='object'&&!Array.isArray(e)?Object.fromEntries(Object.entries(e).filter(([k])=>motionKeys.includes(k))):null;
const displayOrder=(a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)||a.id.localeCompare(b.id);
test('minimal motion evidence retains every canonical consumer decision, including malformed and legacy evidence',()=>{
 const evidence=[undefined,null,42,'legacy',[],{}, {verification:'unverified',sprintCadenceSpm:200},
  {motionEvidence:'incomplete',motionSamples:100}, {motionEvidence:'uncertain',motionSamples:100,motionCoverage:.8,motionGapCount:0},
  {motionSamples:0}, {motionSamples:9}, {motionCoverage:.69}, {motionGapCount:1},
  {motionSamples:'0',motionCoverage:null,motionGapCount:{bad:1}}, {motionSamples:10,motionCoverage:.7,motionGapCount:0},
  {motionSamples:-1,motionGapCount:30001}, {motionEvidence:{bad:1},motionSamples:1.5}];
 for(const [i,metrics_json] of evidence.entries()){
  const id='evidence-'+i;
  const own={duel_id:id,user_id:owner,created_at:stamp(0),time_ms:8000,steps_count:20,distance_m:50,max_speed_mps:7,max_accel_mps2:4,step_length_m_avg:2,metrics_json};
  const duels=[{id,status:'completed',target_distance_m:50,host_user_id:owner,challenger_user_id:rival,created_at:stamp(0)}];
  const pairs=new Map([[id,[{user_id:owner,time_ms:8000},{user_id:rival,time_ms:9000}]]]);
  const reduced={...own,metrics_json:compactEvidence(metrics_json)};
  const full=raceHistoryFromServer(owner,[own],duels,pairs), compact=raceHistoryFromServer(owner,[reduced],duels,pairs);
  assert.deepEqual(compact,full);
  assert.deepEqual(profilePerformance([reduced],[]),profilePerformance([own],[]));
  assert.deepEqual(calculateActivityTotals(compact,[],week,now.getTime()),calculateActivityTotals(full,[],week,now.getTime()));
  assert.deepEqual(calculateStatsOverview(compact,[],now),calculateStatsOverview(full,[],now));
  assert.deepEqual(runnerMedals(compact,[],now.getTime()),runnerMedals(full,[],now.getTime()));
  assert.deepEqual(performanceHistory(compact,[],now.getTime()),performanceHistory(full,[],now.getTime()));
 }
});
test('top 150 archives by millisecond and ascending UUID preserve combined visible history and full statistics',()=>{
 const {races,ghosts}=referenceHistory();
 const archive=archivedPersonalTimes(Array.from({length:1000},(_,i)=>({id:'00000000-0000-4000-8000-'+String(1000-i).padStart(12,'0'),
  occurred_at:stamp(0).replace('.000Z','.'+String(1000+i%250).padStart(6,'0')+'Z'),target_distance_m:50,time_ms:6000,steps_count:25,distance_m:50})));
 const live=races.filter(r=>!r.archivedPersonal);
 const all=[...live,...archive].sort(displayOrder);
 const reduced=[...live,...[...archive].sort(displayOrder).slice(0,150)].sort(displayOrder);
 assert.deepEqual(reduced.slice(0,150),all.slice(0,150));
 // The reference fixture intentionally includes a future-dated live duel. It
 // stays in history order but must not contribute to as-of statistics.
 assert.equal(archive.length,1000);
 assert.equal(all[0].id,'future');
 assert.ok(all.slice(1,150).every(r=>r.archivedPersonal));
 // All archive timestamps share one JS millisecond. Independently assert
 // ascending UUIDs across the cutoff, not just equality of two sorts.
 const orderedArchive=[...archive].sort(displayOrder);
 assert.equal(Date.parse(orderedArchive[149].occurredAt),Date.parse(orderedArchive[150].occurredAt));
 assert.deepEqual(orderedArchive.slice(0,151).map(r=>r.id),Array.from({length:151},(_,i)=>'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')));
 assert.deepEqual(calculateActivityTotals(reduced,ghosts,week,now.getTime()),calculateActivityTotals(all,ghosts,week,now.getTime()));
 assert.deepEqual(calculateStatsOverview(reduced,ghosts,now),calculateStatsOverview(all,ghosts,now));
 assert.deepEqual(runnerMedals(reduced,ghosts,now.getTime()),runnerMedals(all,ghosts,now.getTime()));
 assert.deepEqual(performanceHistory(reduced.slice(0,150),ghosts.slice(0,150),now.getTime()),performanceHistory(all.slice(0,150),ghosts.slice(0,150),now.getTime()));
});
