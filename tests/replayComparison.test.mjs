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

test('only the illustration holds the closest post-finish position on GPS reversals and seeks',()=>{
  const late=run([0,0],[2000,12],[4000,28],[6000,49],[6500,46],[6750,45],[7000,48],
    [7250,48],[7500,47],[8000,50])
  for(const [a,b] of [[own,late],[late,own]]){
    const pair=replayComparison(50,a,b)
    assert.equal(pair.at(6499).finishRemainingM,null)
    for(const [t,gap,visible] of [[6500,4,4],[6750,5,4],[6875,3.5,3.5],[7000,2,2],
      [7250,2,2],[7500,3,2],[7750,1.5,1.5],[8000,0,0],[7500,3,2],[6750,5,4],[6500,4,4]]){
      assert.equal(pair.at(t).gapM,gap)
      assert.equal(pair.at(t).finishRemainingM,visible)
    }
  }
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

test('a tie, a double pass or a widening gap cancels the chase in either lane',()=>{
  const ahead=run([0,0],[500,4],[1000,5],[1500,9],[3500,25],[5500,42],[6500,50])
  for(const m of [5,6,4.8]){
    const behind=run([0,0],[500,1],[1000,m],[1500,8],[3500,24],[5500,40],[7000,50])
    for(const [a,b] of [[ahead,behind],[behind,ahead]]){
      const frame=replayComparison(50,a,b).at(1500)
      assert.equal(frame.gapM,1)
      assert.equal(Math.abs(frame.ownSpeedMps-frame.rivalSpeedMps),2)
      assert.equal(frame.closing,null)
    }
  }
})

test('check staggered observations on both traces even when the lead has recovered',()=>{
  const ahead=run([0,0],[500,4],[900,5.6],[1400,7.6],[1500,8],[3500,25],[5500,42],[6500,50])
  const behind=run([0,0],[500,1],[1000,6.1],[1100,6.2],[1500,7.8],[3500,24],[5500,40],[7000,50])
  for(const [a,b] of [[ahead,behind],[behind,ahead]]){
    const pair=replayComparison(50,a,b)
    assert.equal(pair.at(1500).closing,null)
  }
})

test('staggered observations tolerate a rounding ripple but not a sub-metre gain',()=>{
  const ahead=run([0,0],[500,4],[900,6],[1400,8.5],[1500,9],[3500,25],[5500,42],[6500,50])
  const behind=m=>run([0,0],[500,1],[1000,3.5-1e-12],[1500,m],[3500,23],[5500,40],[7000,50])
  assert.equal(replayComparison(50,ahead,behind(7)).at(1500).closing,'rival')
  assert.equal(replayComparison(50,ahead,behind(6.999)).at(1500).closing,null)
})

test('an exact one metre gain survives launch easing, decimal rounding and backwards seeks',()=>{
  const ahead=run([0,0],[500,3.1],[1000,5.1],[1500,7.1],[2000,10.1],[4000,27],[6000,43],[7000,50])
  const behind=run([0,0],[500,1.2],[1000,3.7],[1500,6.2],[2000,9.7],[4000,24],[6000,40],[7400,50])
  const pair=replayComparison(50,ahead,behind)
  for(const t of [1500,1750,1900,2000,1700.25,1500])assert.equal(pair.at(t).closing,'rival')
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

test('a decimal tenth is a lead in both directions, a smaller gap stays level',()=>{
  const trace=m=>run([0,0],[500,3],[1000,m],[3000,24],[5000,42],[6000,50])
  assert.equal(replayComparison(50,trace(7),trace(6.9)).at(1000).leader,'own')
  assert.equal(replayComparison(50,trace(6.9),trace(7)).at(1000).leader,'rival')
  assert.equal(replayComparison(50,trace(7),trace(6.901)).at(1000).leader,null)
})

test('the eased launch can suppress a visibly contradictory pursuit cue',()=>{
  const ahead=run([0,0],[500,3],[1000,4],[1500,6],[2000,10],[4000,28],[6000,46],[7000,50])
  const behind=run([0,0],[500,1],[1000,3],[1500,5],[2000,6],[4000,24],[6000,42],[7000,50])
  for(const [a,b] of [[ahead,behind],[behind,ahead]]){
    const pair=replayComparison(50,a,b)
    assert.ok(pair.at(1400).gapM<pair.at(1500).gapM)
    assert.equal(pair.at(1500).closing,null)
  }
})
