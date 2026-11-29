import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/screens/StatsScreen.tsx',import.meta.url),'utf8');
test('visible stats history tracks mode, source and pagination',()=>{
 assert.ok(source.includes('useMemo(()=>performance.filter(r=>r.mode===performanceMode).slice(0,12),[performance,performanceMode])'));
 assert.ok(source.includes('useMemo(()=>allEntries.slice(0,historyLimit),[allEntries,historyLimit])'));
 assert.ok(source.includes('return()=>cancelAnimationFrame(frame)'));
});
