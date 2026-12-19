import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {comicModel} from '../src/street/motion/studio/comicModel.ts'
import {teamWeights} from '../src/street/motion/studio/teamStride.ts'

const fragment=readFileSync(new URL('../src/street/motion/studio/comic.frag',import.meta.url),'utf8')
for(const [id,name] of ['zak','zoe'].entries()){
  const bytes=readFileSync(new URL('../public/street/athletes/'+name+'-comic.bin',import.meta.url))
  const {vertices,indices}=comicModel(Uint8Array.from(bytes).buffer,id)
  const data=new DataView(vertices.buffer,vertices.byteOffset,vertices.byteLength)
  const stride=14
  const cm=i=>data.getInt16(i,true)/145
  test(name+' tights cover the complete calf and thigh, clear of both hands',()=>{
    // Read the shader bounds so reducing the lateral extent cannot silently
    // expose the outside of a calf. Use the real rig as independent ground truth.
    const mask=fragment.match(/bool leg=tag==1&&p\.y<([\d.]+)&&abs\(p\.x\)<([\d.]+);/)
    assert.ok(mask)
    const weights=teamWeights(vertices,id)
    const calves=[0,0],fingers=[0,0]
    for(let i=0,k=0;i<vertices.length;i+=stride,k+=3){
      if(vertices[i+12]!==1)continue
      const x=cm(i),y=cm(i+2),side=Number(x>0)
      const covered=y<Number(mask[1])&&Math.abs(x)<Number(mask[2])
      const thighOrCalf=[3,4,8,9].includes(weights[k+1])||[3,8].includes(weights[k])
      assert.equal(covered,thighOrCalf,'x='+x+', y='+y)
      if(y>23&&y<40&&covered)calves[side]++
      if(y<72&&weights[k]>=13)fingers[side]++
    }
    assert.ok(calves.every(n=>n>10)&&fingers.every(n=>n>10))
  })
  test(name+' shoe panels have one unambiguous material per triangle',()=>{
    const channels=new Set()
    for(let k=0;k<indices.length;k+=3){
      const i=stride*indices[k]
      if(vertices[i+12]!==3)continue
      const code=vertices[i+9]
      assert.equal(vertices[stride*indices[k+1]+9],code)
      assert.equal(vertices[stride*indices[k+2]+9],code)
      channels.add(code)
    }
    assert.deepEqual(channels,new Set([244,190,22,9,id?255:0]))
  })
}
