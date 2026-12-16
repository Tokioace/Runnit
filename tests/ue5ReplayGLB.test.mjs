import test from 'node:test'
import assert from 'node:assert/strict'
import {replayGLB} from '../scripts/ue5/glb.mjs'
import {replayGeometry} from '../scripts/ue5/replayMesh.mjs'
import {buildRig} from '../scripts/ue5/replayRig.mjs'
import {bindReplay} from '../scripts/ue5/skin.mjs'
import {initialLook,switchModel} from '../src/street/motion/settings.ts'

// Structural fixture only. Blender separately reads the actual painted atlas.
const marker=Buffer.from('89504e470d0a1a0a0000000d494844520000040000000400ff','hex')
for(const preset of [0,1])test('packed stride keeps each section on its replay joints '+preset,()=>{
  const mesh=replayGeometry(switchModel(initialLook,preset))
  const rig=buildRig(mesh.sourceVertices)
  const binding=bindReplay(mesh,rig)
  const glb=replayGLB(mesh,marker,rig,binding)
  const end=20+glb.readUInt32LE(12)
  const doc=JSON.parse(glb.toString('utf8',20,end))
  const bin=glb.subarray(end+8)
  const read=id=>{
    const {bufferView,componentType,count,type}=doc.accessors[id]
    const {byteOffset,byteLength}=doc.bufferViews[bufferView]
    const ArrayType={5121:Uint8Array,5123:Uint16Array,5126:Float32Array}[componentType]
    const size=count*({SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[type])
    assert.equal(byteLength,size*ArrayType.BYTES_PER_ELEMENT)
    assert.equal(byteOffset%4,0)
    assert.ok(byteOffset+byteLength<=bin.length)
    return new ArrayType(bin.buffer,bin.byteOffset+byteOffset,size)
  }
  const skin=doc.skins[doc.nodes[0].skin]
  assert.deepEqual(doc.scenes[0].nodes,[0,skin.skeleton])
  assert.deepEqual(skin.joints,[skin.skeleton,...doc.nodes[skin.skeleton].children])
  const inverse=read(skin.inverseBindMatrices)
  assert.deepEqual([...inverse.slice(0,16)],[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
  assert.deepEqual(inverse.slice(16),binding.inverseBind)
  const clip=doc.animations[0]
  assert.equal(clip.channels.length,rig.bones.length*2)
  const paths=new Set()
  for(const {sampler,target:{node,path}} of clip.channels){
    const s=clip.samplers[sampler],bone=rig.bones[skin.joints.indexOf(node)-1]
    assert.equal(doc.nodes[node].name,bone.name)
    assert.equal(s.interpolation,'LINEAR')
    assert.deepEqual(read(s.input),rig.times)
    assert.deepEqual(read(s.output),bone[path+'s'])
    paths.add(node+path)
  }
  assert.equal(paths.size,clip.channels.length)
  for(const [part,{attributes,indices}] of doc.meshes[0].primitives.entries()){
    const joints=read(attributes.JOINTS_0),weights=read(attributes.WEIGHTS_0),positions=read(attributes.POSITION)
    const sources=mesh.groups[part].indices
    const local=read(indices)
    assert.equal(local.length,sources.length)
    for(let i=0;i<local.length;i++){
      const src=sources[i],dst=local[i]
      assert.equal(joints[dst*4],1+binding.jointIndices[src])
      assert.equal(weights[dst*4],1)
      for(let k=0;k<3;k++){
        assert.equal(positions[dst*3+k],binding.positions[src*3+k])
        assert.equal(weights[dst*4+k+1],0)
      }
    }
  }
})
