import test from 'node:test'
import assert from 'node:assert/strict'
import {cutoff,duelFrame,ghosts,reactionAt} from '../src/street/ui/ghostTrial.ts'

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
