import test from 'node:test'
import assert from 'node:assert/strict'
import {watchMapDetails} from '../src/lib/mapDetailWatch.ts'

function harness(t,now){
  t.mock.timers.enable({apis:['Date','setTimeout'],now})
  const win=Object.assign(new EventTarget(),{setTimeout,clearTimeout})
  const doc=Object.assign(new EventTarget(),{hidden:false})
  const network={onLine:true}
  for(const [name,value] of Object.entries({window:win,document:doc,navigator:network})){
    const property=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>property?Object.defineProperty(globalThis,name,property):delete globalThis[name])
  }
  const listeners=new Map(),requests=[],paints=[],states=[]
  const view={zoom:17,lat:48.761,lng:10.237,moving:false,permitted:true}
  const map={
    on:(name,fn)=>listeners.set(name,fn),off:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name)},
    getZoom:()=>view.zoom,getLayer:id=>id==='runnit-skyline',getCenter:()=>view,
    getStyle:()=>true,isMoving:()=>view.moving
  }
  const watch=()=>watchMapDetails(map,()=>view.permitted,status=>states.push(status),
    (cell,signal)=>new Promise(resolve=>requests.push({cell,signal,resolve})),(_,data)=>paints.push(data))
  return {watch,requests,paints,states,view,doc,win,network,listeners,
    tick:ms=>t.mock.timers.tick(ms),move:()=>listeners.get('moveend')?.()}
}

test('no detail request until enabled, visible, zoomed in and stationary',async t=>{
  const h=harness(t,1000000)
  h.view.permitted=false
  const stop=h.watch()
  h.tick(2000)
  h.view.permitted=true
  h.view.zoom=15
  h.move()
  h.tick(2000)
  assert.equal(h.states.at(-1),'overview')
  h.view.zoom=17
  h.move()
  h.doc.hidden=true
  h.doc.dispatchEvent(new Event('visibilitychange'))
  h.tick(2000)
  h.doc.hidden=false
  h.view.moving=true
  h.doc.dispatchEvent(new Event('visibilitychange'))
  h.tick(2000)
  assert.equal(h.requests.length,0)
  h.view.moving=false
  h.move()
  h.tick(2000)
  assert.equal(h.requests.length,1)
  assert.equal(h.requests[0].cell,'48.76,10.24')
  h.requests[0].resolve(['survey'])
  await Promise.resolve()
  assert.equal(h.states.at(-1),'ready')
  h.view.lng+=.001
  h.move()
  h.tick(70000)
  assert.equal(h.requests.length,1)
  assert.deepEqual(h.paints.at(-1),['survey'])
  stop()
  assert.deepEqual(h.paints.at(-1),[])
  assert.equal(h.listeners.size,0)
})

test('old responses never reach a new cell or session, even on an immediate reopen',async t=>{
  const h=harness(t,2000000)
  const stop=h.watch()
  h.tick(1250)
  h.view.lng+=.01
  h.move()
  assert.ok(h.requests[0].signal.aborted)
  h.requests[0].resolve(['old'])
  await Promise.resolve()
  stop()
  const close=h.watch()
  h.tick(59999)
  assert.equal(h.requests.length,1)
  h.tick(1)
  assert.equal(h.requests[1].cell,'48.76,10.25')
  h.view.permitted=false
  close()
  assert.ok(h.requests[1].signal.aborted)
  h.requests[1].resolve(['revoked'])
  await Promise.resolve()
  assert.ok(h.paints.every(rows=>!rows.length))
  assert.equal(h.listeners.size,0)
})

test('returning online retries only while the map is open and in the foreground',async t=>{
  const h=harness(t,3000000)
  h.network.onLine=false
  const stop=h.watch()
  h.tick(1250)
  assert.equal(h.states.at(-1),'unavailable')
  h.doc.dispatchEvent(new Event('pause'))
  h.network.onLine=true
  h.win.dispatchEvent(new Event('online'))
  h.tick(70000)
  assert.equal(h.requests.length,0)
  h.doc.dispatchEvent(new Event('resume'))
  h.tick(1250)
  assert.equal(h.requests.length,1)
  h.requests[0].resolve([])
  await Promise.resolve()
  assert.equal(h.states.at(-1),'empty')
  h.view.zoom=14
  h.move()
  assert.equal(h.states.at(-1),'overview')
  stop()
})
