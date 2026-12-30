import test from 'node:test'
import assert from 'node:assert/strict'
import {podiumJoints} from '../src/street/motion/studio/podiumJoints.ts'
import {mul,rotate,rigs,side,teamPaletteSize} from '../src/street/motion/studio/teamStride.ts'

// Decode the same rigid transformations the vertex shader receives.
function point(frame,joint,position){
  const [x,y,z,w,...dual]=frame.slice(joint*8,joint*8+8)
  const translation=mul(dual,[-x,-y,-z,w])
  return rotate([x,y,z,w],position).map((value,i)=>value+2*translation[i])
}
function near(a,b){
  assert.ok(a.every((value,i)=>Math.abs(value-b[i])<1e-6),a+' != '+b)
}

for(const id of [0,1]) for(const rank of [2,3]){
  test('podium model '+id+', rank '+rank+' has a connected pose with both feet planted',()=>{
    const rig=rigs[id]
    const frame=podiumJoints(id,rank)
    assert.equal(frame.length,teamPaletteSize)
    assert.ok(frame.every(Number.isFinite))
    for(let i=0;i<frame.length;i+=8){
      const q=frame.slice(i,i+4)
      near([Math.hypot(...q),q.reduce((n,k,j)=>n+k*frame[i+j+4],0)],[1,0])
    }
    for(const j of [0,3,4,5,8,9,10])near(frame.slice(j*8,j*8+8),[0,0,0,1,0,0,0,0])
    near(point(frame,1,rig.neck),rig.neck)
    for(const [sign,upper,palm] of [[-1,11,19],[1,6,13]]){
      const [shoulder,elbow,wrist]=[rig.shoulder,rig.elbow,rig.wrist].map(p=>side(p,sign))
      near(point(frame,upper,shoulder),shoulder)
      const joint=point(frame,upper,elbow)
      near(point(frame,upper+1,elbow),joint)
      const hand=point(frame,palm,wrist)
      near(hand,point(frame,upper+1,wrist))
      for(let j=palm+1;j<=palm+5;j++)near(point(frame,j,wrist),hand)
      if(rank===2 && sign<0)assert.ok(hand[1]>shoulder[1] && hand[0]<shoulder[0])
      else if(rank===2)assert.ok(hand[1]<joint[1] && hand[0]>shoulder[0])
      else assert.ok(hand[1]<joint[1] && hand[1]>rig.hip[1] && sign*(joint[0]-hand[0])>.08)
    }
  })
}
