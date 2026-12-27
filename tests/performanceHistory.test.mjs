import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {performanceHistory} from '../src/lib/performanceHistory.ts';
const at='2026-11-20T10:00:00Z', now=Date.parse('2026-11-28T00:00:00Z');
const duel={id:'a',occurredAt:at,distanceM:50,timeMs:6000,completed:true,maxSpeedMps:10,maxAccelMps2:4};
const ghost={id:'b',created_at:at,target_distance_m:60,run_state:'finished',elapsed_ms:9000,max_speed_mps:8};
test('performance history separates modes and never invents Ghost acceleration',()=>{
 const rows=performanceHistory([duel],[ghost],now);
 assert.equal(rows.length,2); assert.equal(rows[0].speed,36); assert.equal(rows[0].acceleration,4);
 assert.equal(rows[1].speed,28.8); assert.equal(rows[1].acceleration,null);
});
test('excludes invalid, unfinished, archived and future measurements',()=>{
 assert.deepEqual(performanceHistory([{...duel,completed:false},{...duel,archivedPersonal:true},{...duel,maxSpeedMps:Infinity,maxAccelMps2:0},{...duel,occurredAt:'2099-01-01'}],[{...ghost,run_state:'stopped'},{...ghost,max_speed_mps:16}],now),[]);
});

test('saved Ghost acceleration uses the same diagnostic bounds as duel',()=>{
 const rows=performanceHistory([], [{...ghost,max_accel_mps2:4.25}],now);
 assert.equal(rows[0].acceleration,4.25);
 assert.equal(rows[0].speed,28.8);
 assert.equal(rows[0].mode,'ghost');
 assert.equal(performanceHistory([], [{...ghost,max_speed_mps:null,max_accel_mps2:60}],now)[0].acceleration,60);
 assert.equal(performanceHistory([], [{...ghost,max_speed_mps:null,max_accel_mps2:4}],now)[0].speed,null);
 for(const value of [undefined,null,0,-1,61,NaN,Infinity,'4']) {
  assert.equal(performanceHistory([], [{...ghost,max_accel_mps2:value}],now)[0].acceleration,null);
  assert.deepEqual(performanceHistory([], [{...ghost,max_speed_mps:null,max_accel_mps2:value}],now),[]);
 }
 for(const patch of [{run_state:'stopped'},{created_at:'2099-01-01'},{target_distance_m:65}])
  assert.deepEqual(performanceHistory([], [{...ghost,max_accel_mps2:4,...patch}],now),[]);
});

test('optional history column fallback retains owner, cancellation and response validation',()=>{
 const source=readFileSync(new URL('../src/hooks/useRunnerHistory.ts',import.meta.url),'utf8');
 const queries=source.split("supabase.from('ghost_run_sessions')").slice(1);
 assert.equal(queries.length,2);
 for(const query of queries) assert.ok(query.split('.eq(')[0].includes('motion_samples'));
 assert.match(source,/\.select\('duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json,duels!inner\(target_distance_m\)'\)\s*\.eq\('user_id', userId\)/);
 assert.ok(queries[0].split('.eq(')[0].includes('max_accel_mps2'));
 assert.ok(!queries[1].split('.eq(')[0].includes('max_accel_mps2'));
 for(const query of queries) {
  const request=query.slice(0,query.indexOf('15000, batch.signal)')+'15000, batch.signal)'.length);
  assert.match(request,/\.eq\('user_id', userId\)\.in\('target_distance_m', SPRINT_DISTANCES\)\.order\('created_at', \{ ascending: false \}\)\.order\('id', \{ ascending: false \}\)\.limit\(150\)\.abortSignal\(signal\), 15000, batch\.signal\)/);
 }
 assert.equal(source.split("withRequestDeadline(signal => supabase.from('ghost_run_sessions')").length-1,2);
 assert.match(source,/controller\.signal\.addEventListener\('abort', retireBatch, \{ once: true \}\)/);
 assert.match(source,/const retireBatch = \(\) => batch\.abort\(\);/);
 assert.match(source,/isMissingGhostAccelerationRead\(initialGhostResponse.status, initialGhostResponse.error\)[\s\S]*: initialGhostResponse;\s*if \(!active\) return;/);
 assert.match(source,/hasUniqueOwnedHistoryRows\(ghostResponse.data, 'id', userId!\)/);
 assert.match(source,/hasValidGhostHistoryMeasurements\(ghostResponse.data\)/);
});

test('retired sprints do not appear in the trend for either mode',()=>{
 assert.deepEqual(performanceHistory([{...duel,distanceM:75}],[{...ghost,target_distance_m:75}],now),[]);
});
