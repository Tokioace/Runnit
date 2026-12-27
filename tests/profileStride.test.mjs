import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {headModel} from '../src/street/motion/studio/athleteModel.ts'
import {teamLook} from '../src/street/motion/settings.ts'
import {teamPaletteSize,teamStride} from '../src/street/motion/studio/teamStride.ts'
import {profileBinding} from '../src/street/motion/studio/profileStride.ts'

const hooks=registerHooks({resolve(id,context,next){
  return next(id==='../settings'?id+'.ts':id,context)
}})
const {sprintModel}=await import('../src/street/motion/studio/mesh.ts')
hooks.deregister()

// Reconstruct the Y component of the shader blend, including the dual
// translation and sign correction. Sample the actual soles and gloves.
function height(p,x,y,z,i,j=i,t=0){
  const dot=p[i]*p[j]+p[i+1]*p[j+1]+p[i+2]*p[j+2]+p[i+3]*p[j+3]
  const b=dot<0?-t:t
  const q=k=>p[i+k]*(1-t)+p[j+k]*b
  const a=q(0),d=q(1),c=q(2),w=q(3)
  const dy=(a*d+c*w)*x-(a*a+c*c)*y+(d*c-a*w)*z+w*q(5)-d*q(7)+c*q(4)-a*q(6)
  return y+2*dy/(a*a+d*d+c*c+w*w)
}

for(const [id,name] of ['zak','zoe'].entries()){
  const bytes=readFileSync(new URL('../public/street/athletes/'+name+'-head.bin',import.meta.url))
  const head=headModel(Uint8Array.from(bytes).buffer,id)
  for(const [top,legs,build,shoes] of [[8,7,1,2],[3,4,0,4],[6,2,2,1]]){
    test(name+' retargets both sides of Creator kit '+[top,legs,build,shoes].join('/'),()=>{
      const kit={...teamLook(id,false),top,legs,build,shoes}
      const {model,sides}=sprintModel(kit,head)
      const v=model.vertices,original=v.slice()
      const {weights,pose}=profileBinding(model,sides,id)
      const p=new Float32Array(teamPaletteSize),reference=p.slice()
      assert.equal(weights.length,v.length/4)
      assert.ok(weights.every((joint,i)=>i%3===2||joint<25))
      function low(from,to,rise){
        let bottom=Infinity
        for(let i=from;i<to;i++){
          const k=12*i
          if(v[k+11]%16===9)continue
          bottom=Math.min(bottom,height(p,v[k]/100,v[k+1]/100,v[k+2]/100,
            8*weights[3*i],8*weights[3*i+1],weights[3*i+2]/255))
        }
        return bottom+rise
      }
      let grounded=false,airborne=false
      const set=pose(0,60,p)
      const saved=p.slice()
      for(const m of [0,.015,.075,.15,.35,.52,.8,1.1,1.45,3.8,10,10.33,59.5,60]){
        for(const ready of (m===0?[0,.21,.41,.68,1]:[1])){
          p.fill(NaN)
          const frame=pose(m,60,p,ready)
          const team=teamStride(id,m,60,reference,ready)
          assert.equal(frame.phase,team.phase)
          assert.equal(frame.yaw,team.yaw)
          assert.ok(p.every(Number.isFinite)&&frame.marks.every(Number.isFinite))
          assert.ok(frame.shadows.every(shadow=>Object.values(shadow).every(Number.isFinite)))
          const soles=[]
          for(const s of sides){
            const leg=s.sign>0?3:8
            const pivot=(point,j)=>height(p,...point.map(c=>c/100),j*8)
            for(const [point,j] of [[s.knee,leg],[s.ankle,leg+1],[s.elbow,leg+3]]){
              assert.ok(Math.abs(pivot(point,j)-pivot(point,j+1))<1e-6)
            }
            assert.ok(Math.abs(pivot(s.wrist,leg+4)-pivot(s.wrist,s.sign>0?13:19))<1e-6)
            const glove=low(s.arm,s.leg,frame.rise)
            const knee=low(s.leg,s.shoe,frame.rise)
            const shoe=low(s.shoe,s.end,frame.rise)
            assert.ok(Math.min(glove,knee,shoe)>-1e-5,'mesh below track at '+m+' m')
            if(m===0){
              assert.ok(glove<.001&&shoe<.001,'both hands and shoes remain planted')
              assert.ok(Math.abs(pivot(s.shoulder,0)-pivot(s.shoulder,leg+3))<1e-5)
            }
            soles.push(shoe)
          }
          if(m>=1){
            grounded||=Math.min(...soles)<.001
            airborne||=Math.min(...soles)>.03
          }
        }
      }
      assert.ok(grounded&&airborne)
      assert.deepEqual(pose(0,60,p),set)
      assert.deepEqual(p,saved)
      assert.deepEqual(v,original)
    })
  }
}
