import test from 'node:test';
import assert from 'node:assert/strict';
import { monthCup } from '../src/lib/monthCup.ts';
import { accountSprintProfile } from '../src/lib/accountSprintProfile.ts';

const local = (day, month=3, year=2026, h=12, m=0) => new Date(year, month-1, day, h, m).getTime();
const run = (at, ms=11123, distance=100, mode='ghost') => ({at, ms, distance, mode});

test('Month cup counts a local day once across modes and retains the best finish after day three',()=>{
  const rows = [
    run(local(11),10321), run(local(8,3,2026,23,59)), run(local(11),11567,100,'duel'),
    run(local(9,3,2026,0,1),11987), run(local(21),10001), run(local(1),6900,50),
  ];
  const before = monthCup(rows,100,local(11));
  assert.deepEqual(before.dates,[8,9,11]);
  assert.equal(before.earned,true);
  assert.equal(before.best,10321);
  assert.equal(before.today,true);
  const after = monthCup(rows,100,local(22));
  assert.equal(after.today,false);
  assert.equal(after.days,3);
  assert.equal(after.best,10001);
  assert.deepEqual(monthCup(rows,50,local(22)).dates,[1]);
  assert.equal(monthCup(rows,60,local(22)).best,null);
});

test('Calendar reset separates years and keeps only earned trophies from loaded months, newest first',()=>{
  const rows = [1,11,12].flatMap(month=>[1,2,3].map(d=>run(local(d,month),12340-d)));
  rows.push(run(local(4,8)),run(local(2,8)),run(local(1,1,2027,0,1)));
  const end = monthCup(rows,100,local(31,12,2026,23,59));
  assert.equal(end.earned,true);
  assert.equal(end.previous.length,2);
  const fresh = monthCup(rows,100,local(1,1,2027,0));
  assert.equal(fresh.days,0);
  assert.equal(fresh.earned,false);
  assert.deepEqual(fresh.previous,[12,11,1].map(m=>({month:local(1,m,2026,0),best:12337})));
  assert.equal(monthCup(rows,100,local(1,1,2027)).days,1);
  assert.deepEqual(monthCup([],100,local(1,1,2027)).previous,[]);
});

test('Month-end hints respect leap years and do not suggest another day when it cannot count',()=>{
  assert.equal(monthCup([],100,local(27,2,2028)).possible,true);
  assert.equal(monthCup([],100,local(27,2,2027)).possible,false);
  const rows = [run(local(1)),run(local(31))];
  assert.equal(monthCup(rows,100,local(30)).possible,true);
  assert.equal(monthCup(rows,100,local(31)).possible,false);
  assert.equal(monthCup([...rows,run(local(29))],100,local(31)).possible,true);
});

test('Only supported sprint records with usable clocks can count',()=>{
  const rows = [
    run(local(1),11000,75),run(local(2),-10),run(local(3),NaN),run(local(4),11.5),
    run(local(5),8765,100,'route'),{...run(local(6)),routeId:'course'},run(local(7),10000,100,'arcade'),
    run(NaN),run(undefined),run(local(21)),run(local(20)+1),
  ];
  for (const distance of [50,60,75,100]) {
    const state = monthCup(rows,distance,local(20));
    assert.equal(state.days,0);
    assert.equal(state.best,null);
    assert.equal(state.previous.length,0);
  }
  assert.equal(monthCup([run(local(1))],100,NaN).days,0);
});

test('Account projection excludes interrupted training, archived duels and pending finishes',()=>{
  const duel = {completed:true,distanceM:60,timeMs:8456};
  const ghost = {target_distance_m:60,elapsed_ms:8101};
  const stamp = d=>new Date(local(d)).toISOString();
  const now = local(12);
  const profile = accountSprintProfile([
    {...duel,id:'one',occurredAt:stamp(1)},
    {...duel,id:'two',occurredAt:stamp(2),archivedPersonal:true},
    {...duel,id:'three',occurredAt:stamp(3),completed:false},
  ],[
    {...ghost,id:'one',created_at:stamp(4),run_state:'finished'},
    {...ghost,id:'two',created_at:stamp(5),run_state:'stopped',elapsed_ms:null},
    {...ghost,id:'three',created_at:stamp(6),run_state:'finished',interrupted:true,elapsed_ms:7900},
  ],now);
  assert.equal(profile.records[60],7900,'Do not erase a historical time from the profile');
  const snapshot = structuredClone(profile);
  const state = monthCup(profile.recent,60,now);
  assert.deepEqual(state.dates,[1,4]);
  assert.equal(state.earned,false);
  assert.equal(state.best,8101);
  assert.deepEqual(profile,snapshot);
});
