import test from 'node:test'
import assert from 'node:assert/strict'
import { replayLaunch } from '../src/street/motion/replayLaunch.ts'
import { atTime } from '../src/street/geometry.ts'
import { teamStride } from '../src/street/motion/studio/teamStride.ts'

const trace=(...rows)=>rows.map(([ms,m])=>({ms,m}))

test('sparse launch eases out of set and rejoins the trace at its original speed',()=>{
  const points=trace([0,0],[1000,5],[2200,14],[12000,100])
  const launch=replayLaunch(points)
  const meters=t=>launch.metersAt(t)??atTime(points,t)
  assert.ok(meters(1)<.00002)
  assert.equal(meters(400),1.5)
  assert.equal(meters(800),4)
  assert.ok(Math.abs(meters(801)+meters(799)-2*meters(800))<.00001)
  for(let t=1;t<=800;t++){
    const advance=meters(t)-meters(t-1)
    assert.ok(advance>0&&advance<=.005*4/3)
  }
})

test('illustration never shifts a fix, hold, later reversal or quarter split',()=>{
  for(const distance of [50,60,75,100]){
    const points=trace([0,0],[800,0],[3000,30],[4000,30],[4800,24],[6500,0],[8000,7],[15000,distance])
    const launch=replayLaunch(points)
    for(const {ms,m} of points){
      assert.equal(launch.metersAt(ms),undefined)
      assert.equal(atTime(points,ms),m)
    }
    assert.equal(launch.metersAt(799),undefined)
    assert.ok(launch.metersAt(820)>0)
    assert.equal(launch.metersAt(1200),undefined)
    for(let t=3000;t<=15000;t+=25)assert.equal(launch.metersAt(t),undefined)
    for(let i=0;i<=4;i++)assert.equal(launch.timeAt(distance*i/4),undefined)
  }
})

test('distance scrubbing and the time slider agree to within the nearest millisecond',()=>{
  for(const [ms,m] of [[250,1.5],[510,2.4],[1000,4.2],[1500,15],[2000,15]]){
    const points=trace([0,0],[300,0],[300+ms,m],[6000,50])
    const launch=replayLaunch(points)
    assert.ok(launch.timeAt(.3)>300+.3*ms/m)
    for(let k=1;k<=45;k++){
      const target=k/10
      const stamp=launch.timeAt(target)
      if(stamp===undefined)continue
      assert.ok(Number.isSafeInteger(stamp))
      assert.ok(Math.abs((launch.metersAt(stamp)??atTime(points,stamp))-target)<=m/ms*2/3+1e-8)
    }
  }
})

test('leave dense, incomplete, moving-start or stationary traces alone',()=>{
  for(const points of [[],trace([0,0],[9000,60]),trace([0,0],[350,0],[9000,60]),trace([0,0],[100,1],[800,4]),
    trace([0,1],[500,3],[2000,12]),trace([0,0],[0,0],[1000,6]),trace([0,0],[1000,0],[2000,0])])
    assert.equal(replayLaunch(points),undefined)
})

// Sample the actual model at display time. The renderer still decides
// how many frames a phone can present.
for(const [id,name] of ['Zak','Zoe'].entries()){
  test(name+' reduces the peak rotation per frame on a sparse block exit',()=>{
    const points=trace([0,0],[1000,4],[2000,11],[11000,100])
    const launch=replayLaunch(points)
    function sample(curve){
      let last,peak=0,contactFrames=0
      for(let i=0;i<=48;i++){
        const ms=i*1000/60,m=curve?.metersAt(ms)??atTime(points,ms)
        if(m<=.5)contactFrames++
        const pose=new Float32Array(104)
        teamStride(id,m,100,pose)
        if(last){
          for(let k=0;k<pose.length;k+=8){
            const dot=pose.slice(k,k+4).reduce((sum,x,j)=>sum+x*last[k+j],0)
            peak=Math.max(peak,2*Math.acos(Math.min(1,Math.abs(dot))))
          }
        }
        last=pose
      }
      return {peak,contactFrames,last}
    }
    const linear=sample(),eased=sample(launch)
    assert.ok(eased.peak<linear.peak*.9)
    assert.ok(eased.contactFrames>linear.contactFrames)
    assert.deepEqual(eased.last,linear.last)
  })
}
