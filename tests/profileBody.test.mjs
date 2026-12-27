import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {choices,parseLook,profileBody,teamLook} from '../src/street/motion/settings.ts'
import {athleteSource} from '../src/street/motion/studio/athleteSource.ts'
import {hideShield} from '../src/street/motion/studio/comicModel.ts'
import {compactSheet} from '../src/street/motion/compactStride.ts'

for(const [model,name] of ['zak','zoe'].entries()){
  test(name+' keeps one RCB2 body for every top, bottom and shoe, including restored profiles',async t=>{
    const base=teamLook(model,false)
    const count=[0,0]
    const keys=Object.keys(choices)
    const special=model?{top:8,legs:7,shoes:2,skin:5,accessory:7}:{top:6,legs:4,shoes:0,accessory:6}
    for(const top of choices.top.keys())for(const legs of choices.legs.keys())for(const shoes of choices.shoes.keys()){
      const restored=parseLook(JSON.parse(JSON.stringify({...base,top,legs,shoes})))
      assert.equal(profileBody(restored),model)
      count[profileBody(restored)]++
      if(top!==base.top||legs!==base.legs||shoes!==base.shoes)assert.equal(compactSheet(restored),undefined)
    }
    assert.equal(count[model],504)
    assert.equal(count[1-model],0)
    for(const key of keys.filter(k=>k!=='model'))for(const value of choices[key].keys()){
      assert.equal(profileBody({...base,...special,[key]:value}),model)
    }
    const bytes=readFileSync(new URL('../public/street/athletes/'+name+'-comic.bin',import.meta.url))
    const fetch=t.mock.method(globalThis,'fetch',async url=>{
      assert.equal(url,'/street/athletes/'+name+'-comic.bin')
      return new Response(bytes)
    })
    const body=await athleteSource(profileBody(parseLook({...base,...special})),new AbortController().signal)
    assert.equal(fetch.mock.callCount(),1)
    assert.ok(body.indices instanceof Uint32Array)
    assert.equal(body.vertices.byteLength,14*bytes.readUInt32LE(4))
    assert.equal(body.firstIndex(hideShield(model,special.accessory),special.accessory),0)
    assert.ok(body.firstIndex(hideShield(model,1),1)>=body.visor)
  })
}

test('live profile surfaces do not import the retired modular or drawing paths',()=>{
  const live=['motion/ReplayRunner.tsx','motion/studio/Studio.tsx','motion/studio/profileStill.ts',
    'motion/studio/savedAthlete.ts','motion/Intro.tsx','ui/PairLane.tsx','ui/SprintReplay.tsx','ui/RacePreview.tsx']
  for(const path of live){
    const source=readFileSync(new URL('../src/street/'+path,import.meta.url),'utf8')
    assert.doesNotMatch(source,/openReplayTrack|openProfileReplay|openProfileAthlete|ModularStudio|sprintModel\(|<Sprinter\b|\.\/Sprinter['"]/,path)
  }
})
