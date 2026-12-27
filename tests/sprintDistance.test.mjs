import test from 'node:test';
import assert from 'node:assert/strict';
import { isSprintDistance, isRecordedDistance, requestedSprint, SPRINT_DISTANCES,
  sprintHomePath, sprintLoginChoice } from '../src/lib/sprintDistance.ts';
import { createGpsSprint } from '../src/lib/sprintGps.ts';
import { calculateActivityTotals, hasValidGhostHistoryMeasurements } from '../src/lib/runnerHistory.ts';
import { createGhostNativePreparation } from '../src/lib/ghostNativePreparation.ts';

test('strict active distances, 75 only as history, query cannot arm unsupported values', async () => {
  assert.deepEqual(SPRINT_DISTANCES,[50,60,100]);
  for (const distance of SPRINT_DISTANCES) {
    assert.equal(requestedSprint('?mode=ghost&distance='+distance),distance);
    assert.equal(createGpsSprint(distance,0).targetMeters,distance);
    assert.equal(isRecordedDistance(distance),true);
  }
  assert.equal(isRecordedDistance(75),true);
  assert.equal(isSprintDistance(75),false);
  assert.throws(()=>createGpsSprint(75,0),/Unsupported/);
  assert.equal(requestedSprint('?distance=75'),50);
  for (const d of ['60',60.1,70,null,undefined,NaN]) assert.equal(isRecordedDistance(d),false);
  let armCount=0;
  const native=createGhostNativePreparation({
    start:async()=>({runId:'probe'}),arm:async()=>{armCount++},stop:async()=>null
  });
  await native.prepare();
  assert.equal(await native.arm(75),null);
  assert.equal(armCount,0);
  native.close();
});

test('login keeps the selected Solo or Ghost distance on return to Home', () => {
  for (const mode of ['solo', 'ghost']) {
    for (const distance of SPRINT_DISTANCES) {
      const home = `/home?distance=${distance}&mode=${mode}`;
      assert.equal(sprintHomePath(distance, mode), home);
      assert.deepEqual(sprintLoginChoice(`/ghost-run?mode=${mode}&distance=${distance}`), { mode, distance, home });
    }
  }
});

test('login only accepts an exact sprint path and Home never inherits foreign data', () => {
  const solo = '/ghost-run?mode=solo&distance=60';
  for (const path of [
    undefined, '', '/home', '/ghost-run?mode=solo', '/ghost-run?distance=60&mode=solo',
    '/ghost-run?mode=ghost&distance=050', '/ghost-run?mode=solo&distance=75',
    '/ghost-run?mode=duel&distance=60', 'https://example.org' + solo,
    solo + '&distance=100', solo + '&mode=ghost', solo + '&start=1',
    solo + '&runner=other', solo + '&lat=1&lng=2', solo + '#invite'
  ]) assert.equal(sprintLoginChoice(path), null, String(path));
  for (const [distance, mode] of [
    [75, 'solo'], ['60', 'ghost'], ['50&runner=other', 'solo'],
    [60, 'duel'], [100, 'ghost&start=1'], [50, undefined]
  ]) assert.equal(sprintHomePath(distance, mode), '/home');
});

test('legacy storage cannot contribute to current private or paired totals',()=>{
  const at='2026-10-10T00:00:00Z';
  const runs=[60,75].map(distanceM=>({completed:true,timeMs:100*distanceM,distanceM,occurredAt:at}));
  const ghosts=[60,75].map(target_distance_m=>({run_state:'finished',created_at:at,steps_count:30,
    observed_distance_m:target_distance_m,target_distance_m,elapsed_ms:110*target_distance_m}));
  assert.equal(hasValidGhostHistoryMeasurements(ghosts),true);
  const totals=calculateActivityTotals(runs,ghosts,Date.parse(at));
  assert.equal(totals.best60Ms,6000);
  assert.equal(totals.recordedSessions,2);
  assert.equal(totals.weeklySessions,2);
  assert.equal(totals.weeklyDistanceM,60);
  assert.ok(!('best75Ms' in totals));
  assert.deepEqual(totals.ghostBestTimes,{50:null,60:6600,100:null});
  assert.equal(calculateActivityTotals([runs[1]],[ghosts[1]],Date.parse(at)).best60Ms,null);
});
