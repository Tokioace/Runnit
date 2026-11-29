import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('region operation from a retired lifetime cannot publish into a reopened panel',()=>{
 const source=readFileSync(new URL('../src/components/profile/RankingRegionPanel.tsx',import.meta.url),'utf8');
 for(const name of ['run','search','locate','save']){
  const body=source.split('async function '+name+'(')[1].split('\n }')[0];
  assert.match(body,/const current=lifetime.capture\(\);/);
 }
 assert.match(source,/if\(lock.current\|\|!ready\)return;\s*const current=lifetime.capture\(\);\s*lock.current=true/);
 assert.match(source,/identity.user\?\.id!==userId\|\|!current\(\)/);
 assert.match(source,/lifetime.close\(\);pending.current\?\.abort\(\)/);
});
