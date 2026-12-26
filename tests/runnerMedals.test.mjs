import test from 'node:test';
import assert from 'node:assert/strict';
import {runnerMedals} from '../src/lib/runnerMedals.ts';
const date='2026-11-20T12:00:00Z', now=Date.parse('2026-11-28T12:00:00Z');
const race={distanceM:60,completed:true,timeMs:10000,occurredAt:date,outcome:'won'};
const ghost=d=>({run_state:'finished',target_distance_m:d,elapsed_ms:10000,created_at:date});
const earned=(r,g)=>runnerMedals(r,g,now).filter(m=>m.earned).map(m=>m.id);
test('medals require completed persisted evidence',()=>{
 assert.deepEqual(earned([],[]),[]);
 assert.deepEqual(earned([{...race,distanceM:75}],[ghost(75)]),[]);
 assert.deepEqual(earned([race],[ghost(50),ghost(60),ghost(100)]),['first-duel','first-win','first-ghost','triple-distance']);
 assert.deepEqual(earned([race],[ghost(50),ghost(75),ghost(100)]),['first-duel','first-win','first-ghost']);
 assert.deepEqual(earned([{...race,outcome:'lost'}],[ghost(50)]),['first-duel','first-ghost']);
});
test('pending archived stopped invalid and future runs do not award medals',()=>{
 assert.deepEqual(earned([{...race,completed:false},{...race,archivedPersonal:true},{...race,occurredAt:'2099-01-01'}],[{...ghost(50),run_state:'stopped'},{...ghost(75),elapsed_ms:null},{...ghost(100),created_at:'2099-01-01'}]),[]);
});
