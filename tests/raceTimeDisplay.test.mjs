import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatRaceClock, formatRaceSeconds, raceCentiseconds, routeGhostGap, trainingTime } from '../src/lib/raceTimeDisplay.ts';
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
 assert.ok(ghost.includes('trainingTime(run.elapsed_ms)'));
 assert.ok(ghost.includes('formatRaceSeconds(Math.max(0,elapsedMs ?? 0))'));
 assert.ok(read('src/components/race/DuelFinishScreen.tsx').includes('formatRaceSeconds(ms as number)'));
 assert.ok(read('src/screens/MapScreen.tsx').includes('formatRaceSeconds(elapsedMs)'));
});

test('history, the start console and recovered training receipts can show adjacent saved times',()=>{
  assert.equal(trainingTime(8120),'8,12 s');
  assert.equal(trainingTime(8123),'8,123 s');
  assert.equal(trainingTime(8124),'8,124 s');
  assert.equal(trainingTime(14727),'14,727 s');
  assert.equal(trainingTime(120001),'120,001 s');
});

test('route standings and live clocks round once at whole minute boundaries',()=>{
 for(const [ms,expected] of [[0,'0:00,00'],[9995,'0:10,00'],[59994,'0:59,99'],[59995,'1:00,00'],
   [599999,'10:00,00'],[5999995,'100:00,00'],[Infinity,'—'],[-1,'—']]){
  assert.equal(formatRaceClock(ms),expected);
 }
});

test('training compares displayed GPS clocks without inventing a tie or a missing ghost',()=>{
  for (const missing of [null,undefined,0,-1,NaN,Infinity]) {
    assert.equal(routeGhostGap(missing,18000),null);
    assert.equal(routeGhostGap(18000,missing),null);
  }
  assert.equal(routeGhostGap(10800,18000),'7,20 s schneller als dein Ghost');
  assert.equal(routeGhostGap(18000,10800),'7,20 s langsamer als dein Ghost');
  assert.equal(routeGhostGap(18000,18000),'Gleiche Zeit wie dein Ghost');
  assert.equal(routeGhostGap(17999,18004),'Gleiche Anzeige wie dein Ghost');
  assert.equal(routeGhostGap(59994,60005),'0,02 s schneller als dein Ghost');
  assert.equal(routeGhostGap(70000,10000),'1:00,00 min langsamer als dein Ghost');
});

test('duel photo finishes remain distinguishable on both screens', async () => {
  const { duelComparison } = await import('../src/lib/raceTimeDisplay.ts');
  assert.deepEqual(duelComparison(9999,10000), {mine:'9,999 s',rival:'10,000 s',gap:'1 ms'});
  assert.deepEqual(duelComparison(10009,10000), {mine:'10,009 s',rival:'10,000 s',gap:'9 ms'});
  assert.deepEqual(duelComparison(10000,10000), {mine:'10,00 s',rival:'10,00 s',gap:null});
  assert.deepEqual(duelComparison(12235,10000), {mine:'12,24 s',rival:'10,00 s',gap:'2,24 s'});
});

test('displayed 1v1 margins match both finish times across rounding boundaries', async () => {
  const {duelComparison, comparisonSeconds} = await import('../src/lib/raceTimeDisplay.ts');
  assert.deepEqual(duelComparison(10004,10015), {mine:'10,004 s',rival:'10,015 s',gap:'11 ms'});
  assert.deepEqual(duelComparison(10011,10000), {mine:'10,011 s',rival:'10,000 s',gap:'11 ms'});
  assert.deepEqual(duelComparison(11015,10004), {mine:'11,015 s',rival:'10,004 s',gap:'1,011 s'});
  assert.equal(comparisonSeconds(11015,10004)(11015),'11,015 s');
  assert.equal(comparisonSeconds(11015,null)(11015),'11,02 s');
  const millis = s => Math.round(parseFloat(s.replace(',','.')) * (s.endsWith(' ms') ? 1 : 1000));
  for (let a=9995; a<10005; a++) for (let b=9990; b<=11020; b++) {
    const {mine,rival,gap}=duelComparison(a,b);
    assert.equal(Math.abs(millis(mine)-millis(rival)),gap===null?0:millis(gap));
  }
});

test('duel replay precision follows confirmed results without any trace sharing',async()=>{
  const {preciseDuelFinish,duelComparison,comparisonClock}=await import('../src/lib/raceTimeDisplay.ts');
  for(const [a,b,precise] of [[8004,8015,true],[8001,8002,true],[8004,8004,false],[8010,8030,false],
    [8004,9015,true],[8004,9004,false],[8500,9512,false]]){
    for(const [mine,rival] of [[a,b],[b,a]]){
      assert.equal(preciseDuelFinish(mine,rival),precise);
      assert.equal(comparisonClock(precise)(mine),duelComparison(mine,rival).mine);
    }
  }
  for(const missing of [undefined,null,0,-1,'8004',8004.5,NaN,Infinity])
    assert.equal(preciseDuelFinish(8001,missing),false);
});
