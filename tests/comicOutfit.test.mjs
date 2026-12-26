import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {comicModel} from '../src/street/motion/studio/comicModel.ts'
import {teamWeights} from '../src/street/motion/studio/teamStride.ts'

const fragment=readFileSync(new URL('../src/street/motion/studio/comic.frag',import.meta.url),'utf8')
const vertex=readFileSync(new URL('../src/street/motion/studio/comic.vert',import.meta.url),'utf8')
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

  test(name+' stadium tread lies on both rubber soles, clear of the upper face',()=>{
    // The preset kits also need their original material channel when outfit.w is zero.
    assert.match(vertex,/shoePart=tag==3\s*\?/)
    assert.match(vertex,/soleDown=-norm\.y;/)
    const mask=fragment.match(/tag==3 && shoePart==(\d+) && opacity>([\d.]+) && soleDown>([\d.]+)/)
    assert.ok(mask)
    assert.equal(Number(mask[1]),9)
    assert.ok(Number(mask[2])>=.53 && Number(mask[2])<1)
    const groove=fragment.match(/abs\(abs\(foot\.y\+arc-([\d.]+)\)-([\d.]+)\)/)
    assert.ok(groove)
    const centre=Number(groove[1]),spacing=Number(groove[2])
    assert.ok(centre-spacing>=10 && centre+spacing<=16 && spacing>1.5)
    // Intersect the actual RCB2 triangles at the heel, the three forefoot
    // pads and both grooves. Interpolate the unposed normal as the GPU does.
    const angle=id?.195:.334,scale=id?.954:1
    const s=Math.sin(angle),c=Math.cos(angle)
    const triangles=[[],[]]
    for(let k=0;k<indices.length;k+=3){
      const i=stride*indices[k]
      if(vertices[i+12]!==3||vertices[i+9]!==9)continue
      triangles[Number(cm(i)>0)].push(Array.from(indices.subarray(k,k+3),index=>{
        const at=index*stride,x=Math.abs(cm(at))-(id?12.24:17.36),z=cm(at+4)+(id?3.8:5.33)
        return [(x*c-z*s)/scale,(x*s+z*c)/scale,-data.getInt8(at+7)/127,cm(at+2)]
      }))
    }
    for(const sole of triangles)for(const x of [-2,0,2]){
      for(const y of [-2,8,centre-spacing,centre,centre+spacing,17]){
        const hits=[]
        for(const [[ax,ay,an,ah],[bx,by,bn,bh],[cx,cy,cn,ch]] of sole){
          const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
          if(!area)continue
          const b=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/area
          const c=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/area
          const a=1-b-c
          if(Math.min(a,b,c)>=0)hits.push({down:a*an+b*bn+c*cn,height:a*ah+b*bh+c*ch})
        }
        hits.sort((a,b)=>a.height-b.height)
        assert.equal(hits.length,2)
        assert.ok(hits[0].down>.82 && hits[1].down<Number(mask[3]))
      }
    }
  })
}
