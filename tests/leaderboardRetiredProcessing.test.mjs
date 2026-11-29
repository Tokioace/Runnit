import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/LeaderboardScreen.tsx',import.meta.url),'utf8');
test('retired leaderboard responses skip validation and normalization',()=>{
 assert.match(source,/if\(!active\)return;\s*if\(response.error\|\|!Array.isArray\(response.data\)\)/);
 assert.match(source,/if\(!active\)return;\s*if\(response.error\)throw response.error;\s*const normalized/);
 assert.ok(source.includes('void load();return()=>{active=false;};'));
});
