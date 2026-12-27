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

// Half-second fixes against a 6 m/s lane. Offsets describe the signed
// lead at each observation, before any presentation easing.
function passLane(distance,offset=()=>0,first=500){
  const rows=[[0,0]]
  for(let ms=first;;ms+=500){
    const m=ms*.006+offset(ms)
    if(m>=distance)break
    rows.push([ms,m])
  }
  const [ms,m]=rows.at(-1)
  return run(...rows,[ms+Math.round((distance-m)/.006),distance])
}
const fading=ms=>Math.min(2,ms*.002)-Math.max(0,Math.min(ms-4000,1500))*.003
function expectPass(distance,a,b,expected){
  for(const [x,y] of [[a,b],[b,a]]){
    const pair=replayComparison(distance,x,y)
    assert.ok(pair)
    assert.equal(pair.passMs,expected)
  }
}

test('jump to the first sustained pass on staggered raw lanes, independent of side and eventual winner',()=>{
  for(const distance of [50,60,100]){
    const b=passLane(distance,undefined,200)
    const a=passLane(distance,fading)
    // At 4 s the lead is 2 m, then closes at 3 m/s until 5.5 s.
    expectPass(distance,a,b,4667)
    const pair=replayComparison(distance,a,b)
    assert.equal(pair.at(4000).leader,'own')
    assert.equal(pair.at(5500).leader,'rival')
    assert.equal(pair.at(pair.passMs).leader,null)
    const comeback=passLane(distance,ms=>fading(ms)+Math.max(0,Math.min(ms-6500,1000))*.004)
    assert.equal(replayComparison(distance,comeback,b).winner,'own')
    expectPass(distance,comeback,b,4667)
  }
})

test('each metre lead needs half a second and the intervening change must fit in two seconds',()=>{
  const b=passLane(60)
  const check=(offsets,expected)=>expectPass(60,passLane(60,ms=>offsets[(ms-3000)/500]??0),b,expected)
  check([1,1,.5,0,-.5,-1,-1],4500)
  check([.999,.999,.5,0,-.5,-1,-1],null)
  check([1,1,.5,0,-.5,-.999,-.999],null)
  check([0,1,.5,0,-.5,-1,-1],null)
  check([1,1,.5,0,-.5,-1,0],null)
  check([1,1,.6,.2,-.2,-.6,-1,-1],null)
  expectPass(60,b,structuredClone(b),null)
})

test('the pass excludes the launch, a synthetic finish supporting the lead, and a brief pass back',()=>{
  const early=passLane(50,ms=>ms<=1500?1.5:-1)
  expectPass(50,early,passLane(50),null)
  const tail=passLane(50,ms=>ms<=7000?1:ms===7500?0:ms===8000?-1.5:-3)
  const line=passLane(50)
  // Only the added finish point could extend the new lead to 500 ms.
  line.timeMs=line.points.at(-1).ms=8500
  expectPass(50,line,tail,null)
  const b=passLane(60,undefined,200)
  // Two extra fixes between the other lane's 4.5 s and 5 s observations
  // briefly reverse the lead twice. Both lanes still move forward.
  b.points.splice(b.points.findIndex(p=>p.ms===4700),0,{ms:4550,m:27.8},{ms:4660,m:27.85})
  expectPass(60,passLane(60,fading),b,null)
})

test('a delayed launch excludes an eased crossing but preserves the next supported pass',()=>{
  const hold=[[0,0],[500,0],[1000,0],[1500,0],[2000,0]]
  const a=[...hold,[2500,4],[3000,7],[3500,8.5],[4000,10.5]]
  const b=[...hold,[2500,2.5],[3000,6],[3500,10.5],[4000,14.5]]
  const ahead=run(...a,[4500,12.5],[6500,26],[8500,40],[10000,50])
  const behind=run(...b,[4500,18.5],[6500,32],[8500,46],[9100,50])
  // The raw lanes meet at 3167 ms, but the rendered launch still has a leader.
  assert.equal(replayComparison(50,ahead,behind).at(3167).leader,'own')
  expectPass(50,ahead,behind,null)
  // The longer launch ends at 4000 ms. The next 500 ms establish the lead.
  const comeback=run(...a,[4500,15.5],[5000,20.5],[5500,25.5],[7500,37.5],[9500,50])
  const fading=run(...b,[4500,16.5],[5000,18.5],[5500,21.5],[7500,34],[9500,46],[10200,50])
  expectPass(50,comeback,fading,4667)
  assert.equal(replayComparison(50,comeback,fading).at(4667).leader,null)
})

test('a pass needs forward fixes at most 600 ms apart and at most 12 m/s on both lanes',()=>{
  const a=passLane(60,fading)
  for(const gap of [600,601]){
    const b=passLane(60,undefined,200)
    const ms=4200+gap
    Object.assign(b.points.find(p=>p.ms===4700),{ms,m:ms*.006})
    expectPass(60,a,b,gap===600?4667:null)
  }
  for(const m of [25.2,25.1,26.4,26.41]){
    const b=passLane(60,undefined,200)
    // At 12 m/s the extra knot moves the crossing to 4633.33 ms.
    // A hold, reversal or 12.1 m/s step instead rules out the jump.
    b.points.splice(b.points.findIndex(p=>p.ms===4700),0,{ms:4300,m})
    expectPass(60,a,b,m===26.4?4633:null)
  }
})

test('decimal distance rounding at exactly 12 m/s does not hide a pass',()=>{
  for(const m of [28.8,28.80001]){
    const b=passLane(60)
    b.points.splice(10,0,{ms:4650,m})
    expectPass(60,passLane(60,fading),b,m===28.8?4556:null)
  }
})

test('each lane can seek its own crossing and retains both runners on the same clock',()=>{
  for(const [a,b] of [[own,rival],[rival,own]]){
    const pair=replayComparison(50,a,b)
    for(const [side,trace] of [['own',a],['rival',b]]){
      const meters=side+'M'
      assert.equal(pair.timeAt(side,NaN),null)
      assert.equal(pair.timeAt(side,0),0)
      assert.equal(pair.timeAt(side,50),trace.timeMs)
      for(const {m,ms} of trace.points){
        assert.equal(pair.timeAt(side,m),ms)
        assert.equal(pair.at(ms)[meters],m)
      }
      for(const t of [50,200,300,450,1500,3000,5000,6200]){
        const sample=pair.at(t)
        const stamp=pair.timeAt(side,sample[meters])
        assert.equal(stamp,t)
        assert.deepEqual(pair.at(stamp),sample)
      }
    }
    assert.notEqual(pair.timeAt('own',25),pair.timeAt('rival',25))
    assert.equal(pair.at(pair.timeAt('own',50)).rivalM===50,a.timeMs>=b.timeMs)
  }
})

test('dragging the second lane selects its first crossing through a hold and a retreat',()=>{
  const alternate=run([0,0],[1000,3],[3000,18],[4000,18],[5000,16],[6000,24],[9000,50])
  const pair=replayComparison(50,own,alternate)
  assert.equal(pair.timeAt('rival',18),3000)
  assert.equal(pair.timeAt('rival',20),5500)
  assert.equal(pair.at(pair.timeAt('rival',20)).ownM,41.5)
  assert.equal(pair.at(5000).rivalM,16)
})
