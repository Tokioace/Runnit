import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {extractHead} from '../scripts/athletes/heads.mjs'
import {athleteLens, athleteModel, headModel, prepareHeads} from '../src/street/motion/studio/athleteModel.ts'

for(const [id,name] of ['zak','zoe'].entries()){
  const bytes=new Uint8Array(readFileSync(new URL('../scripts/athletes/fixtures/'+name+'.bin',import.meta.url))).buffer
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
  test(name+' has a continuous hem around each thigh with no open side cut',()=>{
    const {vertices:v,indices:f}=athleteModel(bytes,id)
    const edges=new Map()
    for(let i=0;i<f.length;i+=3){
      if(v[12*f[i]+11]!==12)continue
      for(let k=0;k<3;k++){
        const a=f[i+k],b=f[i+(k+1)%3]
        const key=Math.min(a,b)*65536+Math.max(a,b)
        edges.set(key,(edges.get(key)??0)+1)
      }
    }
    // Boundary edges in the lower kit are allowed only on the hem plane.
    const hem=new Map()
    for(const [key,uses] of edges){
      assert.ok(uses<=2)
      if(uses!==1)continue
      const a=Math.floor(key/65536),b=key%65536
      if(Math.min(v[a*12+7],v[b*12+7])>=105)continue
      for(const i of [a,b]){
        assert.ok(Math.abs(v[12*i+7]-69.4)<.01,'open side above the hem')
        if(!hem.has(i))hem.set(i,[])
        hem.get(i).push(i===a?b:a)
      }
    }
    const loops=[]
    while(hem.size){
      const start=hem.keys().next().value
      const sign=Math.sign(v[start*12])
      let prev=-1,current=start
      do{
        assert.equal(Math.sign(v[current*12]),sign)
        const next=hem.get(current)
        assert.equal(next?.length,2)
        hem.delete(current)
        const neighbor=next.find(i=>i!==prev)
        prev=current
        current=neighbor
      }while(current!==start)
      loops.push(sign)
    }
    assert.deepEqual(loops.sort(),[-1,1])
  })
  test(name+' fits the full body and face throughout a turn on short and tall devices',()=>{
    const {vertices:v}=athleteModel(bytes,id)
    for(const portrait of [true,false])for(const aspect of [.5,1.6])for(let step=0;step<48;step++){
      const yaw=step*Math.PI/24,cos=Math.cos(yaw),sin=Math.sin(yaw)
      const {x,y,width,height,distance}=athleteLens(id,portrait,yaw,aspect)
      let extent=0
      for(let i=0;i<v.length;i+=12){
        if(portrait&&v[i+1]<(id?145:155))continue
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

const heads=['zak','zoe'].map(name=>new Uint8Array(readFileSync(new URL('../public/street/athletes/'+name+'-head.bin',import.meta.url))).buffer)
test('compact Creator heads reproduce the shipped study and reject stale or malformed data',()=>{
  for(const [id,name] of ['zak','zoe'].entries()){
    const full=new Uint8Array(readFileSync(new URL('../scripts/athletes/fixtures/'+name+'.bin',import.meta.url))).buffer
    const bytes=heads[id]
    assert.deepEqual(Buffer.from(bytes),extractHead(full,id))
    const head=headModel(bytes,id)
    assert.equal(head.opticsCount,0)
    assert.ok(head.indices.length>26000)
    assert.ok(bytes.byteLength<170000)
    assert.throws(()=>headModel(bytes,1-id),/revision/)
    assert.throws(()=>headModel(full,id),/header/)
    assert.throws(()=>athleteModel(bytes,id),/header/)
    assert.throws(()=>headModel(bytes.slice(0,-2),id),/ranges/)
    const corrupt=bytes.slice(0)
    new Uint8Array(corrupt)[25]^=1
    assert.throws(()=>headModel(corrupt,id),/revision/)
  }
})

test('Creator tolerates one unavailable head and ignores requests after context loss',async t=>{
  t.mock.method(globalThis,'fetch',async path=>path.endsWith('zoe-head.bin')?new Response(heads[1]):new Response('',{status:404}))
  const request=new AbortController()
  const [zak,zoe]=await prepareHeads(request)
  assert.equal(zak,undefined)
  assert.ok(zoe.indices.length)
  request.abort()
  assert.deepEqual(await prepareHeads(request),[undefined,undefined])
})
