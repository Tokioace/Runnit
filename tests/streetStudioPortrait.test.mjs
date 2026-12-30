import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {cityLooks} from '../src/street/city/looks.ts'
import {choices,initialLook,catalogueKey} from '../src/street/motion/settings.ts'
import {paint,preparePortrait,preparePortraits} from '../src/street/motion/studio/garments.ts'

test('legacy exports keep all nine cuts inside the original 36 face and skin tiles',async t=>{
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
    assert.equal(await preparePortrait(0),true)
    assert.deepEqual(requests.splice(0),mode==='broken'?paths:[paths[1]])
  }
  assert.equal(await preparePortraits(),true)
  assert.deepEqual(requests,[])
  const draws=[]
  const ctx={canvas:{width:512},setTransform(){},fillRect(){},
    drawImage(image,...args){draws.push([image.src,...args])}}
  for(const model of choices.model.keys())for(const face of choices.face.keys())for(const skin of choices.skin.keys()){
    paint(ctx,{...initialLook,model,face,skin},undefined,'head')
    assert.deepEqual(draws.splice(0),[[paths[model],320*(skin%3),640*[0,1,2,1,2,0,1,2,0][face]+320*Math.floor(skin/3),320,320,96,160,320,320]])
  }
})

test('a single coach loads independently and a timed-out sheet cannot overwrite a successful retry',async t=>{
  const sheets=await import('../src/street/motion/studio/garments.ts?retry')
  const late=Promise.withResolvers(),requests=[]
  t.mock.timers.enable({apis:['setTimeout']})
  globalThis.Image=class{
    naturalWidth=960
    naturalHeight=1920
    async decode(){
      requests.push(this)
      if(requests.length===2)await late.promise
    }
  }
  t.after(()=>{delete globalThis.Image})
  assert.equal(await sheets.preparePortrait(1),true)
  assert.deepEqual(requests.map(image=>image.src),['/street/athlete-split.webp'])
  const first=sheets.preparePortrait(0)
  assert.equal(sheets.preparePortrait(0),first)
  assert.equal(await sheets.preparePortrait(1),true)
  t.mock.timers.tick(1800)
  assert.equal(await first,false)
  assert.equal(await sheets.preparePortraits(),true)
  late.resolve()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(requests.length,3)
  const draws=[]
  const ctx={canvas:{width:512},setTransform(){},fillRect(){},drawImage(image){draws.push(image)}}
  for(const model of [0,1])sheets.paint(ctx,{...initialLook,model},undefined,'head')
  assert.equal(draws[0],requests[2])
  assert.equal(draws[1],requests[0])
})

test('every Creator head option and city runner has its own transparent offline thumbnail',()=>{
  const seen=new Map()
  function verify(key,width,height){
    const bytes=readFileSync(new URL('../public/street/kit/'+key+'.webp',import.meta.url))
    assert.equal(bytes.toString('ascii',0,4),'RIFF',key)
    assert.equal(bytes.readUInt32LE(4)+8,bytes.length,key)
    assert.equal(bytes.toString('ascii',8,12),'WEBP',key)
    // The gallery exports WebP with an extended header. Also accept an
    // alpha-bearing lossless stream after offline compression.
    if(bytes.toString('ascii',12,16)==='VP8L'){
      const packed=bytes.readUInt32LE(21)
      assert.equal(bytes[20],0x2f,key)
      assert.ok(packed&0x10000000,key)
      assert.equal((packed&0x3fff)+1,width,key)
      assert.equal(((packed>>>14)&0x3fff)+1,height,key)
    }else{
      assert.equal(bytes.toString('ascii',12,16),'VP8X',key)
      assert.ok(bytes[20]&16,key)
      assert.equal(bytes.readUIntLE(24,3)+1,width,key)
      assert.equal(bytes.readUIntLE(27,3)+1,height,key)
    }
    const digest=createHash('sha256').update(bytes).digest('hex')
    assert.ok(!seen.has(digest),key+' duplicates '+seen.get(digest))
    seen.set(digest,key)
  }
  for(const model of choices.model.keys())for(const field of ['face','hair','accessory']){
    for(const index of choices[field].keys())verify(catalogueKey(field,index,model),192,240)
  }
  for(const name of Object.keys(cityLooks))verify('city-'+name,320,320)
})
