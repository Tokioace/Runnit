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
  return encode(model,atlas)
}

// The replay is a separate skeletal asset. Each local surface already has
// a joint, including the knee helper transforms used for the rounded fold.
export function replayGLB(model,atlas,rig,binding) {
  assert.equal(binding.jointIndices.length,model.positions.length/3)
  assert.equal(binding.inverseBind.length,16*rig.bones.length)
  assert.ok(rig.bones.length>0 && rig.bones.length<256)
  return encode({...model,positions:binding.positions,normals:binding.normals},atlas,{rig,binding})
}

function encode(model,atlas,motion) {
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
  function accessor(data,type,range={},target=34962) {
    const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength)
    const count=data.length/({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[type])
    const componentType=data instanceof Float32Array?5126:data instanceof Uint16Array?5123:5121
    assert.ok(Number.isInteger(count)&&count>0)
    return accessors.push({bufferView:view(bytes,target),componentType,count,type,...range})-1
  }
  for(const {indices,name,textured,metallic,roughness} of groups) {
    assert.ok(indices.length && indices.length%3===0 && indices instanceof Uint16Array)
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
    if(motion){
      const joints=new Uint8Array(local.size*4),weights=new Float32Array(local.size*4)
      for(const [src,dest] of local){
        const bone=motion.binding.jointIndices[src]
        assert.ok(bone<motion.rig.bones.length)
        joints[dest*4]=bone+1 // slot zero is the common skeleton root
        weights[dest*4]=1
      }
      attributes.JOINTS_0=accessor(joints,'VEC4')
      attributes.WEIGHTS_0=accessor(weights,'VEC4')
    }
    const material=materials.push({name:'MI_Runnit_'+name,doubleSided:true,pbrMetallicRoughness:{
      metallicFactor:metallic,roughnessFactor:roughness,...(textured?{baseColorTexture:{index:0}}:{})
    }})-1
    primitives.push({attributes,indices:accessor(remapped,'SCALAR',{},34963),material})
  }
  const image=view(atlas)
  const doc={asset:{version:'2.0',generator:'RUNNIT Creator'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{mesh:0,name:'Runner'}],meshes:[{name:'Runner',primitives}],
    materials,textures:[{source:0}],images:[{mimeType:'image/png',bufferView:image}],
    accessors,bufferViews:views}
  if(motion)attachStride(doc,accessor,motion)
  doc.buffers=[{byteLength:length}]
  const json=chunk(padded(Buffer.from(JSON.stringify(doc)),32),'JSON')
  const bin=chunk(Buffer.concat(parts),'BIN\0')
  return Buffer.concat([Buffer.from('glTF'),uint(2),uint(12+json.length+bin.length),json,bin])
}

function attachStride(doc,accessor,{rig:{times,bones},binding}){
  // One root with sibling joints preserves the absolute transforms of
  // the replay palette. The skinned mesh is a separate scene node.
  const children=bones.map((_,i)=>i+2)
  doc.nodes[0].skin=0
  doc.scenes[0].nodes.push(1)
  doc.nodes.push({name:'Root',children})
  const inverse=new Float32Array((bones.length+1)*16)
  inverse[0]=inverse[5]=inverse[10]=inverse[15]=1
  inverse.set(binding.inverseBind,16)
  doc.skins=[{name:'Sprint',skeleton:1,joints:[1,...children],inverseBindMatrices:accessor(inverse,'MAT4',{},null)}]
  assert.ok(times.length>1&&times[0]===0&&times.every((t,i)=>Number.isFinite(t)&&(!i||t>times[i-1])))
  const input=accessor(times,'SCALAR',{min:[0],max:[times.at(-1)]},null)
  const channels=[],samplers=[]
  for(const [i,{name,translations,rotations}] of bones.entries()){
    const node=children[i]
    doc.nodes.push({name,translation:Array.from(translations.slice(0,3)),rotation:Array.from(rotations.slice(0,4))})
    for(const [path,data,width] of [['translation',translations,3],['rotation',rotations,4]]){
      assert.ok(data instanceof Float32Array && data.length===width*times.length && data.every(Number.isFinite))
      const output=accessor(data,'VEC'+width,{},null)
      const sampler=samplers.push({input,output,interpolation:'LINEAR'})-1
      channels.push({sampler,target:{node,path}})
    }
  }
  doc.animations=[{name:'SprintCycle',channels,samplers}]
}
