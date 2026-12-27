import test from 'node:test'
import assert from 'node:assert/strict'
import {creatorGLB} from '../scripts/ue5/glb.mjs'
import {creatorGeometry} from '../scripts/ue5/creator.mjs'
import {initialLook,switchModel} from '../src/street/motion/settings.ts'

// The container test only needs a distinguishable PNG header. The art test
// imports both actual 1024px canvases into an independent glTF reader.
const marker=Buffer.from('89504e470d0a1a0a0000000d494844520000040000000400ff','hex')
for(const model of [0,1])test('standalone glTF sections retain Creator geometry and the embedded atlas '+model,()=>{
 const mesh=creatorGeometry(switchModel(initialLook,model))
 const bytes=creatorGLB(mesh,marker)
 assert.equal(bytes.toString('ascii',0,4),'glTF')
 assert.equal(bytes.readUInt32LE(4),2)
 assert.equal(bytes.readUInt32LE(8),bytes.length)
 assert.equal(bytes.toString('ascii',16,20),'JSON')
 const end=20+bytes.readUInt32LE(12)
 const data=JSON.parse(bytes.toString('utf8',20,end))
 assert.equal(bytes.toString('ascii',end+4,end+8),'BIN\0')
 const bin=bytes.subarray(end+8)
 assert.equal(bytes.readUInt32LE(end),bin.length)
 assert.deepEqual(data.buffers,[{byteLength:bin.length}])
 assert.equal(data.images.length,1)
 assert.equal(data.images[0].uri,undefined)
 const slice=id=>{
   const view=data.bufferViews[id]
   assert.equal(view.byteOffset%4,0)
   assert.ok(view.byteOffset+view.byteLength<=bin.length)
   return bin.subarray(view.byteOffset,view.byteOffset+view.byteLength)
 }
 assert.deepEqual(slice(data.images[0].bufferView),marker)
 assert.equal(data.meshes[0].primitives.length,mesh.groups.length)
 for(const [part,primitive] of data.meshes[0].primitives.entries()){
   const group=mesh.groups[part]
   const material=data.materials[primitive.material]
   assert.equal(material.name,'MI_Runnit_'+group.name)
   assert.equal(!!material.pbrMetallicRoughness.baseColorTexture,group.textured)
   assert.equal(material.doubleSided,true)
   const {POSITION,NORMAL,TEXCOORD_0,COLOR_0}=primitive.attributes
   const positions=data.accessors[POSITION]
   assert.equal(positions.count,new Set(group.indices).size)
   for(const id of [POSITION,NORMAL,TEXCOORD_0,COLOR_0]){
     const ch=data.accessors[id]
     assert.equal(ch.componentType,5126)
     assert.equal(ch.count,positions.count)
     assert.equal(slice(ch.bufferView).length,ch.count*(id===TEXCOORD_0?8:12))
   }
   const index=data.accessors[primitive.indices]
   const local=slice(index.bufferView),verts=slice(positions.bufferView)
   assert.equal(index.count,group.indices.length)
   for(let i=0;i<index.count;i++){
     const target=local.readUInt16LE(i*2)
     assert.ok(target<positions.count)
     for(let k=0;k<3;k++){
       const value=verts.readFloatLE(target*12+k*4)
       assert.equal(value,mesh.positions[group.indices[i]*3+k])
       assert.ok(value>=positions.min[k]&&value<=positions.max[k])
     }
   }
 }
})
