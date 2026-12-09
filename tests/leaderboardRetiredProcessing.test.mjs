import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/LeaderboardScreen.tsx',import.meta.url),'utf8');
test('retired leaderboard responses skip validation and normalization',()=>{
 assert.match(source,/if\(!active\)return;\s*if\(response.error\|\|!Array.isArray\(response.data\)\)/);
 const publicStart=source.indexOf("const response=await withRequestDeadline(signal=>(tab==='ladder'");
 const publicEnd=source.indexOf('const normalized:BoardRow[]',publicStart);
 assert.ok(publicStart>=0&&publicEnd>publicStart);
 const publicRead=source.slice(publicStart,publicEnd);
 assert.match(publicRead,/if\(!active\)return;\s*\/\/[^\n]*\n\s*if\(response.error\|\|!Array.isArray\(response.data\)\)throw response.error\|\|new Error\('Invalid leaderboard response'\);\s*assertLeaderboardRows\(/);
 assert.ok(source.includes('void load();return()=>{active=false;controller.abort();};'));
});
