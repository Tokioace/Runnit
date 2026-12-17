import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {comicModel,comicLens} from '../src/street/motion/studio/comicModel.ts'

for(const [id,name] of ['zak','zoe'].entries()){
  const data=new Uint8Array(readFileSync(new URL('../public/street/athletes/'+name+'-comic.bin',import.meta.url))).buffer
  test(name+' keeps the visor removable without cutting the face or kit',()=>{
    const {vertices,indices,visor}=comicModel(data,id)
    const tags=new Set()
    const tag=i=>vertices[14*i+12]
    for(let i=0;i<indices.length;i+=3){
      const kind=tag(indices[i])
      assert.equal(tag(indices[i+1]),kind)
      assert.equal(tag(indices[i+2]),kind)
      assert.equal(i<visor,kind===6||kind===7)
      tags.add(kind)
    }
    for(const kind of [1,2,3,4,5,6,7,9,10])assert.ok(tags.has(kind))
    assert.ok(data.byteLength<2_000_000)
  })
  test(name+' rejects a stale, damaged or swapped model',()=>{
    assert.throws(()=>comicModel(data,1-id))
    assert.throws(()=>comicModel(data.slice(0,10),id))
    const copy=data.slice(0)
    new Uint8Array(copy)[50]^=1
    assert.throws(()=>comicModel(copy,id))
    new DataView(copy).setUint32(4,0xffffffff,true)
    assert.throws(()=>comicModel(copy,id),/ranges/)
  })
  test(name+' keeps feet, fingers and crown in frame throughout the turn',()=>{
    const {vertices}=comicModel(data,id)
    const view=new DataView(vertices.buffer,vertices.byteOffset,vertices.length)
    const val=i=>view.getInt16(i,true)/14500
    for(const aspect of [.39,.53,.76,1.1,1.8]){
      for(const portrait of [false,true]){
        const {height,y,depth,distance}=comicLens(id,portrait,aspect)
        let horizontal=0,vertical=0
        for(let i=0;i<vertices.length;i+=14){
          const x=val(i),dy=val(i+2)-y,z=val(i+4)-depth
          // Extrema under perspective at any yaw. Portrait crops below the neck.
          const radius=Math.sqrt(x*x+z*z)
          const ratio=radius/distance
          vertical=Math.max(vertical,(portrait?dy:Math.abs(dy))*2/(height*(1-ratio)))
          if(!portrait||vertices[i+12]===9)
            horizontal=Math.max(horizontal,radius*2/(height*aspect*Math.sqrt(1-ratio*ratio)))
        }
        assert.ok(horizontal<1&&vertical<1,JSON.stringify({aspect,portrait,horizontal,vertical}))
      }
    }
  })
}
