import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceHistory} from '../src/lib/performanceHistory.ts';
const at='2026-11-20T10:00:00Z', now=Date.parse('2026-11-28T00:00:00Z');
const duel={id:'a',occurredAt:at,distanceM:50,timeMs:6000,completed:true,maxSpeedMps:10,maxAccelMps2:4};
const ghost={id:'b',created_at:at,target_distance_m:75,run_state:'finished',elapsed_ms:9000,max_speed_mps:8};
test('performance history separates modes and never invents Ghost acceleration',()=>{
 const rows=performanceHistory([duel],[ghost],now);
 assert.equal(rows.length,2); assert.equal(rows[0].speed,36); assert.equal(rows[0].acceleration,4);
 assert.equal(rows[1].speed,28.8); assert.equal(rows[1].acceleration,null);
});
test('excludes invalid, unfinished, archived and future measurements',()=>{
 assert.deepEqual(performanceHistory([{...duel,completed:false},{...duel,archivedPersonal:true},{...duel,maxSpeedMps:Infinity,maxAccelMps2:0},{...duel,occurredAt:'2099-01-01'}],[{...ghost,run_state:'stopped'},{...ghost,max_speed_mps:16}],now),[]);
});
