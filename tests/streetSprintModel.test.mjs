import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { choices, initialLook } from '../src/street/motion/settings.ts'
import { headModel } from '../src/street/motion/studio/athleteModel.ts'
import { fitBody } from '../src/street/motion/studio/fitBody.ts'

const studio=new URL('../src/street/motion/studio/',import.meta.url)
const hooks=registerHooks({
  resolve(id,context,next){
    if(context.parentURL?.startsWith(studio.href)&&['./mesh','./garments','../settings'].includes(id))id+='.ts'
    return next(id,context)
  }
})
const { sprintModel, relaxedArm, stride }=await import(new URL('mesh.ts',studio))
const { renderer }=await import(new URL('renderer.ts',studio))
hooks.deregister()
const heads=['zak','zoe'].map((name,id)=>{
  const file=new URL('../public/street/athletes/'+name+'-head.bin',import.meta.url)
  return headModel(new Uint8Array(readFileSync(file)).buffer,id)
})

// Observe the full-size Creator uploads before any camera or idle animation.
function creator(t,ready){
  const stub=methods=>new Proxy(methods,{get:(obj,key)=>obj[key]??(()=>{})})
  const ctx=stub({createLinearGradient:()=>stub({}),createRadialGradient:()=>stub({})})
  ctx.canvas={getContext:()=>ctx}
  globalThis.document={createElement:()=>ctx.canvas}
  globalThis.Path2D=class {}
  const uploads=[]
  const gl=stub({
    createProgram:()=>({}),createShader:()=>({}),getProgramParameter:()=>true,
    createVertexArray:()=>({}),createTexture:()=>({}),createBuffer:()=>({}),
    bufferData:(_,array)=>uploads.push(array)
  })
  const device=renderer({getContext:()=>gl},ready,false,undefined,heads)
  t.after(()=>{device.dispose();delete globalThis.document;delete globalThis.Path2D})
  return kit=>{
    uploads.length=0
    device.fit(kit)
    assert.equal(uploads.length,2)
    return uploads
  }
}

for(const ready of [false,true])test('sprint mesh preserves Creator uploads and anatomical ranges, fitted head '+ready,t=>{
  const capture=creator(t,ready)
  for(const id of choices.model.keys())for(const top of choices.top.keys()){
    // Exercise every clothing cut on each body. Include the braced hoodie
    // arm, cropped hem, bulky cargos, high boots, braids and both visors.
    const kit={...initialLook,model:id,top,build:top%3,legs:(top+1)%8,shoes:top%7,hair:top%7,accessory:top%8}
    const [vertices,indices]=capture(kit)
    const {model,sides}=sprintModel(kit,ready?heads[id]:undefined)
    assert.deepEqual(model.vertices,vertices)
    assert.deepEqual(model.indices,indices)
    assert.deepEqual(sides.map(side=>side.sign),[-1,1])
    assert.equal(sides[0].end,sides[1].arm)
    assert.equal(sides[1].end,vertices.length/stride)
    const tag=i=>vertices[i*stride+11]
    for(const side of sides){
      const {sign,arm,leg,shoe,end,shoulder,elbow,wrist,hip,knee,ankle}=side
      assert.ok(arm<leg&&leg<shoe-4&&shoe<end)
      for(let i=arm;i<leg;i++)assert.equal(tag(i)>>4,3)
      for(let i=leg;i<end;i++){
        assert.equal(tag(i)>>4,0)
        assert.equal(tag(i)===9,i>=shoe-4&&i<shoe)
        if(tag(i)===10)assert.ok(i>=shoe)
      }
      assert.ok(shoulder[1]>elbow[1]&&elbow[1]>wrist[1])
      assert.ok(hip[1]>knee[1]&&knee[1]>ankle[1])
      for(const point of [shoulder,elbow,wrist,hip,knee,ankle]){
        assert.ok(point.every(Number.isFinite)&&point[0]*sign>0)
      }
      assert.ok(Math.abs(knee[1]-(ready?(id?52.4:54.4):49))<.001)
      assert.equal(ankle[1],10)
      if(top===3&&sign>0){
        assert.ok(elbow[0]>wrist[0]&&elbow[2]<0&&wrist[1]>100)
      }else{
        const centre=relaxedArm(kit,sign)
        for(const [y,point] of [[143,shoulder],[117,elbow],[92,wrist]]){
          const p=new Float32Array([...centre(0,y,0),0,0,1,0,0,0,0,0,56])
          if(ready)fitBody(p,kit)
          assert.ok(point.every((x,i)=>Math.abs(x-p[i])<.0001))
        }
      }
    }
    const right=indices.subarray(model.shoe.first,model.shoe.first+model.shoe.count)
    assert.ok(right.length&&right.every(i=>i>=sides[1].shoe&&i<sides[1].end))
  }
})
