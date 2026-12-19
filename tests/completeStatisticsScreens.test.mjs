import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {completeStatisticsEnabled} from '../src/lib/completeStatisticsMode.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
const profile=readFileSync(new URL('../src/screens/ProfileScreen.tsx',import.meta.url),'utf8');
const stats=readFileSync(new URL('../src/screens/StatsScreen.tsx',import.meta.url),'utf8');
test('complete statistics require both explicit backend-approved flags',()=>{
 for(const a of [undefined,null,false,true,'false','TRUE','1','true'])
  for(const b of [undefined,null,false,true,'false','TRUE','1','true'])
   assert.equal(completeStatisticsEnabled(a,b),a==='true'&&b==='true');
 const env=readFileSync(new URL('../.env.example',import.meta.url),'utf8');
 assert.match(env,/^VITE_COMPLETE_STATISTICS_ENABLED=false$/m);
 assert.match(env,/^VITE_HISTORY_PAIR_BATCH_ENABLED=false$/m);
 for(const source of [profile,stats])assert.match(source,/completeStatisticsEnabled\(import.meta.env.VITE_COMPLETE_STATISTICS_ENABLED, import.meta.env.VITE_HISTORY_PAIR_BATCH_ENABLED\)/);
});
test('complete profile mode does not dispatch bounded performance queries and retains identity retirement',async()=>{
 const start=profile.indexOf('  useEffect(() => {\n    let active = true;');
 const end=profile.indexOf('  }, [user?.id]);',start)+'  }, [user?.id]);'.length;
 assert.ok(start>=0&&end>start);
 const body=profile.slice(start,end).replaceAll(' as SpeedRow[]','');
 for(const stage of ['success','foreign','retire']){
  const updates=[];let cleanup,resolve;
  const set=name=>value=>updates.push([name,value]);
  const supabase={auth:{getUser:()=>new Promise(r=>{resolve=r;})},from(){assert.fail('complete mode must not dispatch bounded reads');}};
  new Function('useEffect','user','completeMode','EMPTY_PROFILE','EMPTY_PERFORMANCE','setProfile','setDraft','setPerformance','setPerformanceError','setProfileLoading','setProfileReadError','supabase','withRequestDeadline','profileFromMetadata',body)(
   fn=>{cleanup=fn();},{id:'A'},true,{},{},set('profile'),set('draft'),set('performance'),set('performanceError'),set('profileLoading'),set('profileReadError'),supabase,withRequestDeadline,()=>({loaded:true}));
  assert.equal(typeof resolve,'function');
  if(stage==='retire')cleanup();
  const before=updates.slice();
  resolve({error:null,data:{user:{id:stage==='foreign'?'B':'A',user_metadata:{}}}});
  await new Promise(r=>setImmediate(r));
  if(stage==='retire')assert.deepEqual(updates,before);
  else{
   assert.ok(updates.some(v=>v[0]==='profileLoading'&&v[1]===false));
   assert.equal(updates.some(v=>v[0]==='profile'&&v[1].loaded),stage==='success');
   assert.equal(updates.some(v=>v[0]==='profileReadError'&&v[1]===true),stage==='foreign');
   assert.equal(updates.filter(v=>v[0]==='performance').length,1);
   cleanup();
  }
 }
});
test('profile and dashboard use complete aggregates without enlarging visible history',()=>{
 assert.match(profile,/useRunnerHistory\(user\?\.id, completeMode, user\?\.sessionSignal\)/);
 assert.match(profile,/historyAvailable = Boolean\(user\) && !history.loading && !history.error && \(!completeMode \|\| history.statisticsComplete\)/);
 assert.match(profile,/displayedPerformance = completeMode \? \(historyAvailable \? history.completePerformance \?\? EMPTY_PERFORMANCE : EMPTY_PERFORMANCE\) : performance/);
 assert.match(profile,/runnerMedals\(history.statisticsRaces, history.statisticsGhostSessions, history.now.getTime\(\)\)/);
 assert.match(stats,/useRunnerHistory\(userId,completeMode,sessionSignal\)/);
 assert.match(stats,/calculateStatsOverview\(statisticsRaces,statisticsGhostSessions,now,totals\)/);
 assert.match(stats,/performanceHistory\(races,ghostSessions,now.getTime\(\)\)/);
 assert.match(stats,/\.\.\.races\.filter\(r=>isSprintDistance\(r.distanceM\)\)\.map/);
 assert.match(stats,/\.\.\.ghostSessions\.filter\(g=>isSprintDistance\(g.target_distance_m\)\)\.map/);
 assert.match(stats,/allEntries.slice\(0,historyLimit\)/);
});
