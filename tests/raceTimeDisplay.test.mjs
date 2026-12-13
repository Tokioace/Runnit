import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatRaceClock, formatRaceSeconds, raceCentiseconds } from '../src/lib/raceTimeDisplay.ts';
import { formatRaceTime } from '../src/lib/runnerHistory.ts';
import { formatStatsTime } from '../src/lib/statsDashboard.ts';

test('finish and history agree on centisecond boundaries without changing stored milliseconds',()=>{
 for (const [ms,seconds,history] of [[9394,'9.39','00:09,39'],[9395,'9.40','00:09,40'],[9396,'9.40','00:09,40'],[9995,'10.00','00:10,00'],[59995,'60.00','01:00,00']]) {
  assert.equal(formatRaceSeconds(ms),seconds);
  assert.equal(formatRaceTime(ms),seconds.replace('.',',')+' s');
  assert.equal(formatStatsTime(ms),history);
 }
 assert.equal(raceCentiseconds(9395),940);
 assert.equal(formatRaceSeconds(0),'0.00');
 for(const invalid of [null,undefined,NaN,Infinity,0,-1]) {
  assert.equal(formatRaceTime(invalid),'—');
  assert.equal(formatStatsTime(invalid),'—');
 }
});

test('both race modes use the shared formatter in live and terminal displays',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const ghost=read('src/screens/GhostRunScreen.tsx');
 assert.ok(ghost.includes('formatRaceSeconds(showSummary.elapsed_ms)'));
 assert.ok(ghost.includes('formatRaceSeconds(run.elapsed_ms)'));
 assert.ok(ghost.includes('formatRaceSeconds(Math.max(0,elapsedMs ?? 0))'));
 assert.ok(read('src/components/race/DuelFinishScreen.tsx').includes('formatRaceSeconds(ms as number)'));
 assert.ok(read('src/screens/MapScreen.tsx').includes('formatRaceSeconds(elapsedMs)'));
});

test('route standings and live clocks round once at whole minute boundaries',()=>{
 for(const [ms,expected] of [[0,'0:00,00'],[9995,'0:10,00'],[59994,'0:59,99'],[59995,'1:00,00'],
   [599999,'10:00,00'],[5999995,'100:00,00'],[Infinity,'—'],[-1,'—']]){
  assert.equal(formatRaceClock(ms),expected);
 }
});

test('duel photo finishes remain distinguishable on both screens', async () => {
  const { duelComparison } = await import('../src/lib/raceTimeDisplay.ts');
  assert.deepEqual(duelComparison(9999,10000), {mine:'9,999 s',rival:'10,000 s',gap:'1 ms'});
  assert.deepEqual(duelComparison(10009,10000), {mine:'10,009 s',rival:'10,000 s',gap:'9 ms'});
  assert.deepEqual(duelComparison(10000,10000), {mine:'10,00 s',rival:'10,00 s',gap:null});
  assert.deepEqual(duelComparison(12235,10000), {mine:'12,24 s',rival:'10,00 s',gap:'2,24 s'});
});
