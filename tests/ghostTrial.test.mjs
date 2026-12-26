import test from 'node:test'
import assert from 'node:assert/strict'
import {cutoff,demoDistance,duelFrame,exhibitionFrame,ghosts,reactionAt,stadiumPositions,winMargin} from '../src/street/ui/ghostTrial.ts'

test('the first strides register before one metre without announcing a finish early',()=>{
  assert.equal(demoDistance(0),'0 m')
  assert.equal(demoDistance(.099),'< 0,1 m')
  assert.equal(demoDistance(.1),'0,1 m')
  const frame=exhibitionFrame(340/6950,6950)
  assert.equal(demoDistance(frame.progress*50),'0,5 m')
  assert.equal(frame.ahead,false)
  assert.equal(frame.label,'−0,02 s')
  assert.equal(demoDistance(.999),'0,9 m')
  assert.equal(demoDistance(1),'1,0 m')
  assert.equal(demoDistance(9.999),'9,9 m')
  assert.equal(demoDistance(10),'10 m')
  for(const m of [50,60,100]){
    assert.equal(demoDistance(m-.001),(m-1)+' m')
    assert.equal(demoDistance(m),m+' m')
  }
})

test('side camera crosses the line at each finish even with compressed or reversed gaps',()=>{
  for(const lead of [-9,-2,-.01,0,.01,2,9]){
    const {gap,offset}=stadiumPositions(lead,0)
    assert.ok(Math.abs(offset+gap)<1e-9)
    assert.ok(Math.abs(stadiumPositions(lead,lead).offset-gap)<1e-9)
    assert.ok(Math.abs(gap)<17.5)
    for(const m of [-1,-.001,.001,1]){
      assert.equal(Math.sign(stadiumPositions(lead,m).offset+gap),Math.sign(m))
      assert.equal(Math.sign(stadiumPositions(lead,lead+m).offset-gap),Math.sign(m))
    }
  }
})

test('a win after a loss compares the tap to the session best without claiming a first win',()=>{
  assert.equal(winMargin(172,1,248,248),'172 ms vorn')
  assert.equal(winMargin(220,2,200,200),'220 ms vorn · 2× in Folge')
  assert.equal(winMargin(186,1,234,200),'186 ms vorn · 34 ms zur Bestzeit')
  assert.equal(winMargin(221,1,199,199),'221 ms vorn')
})

test('finger challenge rejects false starts, normalizes Safari timestamps and times out',()=>{
  assert.equal(reactionAt(200,201),'early')
  assert.equal(reactionAt(201,201),'early')
  assert.equal(reactionAt(NaN,201),'early')
  assert.equal(reactionAt(201.1,201),1)
  assert.equal(reactionAt(performance.timeOrigin+512,212),300)
  assert.equal(reactionAt(200+cutoff,200),'late')
})
test('same simulated pace, reaction decides each distance down to 1 ms',()=>{
  for(const distance of [50,60,100])for(const {ms} of ghosts){
    const duration=1250+114*distance
    for(const delta of [-1,0,1,700]){
      const you=ms+delta
      const end=duelFrame(duration+you,duration,you,ms)
      assert.equal(end.progress,1)
      assert.equal(end.delta,delta)
      assert.equal(end.result,delta<0?'win':delta>0?'loss':'draw')
      assert.equal(Math.sign(end.lead),Math.sign(delta))
      assert.ok(end.rival<=1)
      let last=0
      for(let elapsed=0;elapsed<=duration;elapsed+=90){
        const me=duelFrame(elapsed+you,duration,you,ms)
        const rival=duelFrame(elapsed+ms,duration,you,ms)
        assert.equal(me.progress,rival.rival)
        assert.ok(me.progress>=last)
        last=me.progress
      }
    }
  }
})

test('both stadium lanes meet the stripe on their own clock, including a late tap',()=>{
  for(const distance of [50,60,100]){
    const duration=1250+114*distance
    for(const you of [299,300,301,1500]){
      const theirs=duelFrame(duration+300,duration,you,300)
      if(you>=300)assert.ok(Math.abs(1-theirs.progress-theirs.lead)<1e-10)
      const ours=duelFrame(duration+you,duration,you,300)
      assert.equal(ours.progress,1)
      if(you>300)assert.ok(Math.abs(ours.lead-(you-300)/duration)<1e-10)
    }
  }
})

test('exhibition splits invert to the moving ghost and never show a signed zero',()=>{
  for(const distance of [50,60,100]){
    const duration=1250+114*distance
    let previous=0
    for(let i=0;i<=1000;i++){
      const frame=exhibitionFrame(i/1000,duration)
      const rival=frame.progress+frame.lead
      assert.ok(rival>=previous && rival<=1)
      previous=rival
      const sameMarker=exhibitionFrame(i/1000-frame.gap*1000/duration,duration)
      assert.ok(Math.abs(frame.progress-sameMarker.progress-sameMarker.lead)*distance<.001)
      if(Math.abs(frame.gap)<.005){
        assert.equal(frame.label,'Gleich')
        assert.equal(frame.ahead,undefined)
      }else assert.equal(frame.ahead,frame.gap<0)
    }
    assert.equal(exhibitionFrame(1,duration).label,'+0,23 s')
  }
})
