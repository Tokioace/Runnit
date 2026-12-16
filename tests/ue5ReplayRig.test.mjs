import assert from 'node:assert/strict'
import test from 'node:test'
import { buildRig } from '../scripts/ue5/replayRig.mjs'
import { introKit, replayPose } from '../src/street/motion/introTrack.ts'
import { initialLook, switchModel } from '../src/street/motion/settings.ts'

test('the half-second replay loop closes with continuous unit quaternions on both models',()=>{
  for(const look of [initialLook,switchModel(initialLook,1)]){
    const {vertices}=introKit(look,false,undefined,true)
    const {times,bones,jointForVertex}=buildRig(vertices)
    assert.deepEqual(times,Float32Array.from({length:31},(_,i)=>i/60))
    assert.ok(bones.length>13&&bones.length<=128)
    assert.equal(new Set(bones.map(b=>b.name)).size,bones.length)
    assert.equal(jointForVertex.length,vertices.length/10)
    assert.ok(jointForVertex.every(j=>j<bones.length))
    for(const {translations:t,rotations:r} of bones){
      assert.equal(t.length,times.length*3)
      assert.equal(r.length,times.length*4)
      assert.deepEqual(t.slice(0,3),t.slice(-3))
      assert.deepEqual(r.slice(0,4),r.slice(-4))
      for(let i=0;i<r.length;i+=4){
        const q=r.subarray(i,i+4)
        assert.ok(Math.abs(Math.hypot(...q)-1)<1e-6)
        if(i)assert.ok(q.reduce((dot,x,k)=>dot+x*r[i-4+k],0)>0)
      }
    }
  }
})

// Independent reference from introTrack's vertex shader, applying each
// rotation directly to the vertex instead of combining quaternions.
function shaderPoint(v,i,joints,twist){
  const tag=v[i+9],slot=Math.floor(tag),j=slot*4
  let x=v[i],y=v[i+1],z=v[i+2]
  let pitch=joints[j+3],yaw=twist[2*slot],bank=twist[2*slot+1]
  if(tag%1===.125){
    const smooth=t=>t<=0?0:t>=1?1:3*t*t-2*t*t*t
    const extent=14+17*smooth((2-x)/12)
    const w=smooth(.5+.5*y/extent)
    pitch+=w*(joints[j-1]-pitch)
    yaw*=1-w
    bank*=1-w
  }
  const {cos,sin}=Math
  const px=x*cos(pitch)-y*sin(pitch),py=x*sin(pitch)+y*cos(pitch)
  const by=py*cos(bank)-z*sin(bank),bz=py*sin(bank)+z*cos(bank)
  return [(joints[j]+px*cos(yaw)+bz*sin(yaw))*.005,
    (joints[j+1]+by)*.005,(joints[j+2]-px*sin(yaw)+bz*cos(yaw))*.005]
}

test('all exported vertices follow the replay including braids, knee folds and both soles',()=>{
  const {vertices:v}=introKit(switchModel(initialLook,1),false,undefined,true)
  const {times,bones,jointForVertex}=buildRig(v)
  assert.equal(new Set(jointForVertex).size,bones.length)
  const joints=new Float32Array(42*4),twist=new Float32Array(42*2)
  let largest=0,lowest=Infinity
  for(let frame=0;frame<times.length;frame++){
    replayPose(joints,twist,19+frame*3.8/30)
    for(let i=0;i<v.length;i+=10){
      const {rotations:r,translations:t}=bones[jointForVertex[i/10]]
      const a=frame*4,b=frame*3,x=r[a],y=r[a+1],z=r[a+2],w=r[a+3]
      const px=v[i],py=v[i+1],pz=v[i+2]
      // q p q^-1 via two cross products.
      const dx=2*(y*pz-z*py),dy=2*(z*px-x*pz),dz=2*(x*py-y*px)
      const X=t[b]+.005*(px+w*dx+y*dz-z*dy)
      const Y=t[b+1]+.005*(py+w*dy+z*dx-x*dz)
      const Z=t[b+2]+.005*(pz+w*dz+x*dy-y*dx)
      const [sx,sy,sz]=shaderPoint(v,i,joints,twist)
      largest=Math.max(largest,Math.abs(sx-X),Math.abs(sy-Y),Math.abs(sz-Z))
      if(v[i+9]===19||v[i+9]===24)lowest=Math.min(lowest,Y)
    }
  }
  assert.ok(largest<1e-6,'Maximum coordinate error in metres: '+largest)
  assert.ok(Math.abs(lowest)<1e-6,'Minimum sole height in metres: '+lowest)
})

test('the replay rig rejects incomplete vertices and other lanes',()=>{
  assert.throws(()=>buildRig(new Float32Array(9)))
  assert.throws(()=>buildRig(new Float32Array(10)),/centre lane/)
})
