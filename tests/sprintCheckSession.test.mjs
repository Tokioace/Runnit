import test from 'node:test'
import assert from 'node:assert/strict'
import {bindSprintCheck} from '../src/lib/sprintCheckSession.ts'
import {legacySprint60} from '../src/lib/legacySprint60.ts'

const ok={data:'runnit/sprint-60-v1',status:200,error:null}
const unavailable={status:404,data:null,error:{}}

function setup(t, draft=true){
  const window=Object.assign(new EventTarget(),{location:{href:'https://test.invalid/map?distance=60'}})
  const document=Object.assign(new EventTarget(),{visibilityState:'visible'})
  const navigator={onLine:true}
  const cleanup=[]
  for(const [name,value] of Object.entries({window,document,navigator,__RUNNIT_LEGACY_951__:true})){
    const original=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    cleanup.push(()=>original?Object.defineProperty(globalThis,name,original):delete globalThis[name])
  }
  const login=new AbortController()
  const phases=[],requests=[],activations=[]
  let ready=true
  const sdk={rpc:(name,params)=>({abortSignal:signal=>{
    const response=Promise.withResolvers()
    requests.push({name,params,signal,...response})
    return response.promise
  }})}
  const binding=bindSprintCheck(sdk,login.signal,v=>phases.push(v),v=>activations.push(v),draft?()=>ready:undefined)
  t.after(()=>{binding.dispose();for(const restore of cleanup)restore()})
  return {...binding,login,requests,phases,activations,setReady:value=>{ready=value},
    event:name=>window.dispatchEvent(new Event(name)),
    visible:value=>{
      document.visibilityState=value?'visible':'hidden'
      document.dispatchEvent(new Event('visibilitychange'))
    }}
}

test('returning to an open host draft never swaps in a publish action automatically',async t=>{
  const s=setup(t)
  const pending=s.check()
  s.visible(false)
  s.event('pagehide')
  s.visible(true)
  s.event('online')
  s.event('pageshow')
  s.requests[0].resolve(ok)
  await pending
  assert.ok(s.requests[0].signal.aborted)
  assert.equal(s.requests.length,1)
  assert.equal(s.phases.at(-1),'initial')
  assert.deepEqual(s.activations,[])
  assert.equal(legacySprint60(60),true)
})

for(const action of ['dispose','abort']){
  test('a late draft reply cannot activate 60 m after '+action,async t=>{
    const s=setup(t)
    const pending=s.check()
    if(action==='dispose')s.dispose()
    else s.login.abort()
    s.requests[0].resolve(ok)
    await pending
    await s.check()
    assert.ok(s.requests[0].signal.aborted)
    assert.equal(s.requests.length,1)
    assert.deepEqual(s.activations,[])
    assert.equal(legacySprint60(60),true)
  })
}

test('a live duel blocks admission even if the draft and URL have not changed',async t=>{
  const s=setup(t)
  const pending=s.check()
  s.setReady(false)
  s.requests[0].resolve(ok)
  await pending
  await s.check()
  assert.equal(s.requests.length,1)
  assert.equal(s.phases.at(-1),'initial')
  assert.equal(legacySprint60(60),true)
  s.setReady(true)
  const retry=s.check()
  s.requests[1].resolve(unavailable)
  await retry
  assert.equal(s.phases.at(-1),'unconfirmed')
  assert.deepEqual(s.activations,[])
})

test('rankings still recheck on reconnect, sharing a single read across repeated events',async t=>{
  const s=setup(t,false)
  s.event('offline')
  s.event('online')
  s.event('online')
  assert.equal(s.requests.length,1)
  assert.equal(s.phases.at(-1),'checking')
  s.requests[0].resolve(unavailable)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(s.phases.at(-1),'unconfirmed')
  s.dispose()
  s.event('online')
  assert.equal(s.requests.length,1)
})

test('only an explicit successful check of a current draft can enable 60 m',async t=>{
  const s=setup(t)
  const pending=s.check()
  await s.check()
  s.event('online')
  assert.equal(s.phases.at(-1),'checking')
  assert.equal(s.requests.length,1)
  assert.equal(s.requests[0].name,'runnit_sprint_capability')
  assert.deepEqual(s.requests[0].params,{})
  s.requests[0].resolve(ok)
  await pending
  assert.deepEqual(s.activations,[true])
  assert.equal(legacySprint60(60),false)
})
