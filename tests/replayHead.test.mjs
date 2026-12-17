import {readFileSync} from 'node:fs'
import {headModel,prepareHeads} from '../src/street/motion/studio/athleteModel.ts'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { choices, initialLook, coachLooks } from '../src/street/motion/settings.ts'
import { introKit, replayPose, openReplayTrack } from '../src/street/motion/introTrack.ts'

const mesh = new URL('../src/street/motion/studio/mesh.ts',import.meta.url)
const hooks = registerHooks({
  resolve(id,context,next) {
    return next(context.parentURL===mesh.href && id==='../settings'?'../settings.ts':id,context)
  }
})
const { replayHead } = await import('../src/street/motion/studio/replayHead.ts').finally(()=>hooks.deregister())
const { tailor, stride, palette } = await import(mesh.href)

const bytes=['zak','zoe'].map(name=>new Uint8Array(readFileSync(new URL('../public/street/athletes/'+name+'-head.bin',import.meta.url))).buffer)
const heads=bytes.map((data,id)=>headModel(data,id))
test('an enlarged replay fetches the selected anatomical head only', async t=>{
  const paths=[]
  t.mock.method(globalThis,'fetch',async path=>{
    paths.push(path)
    return new Response(bytes[1])
  })
  assert.deepEqual(await prepareHeads(new AbortController(),1),[undefined,heads[1]])
  assert.deepEqual(paths,['/street/athletes/zoe-head.bin'])
})

test('anatomical replay keeps portrait UV, temple mask and one 16-bit draw across hairstyles',()=>{
  for(const coach of Object.values(coachLooks))for(const hair of choices.hair.keys()){
    const look={...coach,hair,accessory:hair%choices.accessory.length,face:hair%3}
    const model=heads[look.model]
    const head=replayHead(look,model)
    const {vertices:v,indices}=head
    assert.ok(v.length/10<=25000)
    const studio=tailor(look,'face','sprint',model)
    assert.deepEqual(indices,studio.indices)
    let painted=0,unpainted=0
    for(let i=0,j=0;i<v.length;i+=10,j+=stride){
      if(studio.vertices[j+11]!==45)continue
      assert.equal(v[i+9],15.8125)
      assert.equal(v[i+6],studio.vertices[j+9])
      assert.equal(v[i+7],studio.vertices[j+10])
      assert.equal(v[i+8],studio.vertices[j+7])
      if(v[i+8]===1)painted++
      if(v[i+8]===0)unpainted++
    }
    assert.ok(painted&&unpainted)
    const kit=introKit(look,false,undefined,true,true,head)
    assert.ok(kit.vertices.length/10<=65535)
    assert.ok(kit.indices.every(i=>i<kit.vertices.length/10))
    assert.deepEqual(kit.vertices.subarray(-v.length),v)
  }
})

test('Replay keeps the Creator portrait, hairline, palette and unposed head landmarks', () => {
  for (const look of Object.values(coachLooks)) {
    const { vertices:v, indices } = replayHead(look)
    const studio = tailor(look,'face','sprint')
    assert.deepEqual(indices,studio.indices)
    assert.equal(v.length/10,studio.vertices.length/stride)
    const rgb = hex=>[1,3,5].map(i=>Math.fround(parseInt(hex.slice(i,i+2),16)/255))
    const skin = rgb(choices.skin[look.skin])
    const visor = rgb(look.accent===3?'#fe44a3':'#126df7')
    let eyes=0,nose=0,chin=0,ears=0,glass=0
    for(let i=0,j=0;i<v.length;i+=10,j+=stride){
      const t=v[i+9]
      if(t===15.0625){
        const a=studio.vertices
        assert.equal(v[i+6],a[j+9])
        assert.equal(v[i+7],a[j+10])
        assert.equal(v[i+8],a[j+6])
        if(Math.abs(v[i+7]-.49)<.01&&Math.abs(Math.abs(v[i+6]-.5)-.12)<.01){
          assert.ok(v[i]>13&&v[i+1]>22&&v[i+1]<26&&Math.abs(v[i+2])>5)
          eyes++
        }
        if(v[i+6]===.5&&Math.abs(v[i+7]-.64)<.01)nose=Math.max(nose,v[i])
        if(v[i+6]===.5&&v[i+7]===1&&v[i+1]<2)chin++
      } else if(t===15.1875||t===15.5){
        assert.deepEqual(Array.from(v.subarray(i+6,i+9)),t===15.5?visor:skin)
        if(t===15.5)glass++
        else ears++
      }
    }
    assert.ok(eyes>=2&&nose>23&&chin===1&&ears&&glass)
  }
})

test('Replay head fits 16-bit vertex addresses and keeps triangle materials across all hair and accessory types', () => {
  for(const accessory of choices.accessory.keys()){
    const hair=accessory%choices.hair.length
    const look={...initialLook,hair,accessory,model:hair%2,face:hair%3}
    const {vertices:v,indices}=replayHead(look)
    assert.ok(v.every(Number.isFinite)&&v.length%10===0&&v.length/10<65536)
    assert.ok(indices instanceof Uint16Array && indices.length%3===0)
    assert.ok(indices.every((index,i)=>index<v.length/10&&v[index*10+9]===v[indices[i-i%3]*10+9]))
    const tags=new Set()
    for(let i=0;i<v.length;i+=10){
      assert.ok(Math.abs(Math.hypot(v[i+3],v[i+4],v[i+5])-1)<1e-6)
      for(let k=6;k<9;k++)assert.ok(v[i+k]>=0&&v[i+k]<=1)
      tags.add(v[i+9])
    }
    assert.equal(tags.has(15.375),accessory===2)
    assert.equal(tags.has(15.5),[0,6,7].includes(accessory))
    assert.equal(tags.has(15.625),accessory===5)
    assert.equal(tags.has(16.25),hair===2||hair===5)
    assert.equal(tags.has(16.3125),hair===5)
  }
  for(const hair of [-1,NaN,Infinity,.5,choices.hair.length])
    assert.throws(()=>replayHead({...initialLook,hair}),/Invalid replay look/)
})

// Project the two animated joints and the hood through the film shader's
// pitch, roll and yaw. The standing Creator's hanging locks would cut
// through the raised hood as the runner leaves the blocks.
test('Ponytail and braids stay attached and clear the hood during the drive and upright stride', () => {
  const joints = new Float32Array(42*4), twist = new Float32Array(42*2)
  function point(bone,x,y,z){
    const p=bone*4,q=bone*2
    const c=Math.cos(joints[p+3]),s=Math.sin(joints[p+3])
    const a=Math.cos(twist[q]),b=Math.sin(twist[q]),u=Math.cos(twist[q+1]),v=Math.sin(twist[q+1])
    const X=x*c-y*s,Y=x*s+y*c,Z=v*Y+u*z
    return [joints[p]+a*X+b*Z,joints[p+1]+u*Y-v*z,joints[p+2]-b*X+a*Z]
  }
  for(const hair of [2,5])for(const [model,head] of [heads[0],heads[1],undefined].entries()){
    const {vertices:v}=replayHead({...coachLooks.Zoe,hair,model:head?model:1},head)
    for(const m of [0,.1,.3,.75,1,2,3.8,16,17,18,19,50,60,100]){
      const {phase}=replayPose(joints,twist,m)
      const [x,y]=hair===2?[-24,44]:[-18,48]
      const cuff=point(15,x+(head?3:0),y-(head?5:0),0)
      const hood=point(14,-21,97,0)
      // The hood rings fit in a box centred at (-21,97,0) with half
      // extents (19,16,30). Project its three unit axes with the torso.
      const axes=[point(14,-20,97,0),point(14,-21,98,0),point(14,-21,97,1)]
        .map(p=>p.map((x,k)=>x-hood[k]))
      let nearest=Infinity
      for(let i=0;i<v.length;i+=10)if(v[i+9]>=16){
        const t=Math.max(0,Math.min(1,(-v[i]-26)/99))
        const sway=t*t*(3-2*t)*(6*Math.sin(6.283*phase+v[i]*.036)-3)
        const [x,y,z]=point(16,v[i],v[i+1],v[i+2]+sway)
        nearest=Math.min(nearest,Math.hypot(x-cuff[0],y-cuff[1],z-cuff[2]))
        const [dx,dy,dz]=axes.map(([a,b,c])=>Math.abs((x-hood[0])*a+(y-hood[1])*b+(z-hood[2])*c))
        assert.ok(dx>19||dy>16||dz>30)
      }
      assert.ok(nearest<4)
    }
  }
})

test('enlarged replay binds exactly one Studio head and tapers only the neck on the existing running body',()=>{
  for(const look of Object.values(coachLooks)){
    const head=replayHead(look)
    const kit=(high,printed=true,replay=true,ghost=false)=>introKit(look,ghost,undefined,replay,printed,high?head:undefined)
    const high=kit(true),light=kit(false)
    const body=({vertices:v})=>{
      const result=[]
      for(let i=0;i<v.length;i+=10)if(v[i+9]<15||v[i+9]>=17)
        result.push(...v.subarray(i,i+10))
      return result
    }
    const fitted=body(high),original=body(light)
    // Only the neck changes on the torso. The nape has to reach inside
    // the skull even at the end of the stride, behind the jaw hinge.
    const neck=fitted.findIndex((v,i)=>i%10===9&&v===14.1875)-9
    assert.ok(neck>=0)
    const ring=12*10
    let nape=false
    for(let i=0;i<6*ring;i+=10){
      if(fitted[neck+i]<-12 && fitted[neck+i+1]>133)nape=true
      assert.equal(fitted[neck+i+9],14.1875)
      if(i<2*ring){
        assert.equal(original[neck+i+9],14)
        assert.equal(original[neck+i+1],i<ring?96:127)
      }
    }
    assert.ok(nape)
    assert.deepEqual(fitted.slice(0,neck),original.slice(0,neck))
    assert.deepEqual(fitted.slice(neck+6*ring),original.slice(neck+2*ring))
    assert.equal(high.trailStart,high.indices.length)
    const start=fitted.length
    assert.deepEqual(high.vertices.subarray(start),head.vertices)
    assert.ok(high.vertices.length/10<=65535)
    const triangles=high.indices.subarray(-head.indices.length)
    assert.ok(triangles.every((idx,i)=>idx===head.indices[i]+start/10))
    assert.ok(high.indices.subarray(0,-triangles.length).every(idx=>idx<start/10))
    for(const mode of [[false],[true,false,true],[true,false,false]]){
      assert.deepEqual(kit(true,...mode),kit(false,...mode))
    }
  }
})

test('both replay feet wear the selected Studio shoe with the original panels, trim and mirrored winding',()=>{
  for(const model of [0,1])for(const shoes of choices.shoes.keys()){
    const look={...initialLook,model,shoes,build:shoes%3,top:shoes,hair:5,accent:3}
    const head=replayHead(look,heads[model]),pair=head.shoes()
    const {vertices:source,indices:faces}=tailor(look,'shoes')
    const {vertices:v,indices}=pair,count=source.length/stride,dyes=palette(look)
    assert.equal(v.length,20*count)
    assert.equal(indices.length,2*faces.length)
    assert.ok(v.every(Number.isFinite))
    let floor=Infinity,painted=0
    for(let p=1;p<source.length;p+=stride)floor=Math.min(floor,source[p])
    for(const foot of [0,1]){
      const joint=foot?24:19
      for(let p=0,q=foot*count*10;p<source.length;p+=stride,q+=10){
        assert.equal(v[q],Math.fround(2*(source[p+2]+1)))
        assert.equal(v[q+1],Math.fround(2*(source[p+1]-floor)-16))
        assert.equal(v[q+2],(foot?-2:2)*source[p])
        assert.ok(Math.abs(Math.hypot(v[q+3],v[q+4],v[q+5])-1)<.001)
        if(source[p+11]%16===10){
          assert.equal(v[q+9],joint+.9375)
          assert.equal(v[q+6],source[p+9])
          assert.equal(v[q+7],source[p+10])
          painted++
        }else{
          assert.equal(v[q+9],joint)
          const red=source[p+6]
          for(let k=0;k<3;k++)assert.equal(v[q+6+k],red<0?dyes[(-red-1)*3+k]:source[p+6+k])
        }
      }
      for(let i=0;i<faces.length;i+=3){
        const j=i+foot*faces.length
        assert.equal(indices[j],faces[i]+foot*count)
        assert.equal(indices[j+1],faces[i+(foot?1:2)]+foot*count)
        assert.equal(indices[j+2],faces[i+(foot?2:1)]+foot*count)
      }
    }
    assert.ok(painted>0)
    const kit=introKit(look,false,undefined,true,true,head,pair)
    assert.ok(kit.vertices.length/10<=65535)
    assert.ok(kit.indices.every(i=>i<kit.vertices.length/10))
    assert.deepEqual(kit.vertices.subarray(-v.length-head.vertices.length,-head.vertices.length),v)
    const feet=kit.vertices.filter((n,i)=>i%10===9&&[19,24].includes(Math.floor(n)))
    assert.equal(feet.length,2*count)
  }
})

test('shoe hulls give the same clearance as every vertex from the blocks through the finish',()=>{
  const joints=new Float32Array(42*4),twist=new Float32Array(42*2)
  for(const shoes of choices.shoes.keys()){
    const {vertices:v,sole}=replayHead({...initialLook,shoes}).shoes()
    assert.ok(sole.length>4&&sole.length<=128)
    for(const distance of [0,.08,.25,.7,1.5,2,3,4,5,7,12,18,35,49.9,50,59.9,60,100]){
      const {near,far,floor}=replayPose(joints,twist,distance,sole)
      for(const [foot,leg] of [near,far].entries()){
        const {j,clearance,c,s}=leg
        let low=Infinity
        for(let i=foot*v.length/2;i<(foot+1)*v.length/2;i+=10)low=Math.min(low,s*v[i]+c*v[i+1])
        assert.ok(Math.abs(joints[j+1]+low-(clearance-Math.min(0,floor)))<.0001)
        assert.ok(joints[j+1]+low>=-.0001)
      }
    }
  }
})

test('a denied shoe texture keeps the portrait and a denied Studio buffer retries compact geometry once',t=>{
  globalThis.Path2D=class {}
  t.after(()=>{delete globalThis.Path2D})
  const stub=methods=>new Proxy(methods,{get:(target,key)=>target[key]??(()=>{})})
  const tile={getContext:()=>stub({canvas:tile,createLinearGradient:()=>stub({}),createRadialGradient:()=>stub({})})}
  const head=replayHead(coachLooks.Zak)
  for(const [failures,denyShoes] of [[0,false],[1,false],[2,false],[0,true]]){
    let attempts=0,deleted=0,buffers=0,textures=0,error=0
    const defines=[],geometry=[],uploads=[],pairs=[]
    const gl=stub({
      NO_ERROR:0,getError(){const previous=error;error=0;return previous},
      createProgram(){attempts++;return {}},getProgramParameter:()=>true,createBuffer:()=>({}),
      createTexture:()=>({}),createShader:()=>({}),
      texSubImage3D(...args){
        uploads.push(args[4])
        if(denyShoes&&args[4]===2)error=0x0505
      },
      shaderSource(_,text){defines.push(text.includes('#define STUDIO_HEAD'))},
      bufferData(_,data){
        if(data instanceof Float32Array){
          geometry.push(data.some((v,i)=>i%10===9&&v===15.1875))
          pairs.push(data.some((v,i)=>i%10===9&&v===19.9375)&&data.some((v,i)=>i%10===9&&v===24.9375))
          if(attempts<=failures)error=0x0505
        }
      },
      deleteProgram(){deleted++},deleteBuffer(){buffers++},deleteTexture(){textures++},
    })
    const canvas={width:448,height:448,getContext:()=>gl,ownerDocument:{createElement:()=>tile}}
    const scene=openReplayTrack(canvas,coachLooks.Zak,head)
    assert.equal(!!scene,failures<2)
    assert.equal(attempts,failures?2:1)
    assert.deepEqual(geometry,failures?[true,false]:[true])
    assert.deepEqual(pairs,denyShoes?[false]:geometry)
    assert.deepEqual(uploads,failures||denyShoes?[0,1,2,0,1]:[0,1,2])
    assert.deepEqual(defines,geometry.flatMap(d=>[d,d]))
    assert.equal(deleted,failures)
    scene?.paint(18,60)
    scene?.close()
    assert.equal(deleted,attempts)
    assert.equal(buffers,attempts*2)
    assert.equal(textures,attempts+Number(denyShoes))
  }
})

test('braid ridges retain the selected dye between the tie and moving tips',()=>{
  for(const tint of choices.tint.keys()){
    const {vertices:v}=replayHead({...coachLooks.Zoe,tint})
    const rgb=[1,3,5].map(i=>Math.fround(parseInt(choices.tint[tint].slice(i,i+2),16)/255))
    const ridge=new Set()
    for(let i=0;i<v.length;i+=10)if(v[i+9]===16.25){
      for(let k=0;k<3;k++)assert.ok(v[i+6+k]>=rgb[k]&&v[i+6+k]<=1)
      ridge.add(v[i+7])
    }
    assert.ok(ridge.size>10)
  }
})
