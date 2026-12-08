import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/screens/ProfileScreen.tsx', import.meta.url), 'utf8');
test('profile effect cancels all three obsolete database reads', () => {
  const effect = source.slice(source.indexOf('    let active = true;'), source.indexOf('  }, [user?.id]);'));
  assert.match(effect, /const controller = new AbortController\(\)/);
  for (const table of ['duel_results', 'ghost_run_sessions', 'users']) {
    const query = effect.split("supabase.from('" + table + "')")[1]?.split(',\n')[0];
    assert.ok(query?.includes('.abortSignal(controller.signal)'), table);
  }
  assert.match(effect, /return \(\) => \{ active = false; controller\.abort\(\); \}/);
  assert.match(effect, /if \(!active\) return;/);
});

test('optional Ghost acceleration fallback remains owner-scoped and abortable', () => {
  const effect = source.slice(source.indexOf('    let active = true;'), source.indexOf('  }, [user?.id]);'));
  const queries = effect.split("supabase.from('ghost_run_sessions')").slice(1);
  assert.equal(queries.length,2);
  for (const query of queries) assert.match(query,/\.eq\('user_id', user.id\)\.eq\('run_state', 'finished'\)\.order\('created_at', \{ ascending: false \}\)\.limit\(200\)\.abortSignal\(controller.signal\)/);
  assert.match(effect,/if \(!active\) return;[\s\S]*const ghosts = isMissingGhostAccelerationRead\(initialGhosts.status, initialGhosts.error\)[\s\S]*: initialGhosts;\s*if \(!active\) return;/);
});

test('both Ghost profile queries include the target distance for finish-aligned stride', () => {
 const queries=source.split("supabase.from('ghost_run_sessions')").slice(1);
 assert.equal(queries.length,2);
 for (const query of queries) assert.ok(query.split(".eq('user_id'")[0].includes('target_distance_m'));
});

test('both Ghost profile reads request existing motion completeness evidence', () => {
 const queries=source.split("supabase.from('ghost_run_sessions')").slice(1);
 assert.equal(queries.length,2);
 for (const query of queries) for (const field of ['motion_samples','motion_gaps','interrupted'])
  assert.ok(query.split(".eq('user_id'")[0].includes(field),field);
});

test('profile requests existing duel motion evidence in the same owner-scoped query', () => {
 const query=source.split("supabase.from('duel_results')")[1].split(',\n')[0];
 assert.match(query,/metrics_json/);
 assert.match(query,/\.eq\('user_id', user.id\)/);
 assert.match(query,/\.abortSignal\(controller.signal\)/);
});

test('profile performance uses the same ownership and uniqueness checks as private history for both race modes',async()=>{
 const {hasUniqueOwnedHistoryRows}=await import('../src/lib/runnerHistory.ts');
 const {profilePerformance}=await import('../src/lib/profilePerformance.ts');
 const effect=source.slice(source.indexOf('    let active = true;'),source.indexOf('  }, [user?.id]);'));
 const duelQuery=effect.split("supabase.from('duel_results')")[1].split(".eq('user_id'")[0];
 assert.match(duelQuery,/select\('duel_id,user_id,/);
 for(const query of effect.split("supabase.from('ghost_run_sessions')").slice(1))
  assert.match(query.split(".eq('user_id'")[0],/select\('id,user_id,/);
 const start=effect.indexOf('if (duels.error || ghosts.error'),end=effect.indexOf('setPerformance(profilePerformance(duelRows, ghostRows));',start);
 assert.ok(start>=0&&end>start);
 const body=effect.slice(start,end+'setPerformance(profilePerformance(duelRows, ghostRows));'.length).replaceAll(' as SpeedRow[]','');
 const apply=new Function('duels','ghosts','user','hasUniqueOwnedHistoryRows','profilePerformance','setPerformanceError','setPerformance',body);
 const duel={duel_id:'d',user_id:'runner',max_speed_mps:8,max_accel_mps2:4};
 const ghost={id:'g',user_id:'runner',max_speed_mps:7,max_accel_mps2:5};
 const response=data=>({data,error:null});
 const run=(d,g)=>{const changes=[];apply(d,g,{id:'runner'},hasUniqueOwnedHistoryRows,profilePerformance,e=>changes.push(['error',e]),v=>changes.push(['performance',v]));return changes;};
 for(const [row,key] of [[duel,'duel_id'],[ghost,'id']]){
  for(const invalid of [null,undefined,{},false,'bad',[null],[{...row,user_id:'other'}],[{...row,[key]:''}],[row,row]]){
   const d=key==='duel_id'?invalid:[duel],g=key==='id'?invalid:[ghost];
   assert.deepEqual(run(response(d),response(g)),[['error',true]]);
  }
 }
 assert.deepEqual(run({data:[],error:{code:'42501'}},response([])),[['error',true]]);
 assert.deepEqual(run(response([]),{data:[],error:{code:'42501'}}),[['error',true]]);
 assert.deepEqual(run(response([]),response([])),[['performance',{speed:null,acceleration:null,stride:null,cadence:null}]]);
 assert.deepEqual(run(response([duel]),response([ghost])),[['performance',{speed:8,acceleration:5,stride:null,cadence:null}]]);
});
