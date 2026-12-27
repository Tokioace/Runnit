import {isSprintDistance} from '../src/lib/sprintDistance.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
test('discovery only enriches hosts of available events', () => {
  const expression = source.slice(source.indexOf('const offers = data.filter'),source.indexOf('// Nicknames are optional enrichment')).replaceAll('(d: any)', '(d)');
  const run = new Function('isSprintDistance','authUser','data','isOpenEventAvailable','knownNonOpenRunIdsRef',expression+'return hostIds;').bind(null,isSprintDistance,{id:'owner'});
  const rows = [{status:'open',host_user_id:'a',expires_at:'future'}, {status:'open',host_user_id:'a'}, {status:'open',host_user_id:'b',expires_at:'past'}, {status:'matched',host_user_id:'c'}, {status:'open',host_user_id:'d'}, {status:'open',host_user_id:null}].map(r=>({...r,target_distance_m:60}));
  rows.push(...[undefined,0,75,'60'].map(target_distance_m=>({host_user_id:'bad',status:'open',target_distance_m})),{host_user_id:'owner',status:'open',target_distance_m:75});
  assert.deepEqual(run(rows, value => value === 'future', {current:new Set()}), ['a','d']);
  assert.deepEqual(run(rows.slice(2,4), () => false, {current:new Set()}), []);
  const retired=rows.map((row,id)=>({...row,id:String(id)}));
  assert.deepEqual(run(retired,value=>value==='future',{current:new Set(['0','1'])}),['d']);
  assert.deepEqual(run(retired,value=>value==='future',{current:new Set(['0','1','4'])}),[]);
  assert.deepEqual(run(retired,value=>value==='future',{current:new Set(['0'])}),['a','d']);
});
