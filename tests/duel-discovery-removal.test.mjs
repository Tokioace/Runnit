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
    const body = source.split('const ' + name + ' =')[1].split('}, [authUser?.id, removeDuelFromLocalDiscovery')[0];
    const removal = body.indexOf('removeDuelFromLocalDiscovery(' + id + ')');
    assert.ok(removal > 0, name);
    assert.equal(body.includes('setRegionalRuns('), regional, name);
    if (regional) assert.ok(body.indexOf('setRegionalRuns(') < removal, name);
    assert.ok(!body.includes('setHostedOpenDuels('), name);
  }
});

test('terminal transitions clear only overlays belonging to the target duel', () => {
  const helper = source.split('const clearDuelLobbyOverlays =')[1].split('}, []);')[0];
  assert.match(helper, /setMatchOverlay\(previous => previous\?\.duelId === duelId \? null : previous\)/);
  assert.match(helper, /setMatchedDuel\(previous => previous\?\.id === duelId \? null : previous\)/);
  for (const [name,id] of [['clearAbortedDuel','duelId'],['closeCompletedDuel','duelId'],['showCompletedDuel','row.id']]) {
    const body = source.split('const ' + name + ' =')[1].split('}, [authUser?.id')[0];
    assert.ok(body.includes('clearDuelLobbyOverlays(' + id + ')'), name);
    assert.ok(body.indexOf('clearLocalFinishState(') < body.indexOf('clearDuelLobbyOverlays('), name);
    assert.ok(body.indexOf('clearDuelLobbyOverlays(') < body.indexOf('setDismissedMatchId(null)'), name);
  }
});

test('local finish cleanup preserves payloads for other duels', () => {
  const helper = source.split('const clearLocalFinishState =')[1].split('}, []);')[0];
  assert.match(helper, /if \(latestFinishPayloadRef.current\?\.duelId === duelId\) latestFinishPayloadRef.current = null;\s*setFinishSubmissionError\(null\);/);
  for (const [name,id] of [['clearAbortedDuel','duelId'],['closeCompletedDuel','duelId'],['showCompletedDuel','row.id']]) {
    const body = source.split('const ' + name + ' =')[1].split('}, [authUser?.id')[0];
    const forget = body.indexOf('forgetPendingFinish(authUser.id, ' + id + ')');
    const clear = body.indexOf('clearLocalFinishState(' + id + ')');
    assert.ok(forget >= 0 && clear > forget, name);
    assert.ok(clear < body.indexOf('clearDuelLobbyOverlays('), name);
  }
});

test('abort and dismissal reset only the matching non-idle race', () => {
  const helper = source.split('const resetRaceForDuel =')[1].split('}, []);')[0];
  assert.match(helper, /setRace\(previous => previous.status !== 'idle' && previous.duelId === duelId\s*\? \{ status: 'idle' \} : previous\);/);
  for (const name of ['clearAbortedDuel','closeCompletedDuel']) {
    const body = source.split('const ' + name + ' =')[1].split('}, [authUser?.id')[0];
    assert.ok(body.indexOf('clearDuelLobbyOverlays(') < body.indexOf('resetRaceForDuel(duelId)'), name);
    assert.ok(body.indexOf('resetRaceForDuel(duelId)') < body.indexOf('removeDuelFromLocalDiscovery('), name);
  }
  const completed = source.split('const showCompletedDuel =')[1].split('}, [authUser?.id')[0];
  assert.ok(!completed.includes('resetRaceForDuel('));
});
