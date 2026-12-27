import { strict as assert } from 'node:assert'
import { replayPose } from '../../src/street/motion/introTrack.ts'

// Only the centre lane (slots 14..26) participates in a replay. The
// original mesh stores positions relative to each animated pivot.
const first=14
const names=['Torso','Head','Braids',
  'ThighNear','ShinNear','FootNear','ArmNear','ForearmNear',
  'ThighFar','ShinFar','FootFar','ArmFar','ForearmFar']

function smoothstep(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

// glTF XYZW quaternion for the shader's Ry(yaw) * Rx(bank) * Rz(pitch).
function rotate(yaw,bank,pitch){
  const cx=Math.cos(bank/2),sx=Math.sin(bank/2)
  const cy=Math.cos(yaw/2),sy=Math.sin(yaw/2)
  const cz=Math.cos(pitch/2),sz=Math.sin(pitch/2)
  return [cy*sx*cz+sy*cx*sz, sy*cx*cz-cy*sx*sz,
    cy*cx*sz-sy*sx*cz, cy*cx*cz+sy*sx*sz]
}

export function buildRig(vertices){
  assert.ok(vertices.length>0&&vertices.length%10===0)
  const bindings=names.map((name,i)=>({name,slot:first+i,thigh:0}))
  const jointForVertex=new Uint16Array(vertices.length/10)
  const knees=new Map([[18,new Map()],[23,new Map()]])
  for(let v=0;v<vertices.length;v+=10){
    const tag=vertices[v+9], slot=Math.floor(tag)
    assert.ok(slot>=first&&slot<first+names.length,'Expected replay vertices from the centre lane')
    jointForVertex[v/10]=slot-first
    if(tag-slot!==.125)continue
    // Use the exact angular interpolation from the vertex shader. Each
    // distinct weight shares one helper at the shin pivot, even at weight
    // one where the rotation is the thigh's but the origin is the knee.
    const extent=14+17*smoothstep(-2,10,-vertices[v])
    const thigh=smoothstep(-extent,extent,vertices[v+1])
    const helpers=knees.get(slot)
    assert.ok(helpers&&Number.isFinite(thigh))
    if(thigh===0)continue
    if(!helpers.has(thigh)){
      assert.ok(bindings.length<128,'Replay bone limit exceeded')
      helpers.set(thigh,bindings.length)
      bindings.push({name:names[slot-first]+'Fold'+helpers.size,slot,thigh})
    }
    jointForVertex[v/10]=helpers.get(thigh)
  }

  // Sample one steady stride with both endpoints. Keep travel out of the
  // clip, as in the in-place camera shot. This is a synthetic art sample.
  const times=Float32Array.from({length:31},(_,i)=>i/60)
  const joints=new Float32Array(42*4),twist=new Float32Array(42*2)
  const bones=bindings.map(({name})=>({name,
    translations:new Float32Array(3*times.length),rotations:new Float32Array(4*times.length)}))
  for(let i=0;i<times.length;i++){
    replayPose(joints,twist,19+3.8*i/(times.length-1))
    bindings.forEach(({slot,thigh},index)=>{
      const {translations,rotations}=bones[index]
      const j=slot*4,shin=1-thigh
      for(let k=0;k<3;k++)translations[3*i+k]=joints[j+k]*.005
      const pitch=shin*joints[j+3]+thigh*joints[j-1]
      const q=rotate(shin*twist[slot*2],shin*twist[slot*2+1],pitch)
      // Keep adjacent keys on the same quaternion hemisphere.
      const flip=i>0&&q.reduce((sum,x,k)=>sum+x*rotations[4*i-4+k],0)<0
      rotations.set(flip?q.map(x=>-x):q,4*i)
    })
  }
  return {times,bones,jointForVertex}
}
