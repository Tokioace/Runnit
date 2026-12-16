// Offline art interchange only. No account data, camera, tracking or runtime dependencies.
import { strict as assert } from 'node:assert'
import { endianness } from 'node:os'

function padded(bytes,fill=0) {
  return Buffer.concat([bytes,Buffer.alloc((4-bytes.length%4)%4,fill)])
}
function uint(value) {
  const b=Buffer.alloc(4)
  b.writeUInt32LE(value)
  return b
}
function chunk(bytes,tag) {
  return Buffer.concat([uint(bytes.length),Buffer.from(tag,'ascii'),bytes])
}

// glTF 2.0. Distinct material sections keep only the vertices each section
// references. Single embedded atlas, no URI or engine-specific extension.
export function creatorGLB(model,atlas) {
  assert.equal(endianness(),'LE')
  assert.ok(Buffer.isBuffer(atlas)&&atlas.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))
  assert.equal(atlas.readUInt32BE(16),1024)
  assert.equal(atlas.readUInt32BE(20),1024)
  const {positions,normals,uv,colors,groups}=model
  const size=positions.length/3
  assert.ok(Number.isInteger(size)&&size>0&&size<=65535)
  assert.ok(groups.length>0)
  const views=[],accessors=[],parts=[],materials=[],primitives=[]
  let length=0
  function view(bytes,target) {
    const index=views.push({buffer:0,byteOffset:length,byteLength:bytes.length,...(target?{target}:{})})-1
    const part=padded(bytes)
    parts.push(part)
    length+=part.length
    return index
  }
  function accessor(data,type,range={}) {
    const index=type==='SCALAR'
    const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength)
    const count=data.length/(index?1:type==='VEC2'?2:3)
    return accessors.push({bufferView:view(bytes,index?34963:34962),componentType:index?5123:5126,count,type,...range})-1
  }
  for(const {indices,name,textured,metallic,roughness} of groups) {
    assert.ok(indices.length&&indices.length%3===0&&indices instanceof Uint16Array)
    assert.ok(/^[A-Za-z0-9_]+$/.test(name))
    assert.ok([metallic,roughness].every(v=>v>=0&&v<=1))
    const local=new Map()
    const remapped=indices.map(i=>{
      assert.ok(i<size)
      if(!local.has(i))local.set(i,local.size)
      return local.get(i)
    })
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
    function channel(values,width,position=false) {
      assert.equal(values.length,size*width)
      const data=new Float32Array(local.size*width)
      for(const [src,dest] of local)for(let k=0;k<width;k++){
        const value=values[src*width+k]
        assert.ok(Number.isFinite(value))
        if(position){min[k]=Math.min(min[k],value);max[k]=Math.max(max[k],value)}
        data[dest*width+k]=value
      }
      return accessor(data,width===2?'VEC2':'VEC3',position?{min,max}:{})
    }
    const attributes={POSITION:channel(positions,3,true),NORMAL:channel(normals,3),TEXCOORD_0:channel(uv,2),COLOR_0:channel(colors,3)}
    const material=materials.push({name:'MI_Runnit_'+name,doubleSided:true,pbrMetallicRoughness:{
      metallicFactor:metallic,roughnessFactor:roughness,...(textured?{baseColorTexture:{index:0}}:{})
    }})-1
    primitives.push({attributes,indices:accessor(remapped,'SCALAR'),material})
  }
  const image=view(atlas)
  const doc={asset:{version:'2.0',generator:'RUNNIT Creator'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{mesh:0,name:'Runner'}],meshes:[{name:'Runner',primitives}],
    materials,textures:[{source:0}],images:[{mimeType:'image/png',bufferView:image}],
    accessors,bufferViews:views,buffers:[{byteLength:length}]}
  const json=chunk(padded(Buffer.from(JSON.stringify(doc)),32),'JSON')
  const bin=chunk(Buffer.concat(parts),'BIN\0')
  return Buffer.concat([Buffer.from('glTF'),uint(2),uint(12+json.length+bin.length),json,bin])
}
