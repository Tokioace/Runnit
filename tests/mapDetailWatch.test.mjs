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
  const watch=(session,userId)=>watchMapDetails(map,()=>view.permitted,status=>states.push(status),{session,userId,
    load:(cell,signal)=>new Promise(resolve=>requests.push({cell,signal,resolve})),paint:(_,data)=>paints.push(data)})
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

test('city and editor share a completed cell during cooldown only for the same login and account',async t=>{
  const h=harness(t,4000000)
  const login=new AbortController(),other=new AbortController()
  const city=h.watch(login.signal,'runner')
  h.tick(1250)
  h.requests[0].resolve(['courtyard'])
  await Promise.resolve()
  city()
  for(const [signal,user] of [[other.signal,'runner'],[login.signal,'other']]){
    const close=h.watch(signal,user)
    assert.deepEqual(h.paints.at(-1),[])
    close()
  }
  const editor=h.watch(login.signal,'runner')
  assert.deepEqual(h.paints.at(-1),['courtyard'])
  assert.equal(h.requests.length,1)
  h.view.lng+=.01
  h.move()
  assert.deepEqual(h.paints.at(-1),[])
  h.view.lng-=.01
  h.move()
  assert.deepEqual(h.paints.at(-1),['courtyard'])
  login.abort()
  assert.deepEqual(h.paints.at(-1),[])
  assert.equal(h.listeners.size,0)
  editor()
})

test('turning off permission discards the survey, even if re-enabled within the minute',async t=>{
  const h=harness(t,5000000)
  const {signal}=new AbortController()
  const city=h.watch(signal,'runner')
  h.tick(1250)
  h.requests[0].resolve(['garage'])
  await Promise.resolve()
  assert.deepEqual(h.paints.at(-1),['garage'])
  h.view.permitted=false
  city()
  h.view.permitted=true
  const stop=h.watch(signal,'runner')
  h.tick(59999)
  assert.deepEqual(h.paints.at(-1),[])
  assert.equal(h.requests.length,1)
  h.tick(1)
  assert.equal(h.requests.length,2)
  stop()
})

test('a later visit after cooldown requests fresh geometry',async t=>{
  const h=harness(t,6000000)
  const {signal}=new AbortController()
  const stop=h.watch(signal,'runner')
  h.tick(1250)
  h.requests[0].resolve(['old'])
  await Promise.resolve()
  stop()
  h.tick(60001)
  const close=h.watch(signal,'runner')
  assert.deepEqual(h.paints.at(-1),[])
  h.tick(1250)
  assert.equal(h.requests.length,2)
  close()
})

test('a lane stays put across the rounding seam until the neighbouring survey replaces it',async t=>{
  const h=harness(t,7000000)
  h.view.lng=10.24499
  const close=h.watch()
  h.tick(1250)
  const lane=[{name:'original'}]
  h.requests[0].resolve(lane)
  await Promise.resolve()
  const count=h.paints.length
  // About 1.5 m of motion at this latitude, inside both survey boxes.
  h.view.lng=10.24501
  h.move()
  h.tick(59000)
  assert.equal(h.paints.length,count)
  assert.equal(h.requests.length,1)
  h.tick(1000)
  assert.equal(h.requests[1].cell,'48.76,10.25')
  assert.equal(h.paints.at(-1),lane)
  h.requests[1].resolve(['neighbour'])
  await Promise.resolve()
  assert.deepEqual(h.paints.slice(count),[['neighbour']])
  close()
})

test('GPS jitter reuses the visible area and crossing its outer edge clears it even within one target cell',async t=>{
  const h=harness(t,8000000)
  const login=new AbortController()
  const close=h.watch(login.signal,'runner')
  h.tick(1250)
  h.requests[0].resolve(['garden'])
  await Promise.resolve()
  h.tick(61000)
  const count=h.paints.length
  for(const lat of [48.76501,48.76499,48.76501,48.76499]){
    h.view.lat=lat
    h.move()
    h.tick(400)
  }
  h.tick(5000)
  assert.equal(h.paints.length,count)
  assert.equal(h.requests.length,1)
  assert.equal(h.states.at(-1),'ready')
  h.view.lat=48.7651
  h.move()
  assert.deepEqual(h.paints.at(-1),['garden'])
  h.view.lat=48.7666
  h.move()
  assert.deepEqual(h.paints.at(-1),[])
  h.tick(1250)
  login.abort()
  assert.ok(h.requests[1].signal.aborted)
  close()
})
