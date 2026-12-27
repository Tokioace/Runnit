import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { coachLooks, initialLook, switchModel } from '../src/street/motion/settings.ts'
import { headModel } from '../src/street/motion/studio/athleteModel.ts'
import { creatorGeometry } from '../scripts/ue5/creator.mjs'
import { creatorGLB, replayGLB } from '../scripts/ue5/glb.mjs'
import { blendPortrait, portraitMask } from '../scripts/ue5/portraitMask.mjs'
import { replayGeometry } from '../scripts/ue5/replayMesh.mjs'
import { buildRig } from '../scripts/ue5/replayRig.mjs'
import { bindReplay } from '../scripts/ue5/skin.mjs'
const { replayHead } = await import('../src/street/motion/studio/replayHead.ts')

// Structural header only. The browser review supplies the full painted PNG.
const header = Buffer.from('89504e470d0a1a0a0000000d494844520000040000000400ff','hex')
for (const [id,name] of ['Zak','Zoe'].entries()) {
  const path = new URL('../public/street/athletes/'+name.toLowerCase()+'-head.bin',import.meta.url)
  const head = headModel(new Uint8Array(readFileSync(path)).buffer,id)
  test(name+' bakes the projection at the eyes, lips and temple feather',()=>{
    const alpha = portraitMask(head)
    assert.equal(alpha.length,320*320)
    for (const [x,y] of [[98,92],[222,92],[160,225]]) assert.equal(alpha[y*320+x],255)
    assert.equal(alpha[0],0)
    const fade = alpha.findIndex(x=>x>100&&x<150)
    assert.ok(fade>0)
    const pixels = new Uint8ClampedArray(4*alpha.length).fill(255)
    blendPortrait(pixels,[0,100,255],alpha)
    assert.deepEqual([...pixels.slice(0,4)],[0,100,255,255])
    assert.equal(pixels[4*fade],alpha[fade])
    assert.equal(pixels[4*fade+3],255)
    assert.equal(pixels[4*(92*320+98)],255)
  })

  for (const stance of ['idle','welcome']) test(name+' '+stance+' exports the anatomical face on the Creator and the skinned runner',()=>{
    const look = stance==='welcome' ? coachLooks[name] : switchModel(initialLook,id)
    const studio = creatorGeometry(look,stance,head)
    const replay = replayGeometry(look,replayHead(look,head))
    const rig = buildRig(replay.sourceVertices)
    const bind = bindReplay(replay,rig)
    const face = model=>model.groups.find(section=>section.name==='Face')
    const coordinates = model=>Array.from(face(model).indices,i=>model.uv[2*i+1])
    // Both poses use the same projected triangles and bare scalp margin.
    assert.deepEqual(coordinates(studio),coordinates(replay))
    const {sourceIndex,sourceVertices:v,uv} = replay
    const ids = face(replay).indices
    let plain=0,painted=0
    for (let i=0;i<ids.length;i+=3) {
      const points=ids.subarray(i,i+3)
      const bare=points.every(j=>v[10*sourceIndex[j]+8]===0)
      if (bare) plain++
      else painted++
      for (const j of points) {
        const p=10*sourceIndex[j]
        assert.equal(v[p+9],15.8125)
        assert.equal(rig.bones[bind.jointIndices[j]].name,'Head')
        assert.equal(uv[2*j],v[p+6]*.5)
        assert.equal(uv[2*j+1],v[p+7]*(bare?.125:.5))
      }
    }
    assert.ok(plain>2000&&painted>5000)
    for (const bytes of [creatorGLB(studio,header),replayGLB(replay,header,rig,bind)]) {
      const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
      assert.equal(doc.images.length,1)
      assert.equal(doc.materials.filter(m=>m.name==='MI_Runnit_Face').length,1)
    }
  })
}
