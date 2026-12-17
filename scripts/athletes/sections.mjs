// Developer-only geometry comparison for the standard build and a specific
// outfit. No user measurements. Run with Node 24 from the repository root.
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {initialLook,switchModel} from '../../src/street/motion/settings.ts'
import {athleteModel,headModel} from '../../src/street/motion/studio/athleteModel.ts'

const mesh=new URL('../../src/street/motion/studio/mesh.ts',import.meta.url)
const hooks=registerHooks({
  resolve(id,context,next){
    return next(context.parentURL===mesh.href&&id==='../settings'?'../settings.ts':id,context)
  }
})
const {tailor,stride}=await import(mesh).finally(()=>hooks.deregister())

// Intersect upward-directed triangle edges with the horizontal planes. Measure
// the relaxed arm and leg on the left of a front view. The reference is a
// single surface, so separate its torso at the air gap below the armpit.
function sections({vertices:v,indices},scale,reference){
  const rows=Array.from({length:125},()=>[])
  for(let i=0;i<indices.length;i+=3){
    const tag=v[indices[i]*stride+11]
    if(reference&&tag!==12&&tag!==13)continue
    const joint=Math.floor(tag/16)
    for(let j=0;j<3;j++){
      const a=indices[i+j]*stride,b=indices[i+(j+1)%3]*stride
      const lo=v[a+1]*scale,hi=v[b+1]*scale
      for(let h=Math.max(27,Math.ceil(lo));h<hi&&h<=124;h++){
        if(h>68&&h<95)continue
        if(!reference&&(h>=95?joint!==3:joint>=2))continue
        const t=(h-lo)/(hi-lo)
        const at=k=>(v[a+k]+(v[b+k]-v[a+k])*t)*scale
        const x=at(0)
        if(x<(reference||h>=95?0:1.5))rows[h].push([x,at(2)])
      }
    }
  }
  return rows.map((points,h)=>{
    if(h<27||(h>68&&h<95))return
    if(reference){
      points.sort((a,b)=>a[0]-b[0])
      const gap=points.findIndex((p,i)=>i>0&&p[0]-points[i-1][0]>2.5)
      if((gap!==-1)!==(h>=95))throw Error('Unexpected reference section at '+h)
      if(gap!==-1)points=points.slice(0,gap)
    }
    if(points.length<3)throw Error('Incomplete section at '+h)
    return [0,1].map(axis=>{
      const values=points.map(p=>p[axis])
      return Math.max(...values)-Math.min(...values)
    })
  })
}

for(const [id,name] of ['zak','zoe'].entries()){
  const data=path=>new Uint8Array(readFileSync(new URL(path,import.meta.url))).buffer
  const reference=sections(athleteModel(data('./fixtures/'+name+'.bin'),id),180/(id?170:180),true)
  const kit={...switchModel(initialLook,id),top:1,legs:3,build:1}
  const fitted=sections(tailor(kit,undefined,'idle',headModel(data('../../public/street/athletes/'+name+'-head.bin'),id)),1,false)
  for(const [part,low,high] of [['arm',95,124],['leg',27,68]]){
    let sum=0
    for(let h=low;h<=high;h++)for(let axis=0;axis<2;axis++)sum+=Math.abs(fitted[h][axis]-reference[h][axis])
    console.log(name,part,high-low+1,'sections, mean absolute difference',(sum/(2*(high-low+1))).toFixed(3),'model cm')
  }
}
