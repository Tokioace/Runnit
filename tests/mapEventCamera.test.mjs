import test from 'node:test'
import assert from 'node:assert/strict'
import {createEventCamera} from '../src/lib/eventCamera.ts'

function scene(t,{compact=true,instant=false,tilt=68}={}){
  const doc=Object.assign(new EventTarget(),{hidden:false,querySelector:()=>null})
  t.after(()=>{delete globalThis.document;delete globalThis.window})
  globalThis.document=doc
  globalThis.window={matchMedia:()=>({matches:compact})}
  const classes=new Set()
  const button={classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)}}
  const flights=[],listeners=new Set()
  const start={lng:10.237,lat:48.761}
  const container={clientWidth:compact?390:980,clientHeight:800,getBoundingClientRect:()=>({top:0})}
  let zoom=16.65,pitch=tilt,here={x:325,y:330}
  const fire=()=>{for(const listener of [...listeners])listener()}
  const land=()=>{
    const f=flights.at(-1)
    zoom=f.zoom
    pitch=f.pitch
    here={x:container.clientWidth/2,y:400+f.offset[1]}
    fire()
  }
  const map={
    stop:fire,
    getCenter:()=>start,getZoom:()=>zoom,getPitch:()=>pitch,getBearing:()=>-13,
    getMaxZoom:()=>22,getContainer:()=>container,
    on(name,listener){assert.equal(name,'moveend');listeners.add(listener)},
    off(name,listener){assert.equal(name,'moveend');listeners.delete(listener)},
    project:()=>({...here,dist:()=>140}),
    flyTo(opts){
      flights.push(opts)
      assert.ok(!opts.essential)
      if(instant && opts.offset)land()
    },
    isMoving:()=>false
  }
  const camera=createEventCamera(map)
  const arrivals=[]
  const visit=(point=[10.24,48.76])=>camera.visit(point,button,back=>arrivals.push(back))
  return {camera,visit,flights,arrivals,classes,listeners,start,land,interrupt:fire,doc,pan:()=>{here.x+=50}}
}

test('the event opens after landing, closing it restores the original camera',t=>{
  const s=scene(t)
  s.visit()
  assert.equal(s.camera.flying,true)
  assert.ok(s.classes.has('is-approaching'))
  assert.equal(s.arrivals.length,0)
  assert.deepEqual(s.flights[0].center,[10.24,48.76])
  assert.ok(s.flights[0].offset[1]<0)
  s.land()
  assert.equal(s.arrivals.length,1)
  assert.equal(s.camera.flying,false)
  assert.equal(s.classes.size,0)
  assert.equal(s.listeners.size,0)
  s.arrivals[0]()
  assert.deepEqual(s.flights[1],{center:s.start,zoom:16.65,pitch:68,bearing:-13,duration:720})
})

test('instant landing stays flat and leaves space above a desktop event',t=>{
  const s=scene(t,{compact:false,instant:true,tilt:0})
  s.visit()
  assert.ok(s.flights[0].offset[1]>0)
  assert.equal(s.flights[0].pitch,0)
  assert.equal(s.arrivals.length,1)
  s.pan()
  s.arrivals[0]()
  assert.equal(s.flights.length,1)
})

test('an interrupted flight cannot reveal a card or keep old listeners',t=>{
  const s=scene(t)
  for(const stop of [s.interrupt,s.camera.cancel,()=>s.doc.dispatchEvent(new Event('pause')),
    ()=>s.doc.dispatchEvent(new Event('visibilitychange'))]){
    s.visit()
    stop()
    assert.equal(s.camera.flying,false)
    assert.equal(s.listeners.size,0)
    assert.equal(s.classes.size,0)
    assert.equal(s.arrivals.length,0)
  }
  s.visit()
  const [delayed]=s.listeners
  s.visit([10.25,48.75])
  delayed()
  assert.equal(s.arrivals.length,0)
  assert.equal(s.camera.flying,true)
  s.land()
  assert.equal(s.arrivals.length,1)
})
