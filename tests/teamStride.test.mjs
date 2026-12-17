import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {comicModel} from '../src/street/motion/studio/comicModel.ts'
import {teamStride,teamWeights} from '../src/street/motion/studio/teamStride.ts'

// CPU mirror of the GPU skinning for measurement, including folded knees.
// Do not infer motion or distance from the runner's illustrated anatomy.
function project(points,palette,center){
  let low=Infinity
  for(const [x,y,z,i,j,t] of points){
    const dot=palette[i]*palette[j]+palette[i+1]*palette[j+1]+palette[i+2]*palette[j+2]+palette[i+3]*palette[j+3]
    const b=dot<0?-t:t
    const q=n=>palette[i+n]*(1-t)+palette[j+n]*b
    const a=q(0),d=q(1),c=q(2),w=q(3)
    const dy=(a*d+c*w)*x-(a*a+c*c)*y+(d*c-a*w)*z+w*q(5)-d*q(7)+c*q(4)-a*q(6)
    low=Math.min(low,.89-center+y+2*dy/(a*a+d*d+c*c+w*w))
  }
  return low
}

for(const [id,name] of ['zak','zoe'].entries()){
  const data=readFileSync(new URL('../public/street/athletes/'+name+'-comic.bin',import.meta.url))
  const {vertices}=comicModel(Uint8Array.from(data).buffer,id)
  const weights=teamWeights(vertices,id)
  const view=new DataView(vertices.buffer,vertices.byteOffset,vertices.length)
  const xyz=i=>view.getInt16(i,true)/14500
  const hands=[[],[]],soles=[[],[]],knee=[]
  for(let i=0,k=0;i<vertices.length;i+=14,k+=3){
    const x=xyz(i),y=xyz(i+2),z=xyz(i+4),side=Number(x>0)
    const point=[x,y,z,8*weights[k],8*weights[k+1],weights[k+2]/255]
    if(vertices[i+12]===3&&y<.098)soles[side].push(point)
    if(weights[k]===7||weights[k]===12)hands[side].push(point)
    if(weights[k]===8&&weights[k+1]===9)knee.push(point)
  }

  test(name+' holds the track with both hands and shoes while lifting the hips',()=>{
    const palette=new Float32Array(104)
    let height=0
    for(let i=0;i<=24;i++){
      const {center}=teamStride(id,0,100,palette,i/24)
      if(!i)assert.ok(Math.abs(project(knee,palette,center))<.003)
      for(const group of [...hands,...soles]){
        const ground=project(group,palette,center)
        assert.ok(ground>=-.001&&ground<.006,group.length+' vertices, y='+ground)
      }
      assert.ok(.89-center>=height)
      height=.89-center
    }
    assert.ok(height>.72&&project(knee,palette,.89-height)>.21)
  })

  test(name+' keeps the same body at rest, on repeat seeks and through the first flight',()=>{
    const palette=new Float32Array(104)
    const middle=teamStride(id,15,60,palette)
    const snapshot=palette.slice()
    let last
    for(let n=0;n<=4000;n++){
      const m=n*.025
      const {center,shadows}=teamStride(id,m,100,palette)
      if(n)assert.ok(Math.abs(center-last)<.016,'pelvis discontinuity at '+m)
      last=center
      for(let j=0;j<104;j+=8){
        const q=Math.hypot(palette[j],palette[j+1],palette[j+2],palette[j+3])
        assert.ok(Math.abs(q-1)<1e-6)
      }
      assert.equal(shadows.length,3)
      assert.ok(shadows.every(s=>s.opacity>0&&s.width>0&&s.height>0&&Object.values(s).every(Number.isFinite)))
      if(m===.9)assert.ok(shouldClear(shadows))
    }
    assert.deepEqual(teamStride(id,15,60,palette),middle)
    assert.deepEqual(palette,snapshot)
    function shouldClear(shadows){return shadows.slice(1).every(s=>s.opacity<.65)}
  })

  test(name+' alternates support and recovery without planting a shoe below the surface',()=>{
    const palette=new Float32Array(104)
    const maximum=[0,0],minimum=[1,1]
    for(let i=0;i<60;i++){
      const {center}=teamStride(id,43+3.8*i/60,50,palette)
      for(const side of [0,1]){
        const y=project(soles[side],palette,center)
        minimum[side]=Math.min(y,minimum[side])
        maximum[side]=Math.max(y,maximum[side])
      }
    }
    for(const side of [0,1]){
      assert.ok(minimum[side]>=-.001&&minimum[side]<.002,JSON.stringify(minimum))
      assert.ok(maximum[side]>.37)
    }
  })
}
