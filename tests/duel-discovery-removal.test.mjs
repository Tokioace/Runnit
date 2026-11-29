import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/screens/MapScreen.tsx', import.meta.url), 'utf8');
test('duel transitions share local discovery removal without moving regional cleanup', () => {
  const helper = source.split('const removeDuelFromLocalDiscovery =')[1].split('}, []);')[0];
  assert.match(helper, /setOpenRuns\(previous => previous\.filter\(run => run\.id !== duelId\)\)/);
  assert.match(helper, /setHostedOpenDuels\(previous => previous\.filter\(run => run\.id !== duelId\)\)/);
  for (const [name, id, regional] of [
    ['clearAbortedDuel', 'duelId', true],
    ['showCompletedDuel', 'row.id', true],
    ['closeCompletedDuel', 'duelId', false],
    ['applyMatchedDuel', 'row.id', true],
  ]) {
    const body = source.split('const ' + name + ' =')[1].split('}, [authUser?.id, removeDuelFromLocalDiscovery]);')[0];
    const removal = body.indexOf('removeDuelFromLocalDiscovery(' + id + ')');
    assert.ok(removal > 0, name);
    assert.equal(body.includes('setRegionalRuns('), regional, name);
    if (regional) assert.ok(body.indexOf('setRegionalRuns(') < removal, name);
    assert.ok(!body.includes('setHostedOpenDuels('), name);
  }
});
