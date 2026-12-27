import test from 'node:test'
import assert from 'node:assert/strict'
import { locationPermission } from '../src/lib/locationPermission.ts'
import { courseLocation } from '../src/lib/courseLocation.ts'
import { streetAuthPulse } from '../src/street/sessionPulse.ts'

function setup(t,preview=false){
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1800000000000})
  const browser=Object.assign(new EventTarget(),{isSecureContext:true,location:{href:'https://example.test/routes'},setTimeout,clearTimeout})
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'})
  const device={geolocation:{}},restore=[]
  for(const [key,value] of Object.entries({window:browser,document:doc,navigator:device})){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    restore.push(()=>prior?Object.defineProperty(globalThis,key,prior):delete globalThis[key])
  }
  const session=new AbortController(),calls=[]
  const fixture={browser,doc,device,session,calls,state:{note:''}}
  // Deliver callbacks even after cancellation to exercise the owner guard
  // independently of the browser and readPosition's own timeout wrapper.
  const directory=courseLocation(preview?undefined:session.signal,state=>fixture.state=state,
    (fix,fail,options,signal)=>calls.push({fix,fail,options,signal}))
  t.after(()=>{try{directory.close()}finally{restore.forEach(fn=>fn())}})
  return Object.assign(fixture,directory)
}

function position(accuracy=5,timestamp=Date.now(),longitude=9,latitude=48){
  return {coords:{longitude,latitude,accuracy},timestamp}
}

test('one explicit local fix, cancellation on a second tap, no refresh and expiry from acquisition time',t=>{
  const f=setup(t)
  assert.equal(f.calls.length,0)
  f.toggle()
  assert.ok(f.state.pending)
  f.toggle()
  const [first]=f.calls
  assert.equal(f.calls.length,1)
  assert.ok(first.signal.aborted)
  f.toggle()
  const second=f.calls[1]
  assert.deepEqual(second.options,{maximumAge:0,timeout:10000,enableHighAccuracy:true})
  first.fix(position())
  first.fail({code:1})
  assert.ok(f.state.pending)
  const sample=position(59.1)
  t.mock.timers.tick(2000)
  second.fix(sample)
  assert.deepEqual(f.state.point,[9,48])
  assert.match(f.state.note,/Luftlinie zum Start · GPS ± 60 m/)
  t.mock.timers.tick(27999)
  assert.deepEqual(f.state.point,[9,48])
  t.mock.timers.tick(1)
  assert.ok(second.signal.aborted)
  assert.equal(f.state.point,undefined)
  assert.match(f.state.note,/abgelaufen/)
  assert.equal(f.calls.length,2)
})

for(const first of ['resume','pageshow'])test('a late GPS fix cannot cross the app pause, '+first+' first',t=>{
  const f=setup(t)
  f.toggle()
  f.doc.dispatchEvent(new Event('pause'))
  assert.ok(f.calls[0].signal.aborted)
  f.calls[0].fix(position())
  assert.deepEqual(f.state,{note:''})
  f.browser.dispatchEvent(new Event('pagehide'))
  const resume=()=>f.doc.dispatchEvent(new Event('resume'))
  const show=()=>f.browser.dispatchEvent(new Event('pageshow'))
  const [early,late]=first==='resume'?[resume,show]:[show,resume]
  early()
  f.doc.dispatchEvent(new Event('visibilitychange'))
  f.toggle()
  assert.equal(f.calls.length,1)
  // A directory mounted during suspension must inherit the same holds.
  f.close()
  const next=courseLocation(f.session.signal,state=>f.state=state,
    (fix,fail,options,signal)=>f.calls.push({fix,signal}))
  try{
    next.toggle()
    assert.equal(f.calls.length,1)
    late()
    assert.equal(f.calls.length,1)
    next.toggle()
    f.calls[1].fix(position())
    assert.deepEqual(f.state.point,[9,48])
    f.doc.dispatchEvent(new Event('resume'))
    assert.ok(f.calls[1].signal.aborted)
    assert.deepEqual(f.state,{note:''})
    next.toggle()
    f.calls[2].fix(position())
    assert.deepEqual(f.state.point,[9,48])
  }finally{next.close()}
})

test('hiding, page suspension and session retirement discard points and pending requests without restarting',t=>{
  const f=setup(t)
  f.toggle()
  f.doc.visibilityState='hidden'
  f.doc.dispatchEvent(new Event('visibilitychange'))
  f.toggle()
  f.doc.visibilityState='visible'
  f.doc.dispatchEvent(new Event('visibilitychange'))
  f.calls[0].fix(position())
  assert.ok(f.calls[0].signal.aborted)
  assert.deepEqual(f.state,{note:''})
  f.toggle()
  f.calls[1].fix(position())
  f.browser.dispatchEvent(new Event('pagehide'))
  f.toggle()
  f.browser.dispatchEvent(new Event('pageshow'))
  assert.equal(f.calls.length,2)
  assert.deepEqual(f.state,{note:''})
  f.toggle()
  f.session.abort()
  f.calls[2].fix(position())
  f.toggle()
  assert.ok(f.calls[2].signal.aborted)
  assert.deepEqual(f.state,{note:''})
  assert.equal(f.calls.length,3)
})

test('unmount and logout cannot leak a previous fix, timer or permission callback into a replacement',async t=>{
  const f=setup(t)
  let resolve
  f.device.permissions={query:()=>new Promise(done=>resolve=done)}
  f.toggle()
  const old=resolve
  f.calls[0].fix(position())
  f.toggle()
  t.mock.timers.tick(1000)
  f.toggle()
  f.calls[1].fix(position())
  old(Object.assign(new EventTarget(),{state:'denied'}))
  await Promise.resolve()
  t.mock.timers.tick(29000)
  assert.ok(f.state.point)
  f.session.abort()
  assert.deepEqual(f.state,{note:''})
  const next=new AbortController()
  const fresh=courseLocation(next.signal,state=>f.state=state,(fix,fail,opts,signal)=>f.calls.push({fix,signal}))
  fresh.toggle()
  fresh.close()
  f.calls[2].fix(position())
  fresh.toggle()
  assert.ok(f.calls[2].signal.aborted)
  assert.equal(f.calls.length,3)
  assert.ok(f.state.pending)
})

test('denial and revocation retire both prompts and results, permissions query is optional and tap-only',async t=>{
  const f=setup(t)
  const permission=Object.assign(new EventTarget(),{state:'granted'})
  let queries=0
  f.device.permissions={query:async options=>{queries++;assert.equal(options.name,'geolocation');return permission}}
  assert.equal(queries,0)
  f.toggle()
  await Promise.resolve()
  assert.equal(queries,1)
  f.calls[0].fix(position())
  assert.ok(f.state.point)
  permission.state='prompt'
  permission.dispatchEvent(new Event('change'))
  assert.ok(f.calls[0].signal.aborted)
  assert.equal(f.state.point,undefined)
  permission.state='denied'
  f.toggle()
  await Promise.resolve()
  f.calls[1].fix(position())
  assert.equal(f.state.point,undefined)
  assert.match(f.state.note,/erlauben/)
  f.device.permissions.query=()=>{throw Error('not implemented')}
  f.toggle()
  f.calls[2].fix(position())
  assert.ok(f.state.point)
})

test('insecure contexts, stale, future, malformed and inaccurate fixes and late success after timeout fail closed',t=>{
  const f=setup(t)
  f.browser.isSecureContext=false
  f.toggle()
  assert.equal(f.calls.length,0)
  f.browser.isSecureContext=true
  for(const sample of [null,{},position(0),position(60.01),position(Infinity),position(NaN),
    position(4,Date.now()-1),position(4,Date.now()+1),position(4,NaN),position(4,String(Date.now())),
    position(4,Date.now(),181),position(4,Date.now(),9,86)]){
    f.toggle()
    const latest=f.calls.at(-1)
    latest.fix(sample)
    assert.ok(latest.signal.aborted)
    assert.ok(!f.state.pending && !f.state.point && f.state.note)
  }
  f.toggle()
  t.mock.timers.tick(10000)
  f.calls.at(-1).fix(position())
  assert.match(f.state.note,/Kein aktueller Standort/)
  f.toggle()
  const timedOut=f.calls.at(-1)
  timedOut.fail()
  timedOut.fix(position())
  assert.ok(timedOut.signal.aborted)
  assert.equal(f.state.point,undefined)
})

test('V172 retains its unbound one-shot options, cached-fix limit and cross-tab cancellation',t=>{
  const f=setup(t,true)
  f.toggle()
  assert.deepEqual(f.calls[0].options,{maximumAge:0,timeout:10000})
  f.calls[0].fix(position(80,Date.now()-29999))
  assert.ok(f.state.point)
  f.browser.dispatchEvent(Object.assign(new Event('storage'),{key:streetAuthPulse}))
  assert.deepEqual(f.state,{note:''})
  f.toggle()
  f.calls[1].fix(position(4,Date.now()-1))
  assert.match(f.state.note,/Kein aktueller Standort/)
  f.toggle()
  f.calls[2].fail({code:1})
  assert.match(f.state.note,/Standort im Browser erlauben/)
})

test('the bundled app directs runners to iPhone settings while web sessions retain website instructions',t=>{
  const f=setup(t)
  for(const [href,app] of [
    ['capacitor://localhost/routes?id=123',true],
    ['https://localhost/routes',false],
    ['capacitor://localhost.example/routes',false],
    ['https://example.test/ghost-run?mode=solo',false],
  ]){
    f.browser.location.href=href
    f.toggle()
    f.calls.at(-1).fail({code:1})
    const help=locationPermission()
    assert.equal(f.state.note,help.short+' und erneut versuchen.')
    if(app){
      assert.match(f.state.note,/RUNNIT/)
      assert.match(help.detail,/RUNNIT.*Ortungsdienste.*Genauer Standort/)
      assert.equal(help.settings,'iPhone-Einstellungen')
      assert.doesNotMatch(Object.values(help).join(' '),/Website|Browser|HTTPS/)
    }else{
      assert.match(f.state.note,/Standort im Browser erlauben/)
      assert.match(help.detail,/Website.*Browser-Einstellungen/)
      assert.equal(help.settings,'Browser-Einstellungen')
    }
  }
})
