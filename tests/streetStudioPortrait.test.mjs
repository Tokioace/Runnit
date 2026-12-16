import {test} from 'node:test'
import assert from 'node:assert/strict'
import {choices,initialLook} from '../src/street/motion/settings.ts'
import {paint,preparePortraits} from '../src/street/motion/studio/garments.ts'

test('two local portrait sheets coalesce loads, retry a failed pair and select all 36 face and skin tiles',async t=>{
  assert.equal(await preparePortraits(),false)
  const requests=[]
  let mode='broken'
  globalThis.Image=class{
    naturalWidth=960
    naturalHeight=1920
    async decode(){
      requests.push(this.src)
      if(!this.src.endsWith('split.webp'))return
      if(mode==='broken')throw Error('Missing local asset')
      if(mode==='cropped')this.naturalWidth=384
    }
  }
  t.after(()=>{delete globalThis.Image})
  const paths=['/street/athlete-track.webp','/street/athlete-split.webp']
  for(mode of ['broken','cropped','ready']){
    const first=preparePortraits()
    assert.equal(first,preparePortraits())
    assert.equal(await first,mode==='ready')
    assert.deepEqual(requests.splice(0),paths)
  }
  assert.equal(await preparePortraits(),true)
  assert.deepEqual(requests,[])
  const draws=[]
  const ctx={canvas:{width:512},setTransform(){},fillRect(){},
    drawImage(image,...args){draws.push([image.src,...args])}}
  for(const model of choices.model.keys())for(const face of choices.face.keys())for(const skin of choices.skin.keys()){
    paint(ctx,{...initialLook,model,face,skin},undefined,'head')
    assert.deepEqual(draws.splice(0),[[paths[model],320*(skin%3),640*face+320*Math.floor(skin/3),320,320,96,160,320,320]])
  }
})
