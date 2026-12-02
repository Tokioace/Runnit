import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatRaceSeconds, raceCentiseconds } from '../src/lib/raceTimeDisplay.ts';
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
