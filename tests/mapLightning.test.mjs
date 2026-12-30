import test from 'node:test'
import assert from 'node:assert/strict'
import {getEventListeners} from 'node:events'
import {stormAtHorizon} from '../src/lib/mapLightning.ts'

function fixture(t){
  t.mock.timers.enable({apis:['setTimeout']})
  const media=Object.assign(new EventTarget(),{matches:false})
  const before={window:globalThis.window,document:globalThis.document}
  globalThis.window={matchMedia:query=>{
    assert.equal(query,'(prefers-reduced-motion: reduce)')
    return media
  },setTimeout}
  globalThis.document={hidden:false}
  let flashes=0
  const bolt={style:{},toggleAttribute(name,value){
    assert.equal(name,'data-strike')
    assert.equal(value,true)
    flashes++
    this.lit=true
  },removeAttribute(name){
    assert.equal(name,'data-strike')
    this.lit=false
  }}
  const scene=stormAtHorizon(bolt)
  t.after(()=>{
    scene.dispose()
    for(const [key,value] of Object.entries(before)){
      if(value===undefined)delete globalThis[key]
      else globalThis[key]=value
    }
  })
  return {scene,bolt,media,tick:ms=>t.mock.timers.tick(ms),count:()=>flashes}
}

test('one visible horizon flash lasts 1200 ms and repeats only after a quiet interval',t=>{
  const {scene,bolt,tick,count}=fixture(t)
  scene.pause(false)
  tick(2299)
  assert.equal(count(),0)
  tick(1)
  assert.equal(bolt.lit,true)
  const left=parseFloat(bolt.style.left)
  assert.ok(left>=28&&left<=50)
  tick(1199)
  assert.equal(bolt.lit,true)
  tick(1)
  assert.equal(bolt.lit,false)
  tick(16999)
  assert.equal(count(),1)
  tick(18001)
  assert.equal(count(),2)
})

test('pause, hidden documents, reduced motion and disposal retire visible and pending flashes',t=>{
  const {scene,media,bolt,tick,count}=fixture(t)
  const motion=value=>{
    media.matches=value
    media.dispatchEvent(new Event('change'))
  }
  motion(true)
  scene.pause(false)
  tick(40000)
  assert.equal(count(),0)
  motion(false)
  tick(2300)
  assert.equal(bolt.lit,true)
  scene.pause(true)
  assert.equal(bolt.lit,false)
  tick(40000)
  scene.pause(false)
  document.hidden=true
  tick(2300)
  assert.equal(count(),1)
  document.hidden=false
  scene.pause(false)
  tick(2300)
  assert.equal(bolt.lit,true)
  motion(true)
  assert.equal(bolt.lit,false)
  tick(40000)
  motion(false)
  tick(2300)
  assert.equal(count(),3)
  scene.dispose()
  assert.equal(bolt.lit,false)
  assert.equal(getEventListeners(media,'change').length,0)
  scene.pause(false)
  tick(40000)
  assert.equal(count(),3)
})
