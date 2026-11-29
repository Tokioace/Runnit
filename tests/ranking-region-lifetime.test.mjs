import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createMeasurementLifetime} from '../src/lib/measurementLifetime.ts';
test('region operation from a retired lifetime cannot publish into a reopened panel',()=>{
 const lifetime=createMeasurementLifetime();lifetime.open();
 const old=lifetime.capture();lifetime.close();lifetime.open();
 assert.equal(old(),false);assert.equal(lifetime.capture()(),true);
 const source=readFileSync(new URL('../src/components/profile/RankingRegionPanel.tsx',import.meta.url),'utf8');
 for(const name of ['run','search','locate','save']){
  assert.match(source,new RegExp('async function '+name+'[^\\n]*\\n\\s*const current=lifetime.capture\\(\\);'));
 }
 assert.match(source,/identity.user\?\.id!==userId\|\|!current\(\)/);
 assert.match(source,/lifetime.close\(\);pending.current\?\.abort\(\)/);
});
