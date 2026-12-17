import test from 'node:test'
import assert from 'node:assert/strict'
import { replayComparison } from '../src/street/motion/replayComparison.ts'
import { replayLaunch } from '../src/street/motion/replayLaunch.ts'
import { atTime } from '../src/street/geometry.ts'

const run=(...rows)=>({timeMs:rows.at(-1)[0],points:rows.map(([ms,m])=>({ms,m}))})
const own=run([0,0],[500,1],[1000,3],[1500,6],[2000,10],[4000,28],[6000,46],[6500,50])
const rival=run([0,0],[500,2],[1000,5],[1500,7],[2000,8],[4000,24],[6000,42],[7000,50])

test('both lanes reuse the replay launch from GO on repeated and backwards seeks',()=>{
  const comparison=replayComparison(50,own,rival)
  const meters=(trace,t)=>replayLaunch(trace.points)?.metersAt(t)??atTime(trace.points,t)
  assert.equal(comparison.at(-780).ownM,0)
  assert.equal(comparison.at(-780).rivalM,0)
  for(const ms of [0,250,500,750,3350.25,6500,7500,1750,0,250]){
    const frame=comparison.at(ms)
    assert.equal(frame.ownM,meters(own,ms))
    assert.equal(frame.rivalM,meters(rival,ms))
    assert.equal(frame.gapM,Math.abs(frame.ownM-frame.rivalM))
  }
  assert.equal(comparison.at(250).interpolated,true)
  assert.equal(comparison.at(500).interpolated,false)
})

test('first finish gap survives the second finish, independent of which lane won',()=>{
  for(const [a,b,side] of [[own,rival,'own'],[rival,own,'rival']]){
    const pair=replayComparison(50,a,b)
    assert.equal(pair.winner,side)
    assert.equal(pair.firstFinishMs,6500)
    assert.equal(pair.durationMs,7000)
    assert.equal(pair.at(6500).leader,side)
    assert.equal(pair.at(6500).gapM,4)
    assert.equal(pair.at(6750).gapM,2)
    assert.equal(pair.at(7000).gapM,0)
    assert.equal(pair.at(7000).leader,null)
    assert.equal(pair.finishGapM,4)
    assert.equal(pair.finishInterpolated,true)
    assert.equal(pair.finishSparse,true)
  }
  const tie=replayComparison(50,own,structuredClone(own))
  assert.equal(tie.winner,null)
  assert.equal(tie.finishGapM,0)
  assert.equal(tie.finishInterpolated,false)
})

test('the chase uses two supported raw progress windows, never the eased launch derivative',()=>{
  const pair=replayComparison(50,own,rival)
  assert.equal(pair.at(1000).ownSpeedMps,null)
  const frame=pair.at(1500)
  assert.equal(frame.ownSpeedMps,5)
  assert.equal(frame.rivalSpeedMps,5)
  assert.equal(frame.closing,null)
  assert.equal(frame.leader,'rival')
  assert.equal(pair.at(2000).leader,'own')
  assert.equal(pair.at(2000).closing,null)
  const chasing=run([0,0],[500,1],[1000,2],[1500,4],[2000,7],[4000,22],[6000,40],[7500,50])
  assert.equal(replayComparison(50,chasing,rival).at(2000).closing,'own')
  assert.equal(replayComparison(50,rival,chasing).at(2000).closing,'rival')
  assert.equal(pair.at(3300).sparse,true)
  assert.equal(pair.at(3300).closing,null)
  assert.equal(pair.at(3300).ownSpeedMps,null)
  assert.equal(pair.at(6500).ownSpeedMps,null)
})

test('holds, reversals and suspect jumps are preserved but unsupported as pace evidence',()=>{
  for(const m of [3,2,12]){
    const altered=structuredClone(own)
    altered.points[3].m=m
    const frame=replayComparison(50,altered,rival).at(1500)
    assert.equal(frame.ownM,m)
    assert.equal(frame.ownSpeedMps,null)
    assert.equal(frame.closing,null)
  }
})

// Four and then (4 + gain) metres per second. Include a 600 ms sample gap
// in each window to exercise jitter around the nominal 500 ms cadence.
const trend=gain=>run([0,0],[500,1],[1100,3],[1500,5],[1900,7],[2500,9+gain],
  [3000,14],[5000,31],[7000,50])

test('relative tempo trend needs both a positive rise and a full 1 m/s advantage in the rise',()=>{
  const pair=replayComparison(50,trend(1),trend(0))
  assert.equal(pair.at(2499).gaining,null)
  const frame=pair.at(2500)
  assert.equal(frame.sparse,false)
  assert.equal(frame.ownSpeedMps,5)
  assert.equal(frame.rivalSpeedMps,4)
  assert.equal(frame.gaining,'own')
  assert.equal(frame.closing,null)
  assert.equal(replayComparison(50,trend(1),trend(2)).at(2500).gaining,'rival')
  for(const [a,b] of [[1,1],[1.9,1],[.9,-1],[0,-1]]){
    assert.equal(replayComparison(50,trend(a),trend(b)).at(2500).gaining,null)
  }
  assert.equal(pair.at(7000).gaining,null)
  assert.deepEqual(pair.at(2500),frame)
})

test('one unsupported interval in either window or lane suppresses the relative trend',()=>{
  for(const [index,changes] of [[2,{ms:1101}],[4,{ms:1899}],[2,{m:1}],[4,{m:4}],[2,{m:9}]]){
    const suspect=trend(0)
    Object.assign(suspect.points[index],changes)
    for(const [a,b] of [[trend(1),suspect],[suspect,trend(1)]]){
      assert.equal(replayComparison(50,a,b).at(2500).gaining,null)
    }
  }
})

test('reject wrong distance, endpoints alone, stale gaps, missing or repeated finishes',()=>{
  for(const invalid of [null,{timeMs:7000},run([0,0],[7000,50]),run([0,0],[3001,20],[5000,50]),
    run([0,0],[2500,20],[5000,50],[6000,50]),run([0,0],[2500,20],[5000,49])]){
    assert.equal(replayComparison(50,own,invalid),null)
    assert.equal(replayComparison(50,invalid,rival),null)
  }
  assert.equal(replayComparison(60,own,rival),null)
})

test('snapshot independent of mutable account inputs without persisting or forwarding metadata',()=>{
  const previous=structuredClone(own)
  previous.points[1].private='not replay data'
  const pair=replayComparison(50,previous,rival)
  previous.points[1].m=30
  assert.equal(pair.at(500).ownM,1)
  assert.doesNotMatch(JSON.stringify([pair,pair.at(500)]),/private|not replay data|points/)
})
