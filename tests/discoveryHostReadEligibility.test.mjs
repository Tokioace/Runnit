import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
test('discovery only enriches hosts of available events', () => {
  const expression = source.match(/const hostIds = ([\s\S]*?);/)[1].replaceAll('(d: any)', '(d)');
  const run = new Function('data', 'isOpenEventAvailable', 'knownNonOpenRunIdsRef', 'return ' + expression);
  const rows = [{status:'open',host_user_id:'a',expires_at:'future'}, {status:'open',host_user_id:'a'}, {status:'open',host_user_id:'b',expires_at:'past'}, {status:'matched',host_user_id:'c'}, {status:'open',host_user_id:'d'}, {status:'open',host_user_id:null}];
  assert.deepEqual(run(rows, value => value === 'future', {current:new Set()}), ['a','d']);
  assert.deepEqual(run(rows.slice(2,4), () => false, {current:new Set()}), []);
  const retired=rows.map((row,id)=>({...row,id:String(id)}));
  assert.deepEqual(run(retired,value=>value==='future',{current:new Set(['0','1'])}),['d']);
  assert.deepEqual(run(retired,value=>value==='future',{current:new Set(['0','1','4'])}),[]);
  assert.deepEqual(run(retired,value=>value==='future',{current:new Set(['0'])}),['a','d']);
});
