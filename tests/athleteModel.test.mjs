import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {athleteLens, athleteModel} from '../src/street/motion/studio/athleteModel.ts'

for(const [id,name] of ['zak','zoe'].entries()){
  const bytes=new Uint8Array(readFileSync(new URL('../public/street/athletes/'+name+'.bin',import.meta.url))).buffer
  test(name+' has finite surfaces, fitted kit and a separate visor',()=>{
    const {vertices:v,indices:f,opticsCount}=athleteModel(bytes,id)
    assert.ok(v.every(Number.isFinite))
    const materials=new Set()
    for(let i=0;i<f.length;i+=3){
      const tag=v[f[i]*12+11]
      assert.equal(v[f[i+1]*12+11],tag)
      assert.equal(v[f[i+2]*12+11],tag)
      if(i<opticsCount)assert.ok(tag===5||tag===6)
      else {assert.notEqual(tag,5);materials.add(tag)}
    }
    for(const expected of [7,10,12,13])assert.ok(materials.has(expected))
    const ys=[]
    for(let i=0;i<v.length;i+=12){
      if(v[i+11]===13)ys.push(v[i+1])
      assert.ok(Math.abs(v[i])<42&&v[i+1]>=-1&&v[i+1]<195&&Math.abs(v[i+2])<48)
    }
    assert.ok(Math.abs(Math.max(...ys)-(id?170:180))<.1)
  })
  test(name+' fits the full body and face throughout a turn on short and tall devices',()=>{
    const {vertices:v}=athleteModel(bytes,id)
    for(const portrait of [true,false])for(const aspect of [.5,1.6])for(let step=0;step<48;step++){
      const yaw=step*Math.PI/24,cos=Math.cos(yaw),sin=Math.sin(yaw)
      const {x,y,width,height,distance}=athleteLens(id,portrait,yaw,aspect)
      let extent=0
      for(let i=0;i<v.length;i+=12){
        if(portrait&&v[i+1]<y-10)continue
        const scale=distance/(distance-cos*v[i+2]+sin*v[i])
        extent=Math.max(extent,2*scale*Math.max(Math.abs(cos*v[i]+sin*v[i+2]-x)/width,Math.abs(v[i+1]-y)/height))
      }
      assert.ok(extent<1,JSON.stringify({portrait,aspect,step,extent}))
    }
  })
  test(name+' rejects truncated, mismatched or out-of-bounds assets',()=>{
    assert.throws(()=>athleteModel(bytes.slice(0,15),id),/header/)
    assert.throws(()=>athleteModel(bytes.slice(0,-2),id),/ranges/)
    assert.throws(()=>athleteModel(bytes,1-id),/material/)
    const broken=bytes.slice(0)
    new DataView(broken).setUint16(bytes.byteLength-2,65535,true)
    assert.throws(()=>athleteModel(broken,id),/index/)
  })
}
