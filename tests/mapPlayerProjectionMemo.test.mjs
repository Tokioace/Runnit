import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/MapScreen.tsx',import.meta.url),'utf8');
test('map player projection is memoized by player state and excludes unverified rows',()=>{
 const block=source.split('const arcadePlayers = useMemo(')[1].split('const arcadeRuns:')[0];
 assert.match(block,/players\.filter\(\(player\) => player.source !== 'server-unverified'\)/);
 assert.match(block,/\}\)\), \[players\]\);/);
 assert.ok(source.includes('players={arcadePlayers}'));
 for(const field of ['id','location','colorHex','source']) assert.ok(block.includes(field+': player.'+field));
});
