import test from 'node:test'
import assert from 'node:assert/strict'
import {teamLook,teamModel,teamColors} from '../src/street/motion/studio/teamLook.ts'
import {readFileSync} from 'node:fs'
import {comicModel,teamLens,inspectionLens} from '../src/street/motion/studio/comicModel.ts'
import {choices,coachLooks,getLook,initialLook,parseLook,switchModel,hasVisor,visorStyle} from '../src/street/motion/settings.ts'

test('new runners start with Zak without writing over a guest, legacy outfit or partial record',t=>{
  const saved = new Map()
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>saved.get(key)??null,
    setItem:(key,value)=>saved.set(key,value)
  }})
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
  const first=getLook('new')
  assert.deepEqual(first,teamLook(0,false))
  first.accent=5
  assert.deepEqual(getLook('new'),teamLook(0,false))
  assert.deepEqual(getLook(),teamLook(0,false))
  assert.equal(saved.size,0)
  const key='runnit:street:v1:'+JSON.stringify(['old','runner'])
  for(const raw of ['null','[]','{}','{"skin":-1}', '{"other":1}']){
    saved.set(key,raw)
    assert.deepEqual(getLook('old'),teamLook(0,false))
    assert.equal(saved.get(key),raw)
  }
  for(const outfit of [initialLook,coachLooks.Zoe,{hair:2,skin:99},teamLook(1,false,2)]){
    const raw=JSON.stringify(outfit)
    saved.set(key,raw)
    assert.deepEqual(getLook('old'),parseLook(outfit))
    assert.equal(saved.get(key),raw)
    assert.deepEqual(getLook('new'),teamLook(0,false))
  }
  assert.deepEqual(parseLook(null),initialLook)
  assert.deepEqual(parseLook({hair:2,skin:99}),{...initialLook,hair:2})
})

test('switching a team model fits both athletes and keeps a chosen visor and personal palette',()=>{
  for(const id of [0,1])for(const style of [0,1,2]){
    const original=teamLook(id,false,style)
    const paired=teamLook(1-id,false,style)
    assert.deepEqual(switchModel(original,1-id),paired)
    assert.deepEqual(switchModel(paired,id),original)
    for(const accessory of [original.accessory,1]){
      for(const field of ['skin','tint','accent','fabric']){
        const custom={...original,accessory,[field]:5}
        const next=switchModel(custom,1-id)
        assert.equal(teamModel(next),1-id)
        assert.equal(next.accessory,accessory)
        for(const key of ['skin','tint','accent','fabric'])assert.equal(next[key],custom[key])
        assert.deepEqual(switchModel(next,id),custom)
      }
    }
    const tailored={...original,shoes:4}
    assert.deepEqual(switchModel(tailored,1-id),{...tailored,model:1-id})
  }
  assert.deepEqual(switchModel(initialLook,1),coachLooks.Zoe)
  assert.deepEqual(switchModel(coachLooks.Zoe,0),initialLook)
})

test('existing coach hoodies, default identities and custom outfits stay modular',()=>{
  for(const look of [initialLook,switchModel(initialLook,1),coachLooks.Zak,coachLooks.Zoe]){
    assert.equal(teamModel(look),undefined)
  }
  for(const id of [0,1]){
    const team=teamLook(id,false)
    for(const field of ['top','legs','shoes','face','hair','model','build']){
      const value=(team[field]+1)%choices[field].length
      assert.equal(teamModel({...team,[field]:value}),undefined,field)
    }
    for(const accessory of [2,3,5])assert.equal(teamModel({...team,accessory}),undefined)
  }
})

test('all team palettes and both supported visor states round-trip through the same twelve preferences',()=>{
  for(const model of [0,1])for(const hidden of [false,true]){
    const look=teamLook(model,hidden)
    assert.equal(look.accessory,hidden?(model?4:1):0)
    assert.equal(choices.top[look.top],'Team Shirt')
    assert.equal(choices.legs[look.legs],'Race Split')
    assert.equal(choices.shoes[look.shoes],'Sprint')
    assert.equal(Object.keys(look).length,12)
    for(const accent of choices.accent.keys())for(const fabric of choices.fabric.keys()){
      const input={...look,accent,fabric}
      const saved=parseLook(JSON.parse(JSON.stringify(input)))
      assert.deepEqual(saved,input)
      assert.equal(teamModel(saved),model)
    }
  }
})

test('team crops include the face centre, chest, shorts and shoe plane on tall and wide screens',()=>{
  for(const model of [0,1])for(const aspect of [.39,.48,.8,1,1.9]){
    for(const [frame,range] of Object.entries({
      body:[0,1.74],portrait:[1.42,1.68],head:[1.4,1.73],
      top:[.92,1.4],legs:[.3,.91],shoes:[0,.16]
    })){
      const {height,y,distance}=teamLens(model,frame,aspect)
      assert.ok(Number.isFinite(distance)&&distance>1)
      for(const point of range)assert.ok(Math.abs(point-y)<height/2,frame)
    }
  }
})

test('rotating a team shirt keeps the crown visible and the shoe view fits both soles',()=>{
  for(const [id,name] of ['zak','zoe'].entries()){
    const data=new Uint8Array(readFileSync(new URL('../public/street/athletes/'+name+'-comic.bin',import.meta.url))).buffer
    const {vertices}=comicModel(data,id)
    const view=new DataView(vertices.buffer,vertices.byteOffset,vertices.length)
    const val=i=>view.getInt16(i,true)/14500
    for(const frame of ['top','head','shoes'])for(const aspect of [.39,.53,.76,1,1.9]){
      const {height,y,depth,distance}=teamLens(id,frame,aspect)
      let vertical=0,horizontal=0
      for(let i=0;i<vertices.byteLength;i+=14){
        const shoes=frame==='shoes'
        if(shoes&&vertices[i+12]!==3)continue
        const dy=val(i+2)-y,r=Math.hypot(val(i),val(i+4)-depth)
        const ratio=r/distance
        vertical=Math.max(vertical,(shoes?Math.abs(dy):dy)*2/(height*(1-ratio)))
        if(shoes)horizontal=Math.max(horizontal,r*2/(height*aspect*Math.sqrt(1-ratio*ratio)))
      }
      assert.ok(vertical>0&&vertical<1&&horizontal<1,JSON.stringify({name,aspect,frame,vertical,horizontal}))
    }
  }
})

test('skin and hair changes keep the same team rig across a round trip',()=>{
  for(const id of [0,1])for(const hidden of [false,true]){
    const team=teamLook(id,hidden)
    for(const skin of choices.skin.keys())for(const tint of choices.tint.keys()){
      const look={...team,skin,tint}
      assert.equal(teamModel(parseLook(JSON.parse(JSON.stringify(look)))),id)
      assert.equal(teamModel({...look,top:0}),undefined)
      assert.deepEqual(teamColors(look),{
        accent:choices.accent[look.accent],fabric:choices.fabric[look.fabric],
        skin:skin===team.skin?undefined:choices.skin[skin],
        hair:tint===team.tint?undefined:choices.tint[tint]
      })
    }
  }
})

test('malformed colour indices cannot select a team model',()=>{
  for(const field of ['skin','tint','accent','fabric']){
    for(const value of [-1,6,'1',1.5,undefined])assert.equal(teamModel({...teamLook(0,false),[field]:value}),undefined)
  }
})

test('removing all accessories preserves Zoe’s team rig and the original 12 fields',()=>{
  for(const id of [0,1]){
    const team=teamLook(id,false)
    for(const accessory of [0,1,2,3,4,5,6,7,8,-1,'1','6',null]){
      const look={...team,accessory}
      const supported=[0,1,6,7].includes(accessory)||(id===1&&accessory===4)
      assert.equal(teamModel(look),supported?id:undefined)
      if(supported){
        const saved=parseLook(JSON.parse(JSON.stringify(look)))
        assert.deepEqual(saved,look)
        assert.equal(teamModel(saved),id)
        assert.equal(Object.keys(saved).length,12)
      }
    }
  }
})

test('gallery, saved team kit and replay use the same visor design on both athletes',()=>{
  for(const model of [0,1]){
    for(const [style,accessory] of [0,6,7].entries()){
      const look=teamLook(model,false,style)
      assert.equal(look.accessory,accessory)
      assert.equal(hasVisor(accessory),true)
      assert.equal(visorStyle(accessory),style)
      assert.equal(teamModel(look),model)
      const plain=teamLook(model,true,style)
      assert.equal(plain.accessory,model?4:1)
      assert.equal(visorStyle(plain.accessory),-1)
      assert.deepEqual(look,{...teamLook(model,false),accessory})
      for(const field of ['accent','fabric','skin','tint']){
        for(const i of choices[field].keys()){
          const saved=parseLook(JSON.parse(JSON.stringify({...look,[field]:i})))
          assert.equal(teamModel(saved),model)
          assert.equal(visorStyle(saved.accessory),style)
        }
      }
    }
  }
  for(const accessory of [1,2,3,4,5,8,'6',undefined])assert.equal(hasVisor(accessory),false)
})

test('personal cuts and hairstyles survive saved slots and refitting on either rig',()=>{
  assert.deepEqual(choices.face.slice(0,3),['Markant','Oval','Schmal'])
  assert.deepEqual(choices.hair.slice(0,7),['Undercut','Locken','Ponytail','Kurz','Buzz Cut','High Braids','Top Knot'])
  assert.equal(choices.face.length,9)
  assert.equal(choices.hair.length,10)
  for(const id of [0,1])for(const face of choices.face.keys())for(const hair of choices.hair.keys()){
    const item={...teamLook(id,false),face,hair,accessory:3}
    const restored=parseLook(JSON.parse(JSON.stringify(item)))
    assert.deepEqual(restored,item)
    assert.deepEqual(switchModel(restored,1-id),{...item,model:1-id})
  }
})

test('the live inspection crop enlarges both faces and keeps room for the visor switch',()=>{
  for(const id of [0,1])for(const aspect of [.39,.53,.76,1,1.8]){
    const {y,height,distance,depth}=inspectionLens(id,aspect)
    const eye=id?1.5344:1.5737
    assert.ok(height<teamLens(id,'portrait',aspect).height)
    const screenY=(level,z)=>.5-(level-y)/(height*(1-(z-depth)/distance))
    assert.ok(screenY(eye+.185,.15)>0)
    assert.ok(screenY(eye-.13,.15)<.75)
  }
})
