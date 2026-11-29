import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/LeaderboardScreen.tsx',import.meta.url),'utf8');
test('personal ladder lookup runs once and only with consent',()=>{
 const expression=source.match(/const ownLadderRow=([^;]+);/)?.[1];
 assert.ok(expression);
 const lookup=new Function('tab','userId','consent','rows','return '+expression);
 const own={user_id:'A',rank_position:12,value:1200,upset_wins:2};
 let calls=0;const rows={find(fn){calls++;return [own].find(fn);}};
 assert.equal(lookup('ladder','A',true,rows),own);assert.equal(calls,1);
 for(const [tab,id,consent] of [['records','A',true],['ladder','A',false],['ladder','A',null],['ladder',null,true]])assert.equal(lookup(tab,id,consent,rows),undefined);
 assert.equal(calls,1);assert.equal(lookup('ladder','B',true,rows),undefined);
 assert.match(source,/ownLadderRow\.rank_position/);assert.match(source,/eloEnabled&&ownLadderRow/);assert.match(source,/ownLadderRow\.value/);assert.match(source,/ownLadderRow\.upset_wins/);
});
