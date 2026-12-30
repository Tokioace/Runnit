import assert from 'node:assert/strict'
import test from 'node:test'
import {forgetWeather,watchForecast} from '../src/lib/mapForecast.ts'

const minute=60_000
const reading=(kind='rain',age=0)=>({kind,at:Date.now()-age,wind:12,temperature:9})

function fixture(t){
  forgetWeather()
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2026,1,2,14)})
  const win=Object.assign(new EventTarget(),{setTimeout,clearTimeout})
  const doc=Object.assign(new EventTarget(),{hidden:false})
  const network={onLine:true}
  const canvas=new EventTarget(),requests=[],states=[],stops=[],restore=[]
  const events=(target,name)=>target.dispatchEvent(new Event(name))
  for(const [key,value] of Object.entries({window:win,document:doc,navigator:network})){
    const saved=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    restore.push(()=>saved?Object.defineProperty(globalThis,key,saved):delete globalThis[key])
  }
  // Never send a real request, even if a future implementation drops the injected loader.
  const fetcher=t.mock.method(globalThis,'fetch',async()=>{throw new Error('unexpected network')})
  let allowed=true,zoom=14,center={lat:48.761,lng:10.237}
  const map={
    getCenter:()=>center,getZoom:()=>zoom,
    on:(name,fn)=>canvas.addEventListener(name,fn),
    off:(name,fn)=>canvas.removeEventListener(name,fn),
  }
  function load(cell,signal){
    const delayed=Promise.withResolvers()
    requests.push({cell,signal,...delayed})
    return delayed.promise
  }
  t.after(()=>{
    try {stops.forEach(stop=>stop())}
    finally {forgetWeather();restore.forEach(reset=>reset())}
    assert.equal(fetcher.mock.callCount(),0)
  })
  return {
    requests,states,last:()=>states.at(-1),tick:ms=>t.mock.timers.tick(ms),
    allow:value=>allowed=value,
    start(owner='one'){
      const stop=watchForecast(map,owner,value=>states.push(value),()=>allowed,load)
      stops.push(stop)
      return stop
    },
    move(lng,end=true){center={...center,lng};if(end)events(canvas,'moveend')},
    zoom(value){zoom=value;events(canvas,'moveend')},
    visible(value){doc.hidden=!value;events(doc,'visibilitychange')},
    online(value){network.onLine=value;events(win,value?'online':'offline')},
    app:name=>events(doc,name),page:name=>events(win,name),
  }
}

test('settling rounds to one decimal and repeated fixes in that cell preserve the 15 minute refresh',async t=>{
  const f=fixture(t)
  f.start()
  f.tick(1500)
  f.move(10.24)
  assert.equal(f.requests.length,0)
  f.tick(100)
  assert.deepEqual(f.requests.map(r=>r.cell),['48.8,10.2'])
  const first=reading()
  f.requests[0].resolve(first)
  await Promise.resolve()
  assert.deepEqual(f.last(),first)
  f.tick(15*minute-1)
  f.move(-349.79)
  assert.equal(f.requests.length,1)
  f.tick(1)
  assert.equal(f.requests.length,2)
  assert.equal(f.requests[1].cell,'48.8,10.2')
  assert.deepEqual(f.last(),first,'a background refresh in the same cell keeps the sky visible')
  f.requests[1].resolve(reading('clouds'))
  await Promise.resolve()
  f.tick(15*minute)
  assert.equal(f.requests.length,3)
})

test('only the final cell wins after panning, and the overview aborts requests',async t=>{
  const f=fixture(t)
  f.zoom(10.9)
  f.start()
  f.tick(20*minute)
  assert.equal(f.last(),'overview')
  assert.equal(f.requests.length,0)
  f.zoom(11)
  f.tick(1600)
  f.move(10.31)
  assert.ok(f.requests[0].signal.aborted)
  f.tick(1200)
  f.move(10.42)
  f.tick(1599)
  assert.equal(f.requests.length,1)
  f.tick(1)
  assert.equal(f.requests[1].cell,'48.8,10.4')
  const current=reading('snow')
  f.requests[1].resolve(current)
  await Promise.resolve()
  f.requests[0].resolve(reading('storm'))
  await Promise.resolve()
  assert.deepEqual(f.last(),current)
  f.tick(15*minute)
  f.zoom(9)
  assert.ok(f.requests[2].signal.aborted)
  f.requests[2].reject(new Error('late failure'))
  await Promise.resolve()
  f.tick(20*minute)
  assert.equal(f.requests.length,3)
  assert.equal(f.last(),'overview')
})

test('a late response mid-gesture cannot leave loading stuck when the camera returns to its original cell',async t=>{
  const f=fixture(t)
  f.start()
  f.tick(1600)
  f.move(10.43,false)
  f.requests[0].resolve(reading('storm'))
  await Promise.resolve()
  assert.ok(!f.states.some(s=>s.kind==='storm'))
  f.move(10.22)
  f.tick(1600)
  assert.deepEqual(f.requests.map(r=>r.cell),['48.8,10.2','48.8,10.2'])
  f.requests[1].resolve(reading('clouds'))
  await Promise.resolve()
  assert.equal(f.last().kind,'clouds')
})

test('transport errors back off five minutes and an older valid observation expires at 35 minutes',async t=>{
  const f=fixture(t)
  f.start()
  f.tick(1600)
  f.requests[0].reject(new Error('timeout'))
  await Promise.resolve()
  assert.equal(f.last(),'unavailable')
  f.tick(5*minute-1)
  assert.equal(f.requests.length,1)
  f.tick(1)
  assert.equal(f.requests.length,2)
  f.requests[1].resolve(reading('drizzle',29*minute))
  await Promise.resolve()
  f.tick(6*minute-1)
  assert.equal(f.requests.length,2)
  f.tick(1)
  assert.equal(f.requests.length,3)
})

test('no consent means no fetch on move, visibility, resume or timer, and revocation suppresses late replies',async t=>{
  const f=fixture(t)
  f.allow(false)
  f.start()
  f.move(10.5)
  f.visible(true)
  f.page('pageshow')
  f.online(true)
  f.tick(20*minute)
  assert.equal(f.requests.length,0)
  f.allow(true)
  f.app('resume')
  f.tick(1600)
  assert.equal(f.requests.length,1)
  f.allow(false)
  f.requests[0].resolve(reading())
  await Promise.resolve()
  f.tick(20*minute)
  assert.equal(f.requests.length,1)
  assert.ok(!f.states.some(s=>s.kind))
})

test('visibility, app and page suspension, offline and disposal retire in-flight work',async t=>{
  const f=fixture(t)
  const stop=f.start()
  f.tick(1600)
  for(const [pause,resume] of [
    [()=>f.visible(false),()=>f.visible(true)],
    [()=>f.app('pause'),()=>f.app('resume')],
    [()=>f.page('pagehide'),()=>f.page('pageshow')],
    [()=>f.online(false),()=>f.online(true)],
  ]){
    const count=f.requests.length
    const request=f.requests.at(-1)
    pause()
    assert.ok(request.signal.aborted)
    request.resolve(reading())
    await Promise.resolve()
    f.move(11+count)
    f.tick(20*minute)
    assert.equal(f.requests.length,count)
    assert.ok(!f.states.some(s=>s.kind))
    resume()
    f.tick(1600)
    assert.equal(f.requests.length,count+1)
  }
  const pending=f.requests.at(-1)
  stop()
  assert.ok(pending.signal.aborted)
  const length=f.states.length
  pending.resolve(reading())
  await Promise.resolve()
  f.visible(true)
  f.app('resume')
  f.page('pageshow')
  f.online(true)
  f.move(18)
  f.tick(20*minute)
  assert.equal(f.states.length,length)
  assert.equal(f.requests.at(-1),pending)
})

test('returning to the same map reuses the remaining cache lifetime for its owner only',async t=>{
  const f=fixture(t)
  const stop=f.start()
  f.tick(1600)
  const cached=reading('fog')
  f.requests[0].resolve(cached)
  await Promise.resolve()
  stop()
  f.tick(8*minute)
  const close=f.start()
  f.tick(1600)
  assert.deepEqual(f.last(),cached)
  f.tick(7*minute-1601)
  assert.equal(f.requests.length,1)
  f.tick(1)
  assert.equal(f.requests.length,2)
  close()
  const next=f.start('two')
  f.tick(1600)
  assert.equal(f.requests.length,3)
  assert.equal(f.last(),'loading')
  f.requests[2].resolve(reading('snow'))
  await Promise.resolve()
  next()
  forgetWeather()
  f.start('two')
  f.tick(1600)
  assert.equal(f.requests.length,4)
})
