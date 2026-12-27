import test from 'node:test';
import assert from 'node:assert/strict';
import { courseHistoryReturn, closeHistorySelection, historySelection, selectedRun } from '../src/lib/historySelection.ts';
import { accountHistory } from '../src/lib/accountHistory.ts';
import { archivedPersonalTimes, calculateActivityTotals, currentLocalWeekStart, raceHistoryFromServer } from '../src/lib/runnerHistory.ts';

const now = Date.parse('2026-12-14T12:00:00Z');
const at = offset => new Date(now + offset).toISOString();
const id = 'shared-id';
const [duel] = raceHistoryFromServer('owner',
  [{duel_id:id, user_id:'owner', created_at:at(-200), time_ms:8011, steps_count:38}],
  [{id, host_user_id:'owner', challenger_user_id:'private-peer', target_distance_m:60, status:'completed'}],
  new Map([[id, [{user_id:'owner', time_ms:8011}, {user_id:'private-peer', username:'Private name', time_ms:8012}]]]));
const [archive] = archivedPersonalTimes([{id, occurred_at:at(-100), time_ms:9641, target_distance_m:50, steps_count:null}]);
const ghost = {id, created_at:at(0), user_id:'owner', target_distance_m:100, run_state:'finished',
  elapsed_ms:12560, observed_distance_m:100.3, steps_count:59, motion_permission:'granted', motion_samples:74};

test('same ID across three sources is valid, latest first, with no surplus identity or sensor fields', () => {
  const races = Object.freeze([Object.freeze(duel), Object.freeze(archive)]);
  const ghosts = Object.freeze([Object.freeze(ghost)]);
  const rows = accountHistory(races, ghosts, now);
  assert.deepEqual(rows, [
    {id, mode:'ghost', distance:100, ms:12560, created:now, steps:59, outcome:null, opponentMs:null},
    {id, mode:'archive', distance:50, ms:9641, created:now-100, steps:null, outcome:null, opponentMs:null},
    {id, mode:'duel', distance:60, ms:8011, created:now-200, steps:38, outcome:'won', opponentMs:8012},
  ]);
  rows[0].ms = 1;
  assert.equal(accountHistory(races, ghosts, now)[0].ms, 12560);
  assert.deepEqual(accountHistory(races, ghosts, now-100).map(row=>row.mode), ['archive','duel']);
  for (const invalid of [NaN, Infinity, undefined]) assert.deepEqual(accountHistory(races, ghosts, invalid), []);
});

test('duels require a complete pair and the exact millisecond outcome, at an active distance', () => {
  for (const [opponentTimeMs,outcome] of [[8010,'lost'],[8011,'tie'],[8012,'won']]) {
    const race = {...duel, distanceM:100, opponentTimeMs, outcome};
    const [row] = accountHistory([race], [], now);
    assert.equal(row.distance, 100);
    assert.equal(row.outcome, outcome);
    assert.equal(row.opponentMs, opponentTimeMs);
    assert.deepEqual(accountHistory([{...race, outcome:outcome==='won'?'tie':'won'}], [], now), []);
  }
  for (const patch of [{completed:false}, {outcome:'pending'}, {opponentUserId:null}, {opponentUserId:' '},
    {opponentTimeMs:null}, {opponentTimeMs:0}, {opponentTimeMs:Infinity}, {opponentTimeMs:8011.5},
    {archivedPersonal:true}, {archivedPersonal:'false'}]) {
    assert.deepEqual(accountHistory([{...duel, ...patch}], [], now), []);
  }
});

test('reloading a duel without a trace keeps each participant’s exact Solo reference in either pair order', () => {
  for (const [distance, hostMs, guestMs] of [[50, 7111, 7112], [60, 8004, 9015], [100, 12987, 12999]]) {
    const metadata = {id, status:'completed', target_distance_m:distance, host_user_id:'host', challenger_user_id:'guest'};
    const host = {user_id:'host', time_ms:hostMs};
    const guest = {user_id:'guest', time_ms:guestMs};
    const tiedGuest = {...guest, time_ms:hostMs};
    for (const [mine, rival, outcome] of [[host, guest, 'won'], [guest, host, 'lost'], [tiedGuest, host, 'tie']]) {
      const result = {...mine, duel_id:id, created_at:at(-200), distance_m:null, steps_count:null};
      for (const pair of [[mine,rival], [rival,mine]]) {
        const races = raceHistoryFromServer(mine.user_id, [result], [metadata], new Map([[id,pair]]));
        assert.deepEqual(accountHistory(races, [], now), [{
          id, mode:'duel', distance, ms:mine.time_ms, opponentMs:rival.time_ms,
          outcome, created:now-200, steps:null,
        }]);
      }
    }
  }
});

test('a same-ID archive or training cannot stand in for a missing or inconsistent server pair', () => {
  const mine = {user_id:'owner', time_ms:9015};
  const rival = {user_id:'peer', time_ms:8004};
  const result = {...mine, duel_id:id, created_at:at(-200)};
  const metadata = {id, status:'completed', target_distance_m:60, host_user_id:'peer', challenger_user_id:'owner'};
  const pair = [rival,mine];
  const personal = [{...archive, distanceM:60}];
  const training = [{...ghost, target_distance_m:60, observed_distance_m:60}];
  const expected = accountHistory(personal, training, now);
  assert.deepEqual(expected.map(row=>row.mode), ['ghost','archive']);
  for (const [own, duelRow, rows] of [
    [result, metadata, [rival]], [result, metadata, [mine,mine]],
    [result, metadata, [rival,{...mine, time_ms:9014}]],
    [result, metadata, [mine,{...rival, user_id:'stranger'}]],
    [{...result, ...rival}, metadata, pair],
    [result, {...metadata, status:'matched'}, pair],
    [result, {...metadata, target_distance_m:75}, pair],
  ]) {
    const races = raceHistoryFromServer('owner', [own], [duelRow], new Map([[id,rows]]));
    assert.deepEqual(accountHistory([...races, ...personal], training, now), expected);
  }
});

test('personal archives never expose a comparison or become paired results', () => {
  const decorated = {...archive, opponentName:'sensitive', opponentUserId:'private', stepsCount:0};
  assert.deepEqual(accountHistory([decorated], [], now), [
    {id, mode:'archive', distance:50, created:now-100, ms:9641, outcome:null, opponentMs:null, steps:0},
  ]);
  for (const patch of [{completed:true}, {outcome:'lost'}, {opponentTimeMs:8000}, {archivedPersonal:undefined}]) {
    assert.deepEqual(accountHistory([{...archive, ...patch}], [], now), []);
  }
});

test('invalid identifiers, dates, distances, durations and incomplete training observations are excluded', () => {
  for (const patch of [{id:''}, {id:' '}, {id:null}, {id:123}, {occurredAt:at(1)}, {occurredAt:'invalid'},
    {occurredAt:null}, {distanceM:null}, {distanceM:80}, {timeMs:null}, {timeMs:0}, {timeMs:8.5}, {timeMs:NaN}]) {
    assert.deepEqual(accountHistory([{...duel, ...patch}, {...archive, ...patch}], [], now), []);
  }
  for (const patch of [{id:''}, {created_at:at(1)}, {created_at:'invalid'}, {elapsed_ms:null}, {elapsed_ms:0},
    {elapsed_ms:3600001}, {target_distance_m:70}, {steps_count:-1}, {observed_distance_m:NaN},
    {run_state:'stopped'}, {run_state:'stopped', elapsed_ms:null}, {run_state:'running'}]) {
    assert.deepEqual(accountHistory([], [{...ghost, ...patch}], now), []);
  }
  assert.deepEqual(accountHistory([null], [undefined], now), []);
});

test('history and week omit partial training steps while keeping times, runs and distances', () => {
  const week = currentLocalWeekStart(new Date(now));
  const complete = {...ghost, id:'complete', motion_gaps:0, interrupted:false};
  for (const patch of [{motion_gaps:1}, {interrupted:true}, {motion_gaps:-1}, {motion_gaps:null},
    {interrupted:undefined}, {motion_samples:undefined}, {motion_samples:0}, {motion_samples:1.5}]) {
    const partial = {...complete, id:'partial', steps_count:1, ...patch};
    const [run] = accountHistory([], [partial], now);
    assert.equal(run.steps, null);
    assert.equal(run.ms, ghost.elapsed_ms);
    const only = calculateActivityTotals([], [partial], week, now);
    assert.equal(only.weeklySteps, null);
    assert.equal(only.weeklyStepSessions, 0);
    assert.equal(only.weeklySessions, 1);
    assert.equal(only.weeklyDistanceM, ghost.observed_distance_m);
    for (const steps_count of [0,59]) {
      const mixed = calculateActivityTotals([], [partial, {...complete,steps_count}], week, now);
      assert.equal(mixed.weeklySteps, steps_count);
      assert.equal(mixed.weeklyStepSessions, 1);
      assert.equal(mixed.weeklySessions, 2);
    }
  }
});

test('zero steps remain distinct from missing measurements, including legacy motion metadata', () => {
  for (const [patch, steps] of [
    [{motion_permission:'denied'}, null], [{motion_permission:undefined}, null],
    [{motion_samples:0}, null], [{motion_samples:-1}, null], [{motion_samples:undefined}, 59], [{motion_samples:null}, 59],
    [{steps_count:0}, 0], [{steps_count:0, motion_samples:0}, null],
  ]) {
    const [row] = accountHistory([], [{...ghost, target_distance_m:50, ...patch}], now);
    assert.equal(row.steps, steps);
  }
  for (const [stepsCount, expected] of [[null,null], [-1,null], [NaN,null], [0,0], [43,43]]) {
    assert.equal(accountHistory([{...duel, stepsCount}], [], now)[0].steps, expected);
  }
});

test('duplicates invalidate only their own mode, even if malformed, repeated or reordered', () => {
  for (const other of [{...duel, timeMs:7999}, {...duel, completed:false}, duel]) {
    for (const races of [[duel, archive, other], [other, archive, duel], [other, duel, duel, archive]]) {
      assert.deepEqual(accountHistory(races, [ghost], now).map(row=>row.mode), ['ghost','archive']);
    }
  }
  assert.deepEqual(accountHistory([archive, duel, {...archive, timeMs:0}], [ghost, {...ghost, elapsed_ms:1}], now)
    .map(row=>row.mode), ['duel']);
  assert.deepEqual(accountHistory([], [ghost, {...ghost, run_state:'stopped', elapsed_ms:null}], now), []);
});


test('profile selection is an opaque reference scoped to the most recent click and the exact login',()=>{
  const current=new AbortController(),other=new AbortController();
  const row='personal-identifier';
  const first=historySelection(current.signal,'ghost',row);
  assert.deepEqual(Object.keys(first),['historyTicket']);
  assert.equal(JSON.stringify(first).includes(row),false);
  assert.equal(selectedRun(current.signal,first).mode,'ghost');
  assert.equal(selectedRun(other.signal,first),undefined);
  assert.equal(selectedRun(current.signal,{id:row,mode:'duel'}),undefined);
  const second=historySelection(current.signal,'duel',row);
  assert.equal(selectedRun(current.signal,first),undefined);
  assert.equal(selectedRun(current.signal,second).mode,'duel');
  assert.equal(selectedRun(current.signal,second).id,row);
  assert.equal(historySelection(current.signal,'route',row),undefined);
  current.abort();
  assert.equal(selectedRun(current.signal,second),undefined);
  assert.equal(historySelection(current.signal,'duel',row),undefined);
});

test('closed history results cannot reopen through the browser stack or clear newer choices',()=>{
  const session=new AbortController().signal;
  const old=historySelection(session,'duel','a');
  const fresh=historySelection(session,'ghost','b');
  closeHistorySelection(session,old);
  assert.equal(selectedRun(session,fresh).id,'b');
  closeHistorySelection(session,fresh);
  assert.equal(selectedRun(session,fresh),undefined);
});

test('retired targets stay out of all history views, including personal and mixed rows',()=>{
  const retired=[{...duel,distanceM:75},{...archive,distanceM:75}];
  const oldGhost={...ghost,target_distance_m:75};
  assert.deepEqual(accountHistory(retired,[oldGhost],now),[]);
  assert.deepEqual(accountHistory([...retired,{...duel,id:'active'}],[oldGhost],now).map(r=>r.id),['active']);
  assert.deepEqual(retired.map(r=>r.distanceM),[75,75]);
});

test('course back navigation accepts only the two history filters, never an address', () => {
  assert.equal(courseHistoryReturn({trainingHistory:'routes'}),'/stats?routes=1');
  assert.equal(courseHistoryReturn({trainingHistory:'all'}),'/stats');
  for(const value of [null,undefined,'routes',[],{}, {trainingHistory:'/routes?run=1'},
    {trainingHistory:'https://example.invalid'}, {trainingHistory:['routes']}])
    assert.equal(courseHistoryReturn(value),undefined);
});
