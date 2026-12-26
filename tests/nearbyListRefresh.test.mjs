import test from 'node:test'
import assert from 'node:assert/strict'
import {watchNearbyList} from '../src/lib/nearbyListRefresh.ts'

function fixture(t,entering=false,age=0){
  t.mock.timers.enable({apis:['Date','setTimeout'],now:100000})
  const win=Object.assign(new EventTarget(),{setTimeout,clearTimeout,navigator:{onLine:true}})
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'})
  const state={last:Date.now()-age,ready:true,reads:0}
  const session=new AbortController()
  const stop=watchNearbyList(session.signal,entering,()=>state.last,()=>state.ready,()=>{
    state.last=Date.now()
    state.reads++
  },win,doc,Date.now)
  t.after(stop)
  return {state,stop,session,tick:ms=>t.mock.timers.tick(ms),
    signal:name=>win.dispatchEvent(new Event(name)),
    online(value){win.navigator.onLine=value;this.signal(value?'online':'offline')},
    visible(value){doc.visibilityState=value?'visible':'hidden';doc.dispatchEvent(new Event('visibilitychange'))}}
}

test('opening a stale list refreshes immediately, reopening a recent one respects the minimum interval',t=>{
  const {tick,state}=fixture(t,true,7000)
  tick(0)
  assert.equal(state.reads,1)
  tick(14999)
  assert.equal(state.reads,1)
  tick(1)
  assert.equal(state.reads,2)
})

test('a location or subscription read moves the list refresh without a burst',t=>{
  const {tick,state}=fixture(t,true,1000)
  tick(5499)
  assert.equal(state.reads,0)
  state.last=Date.now()
  tick(6499)
  assert.equal(state.reads,0)
  tick(1)
  assert.equal(state.reads,1)
  tick(12000)
  state.last=Date.now()
  tick(14999)
  assert.equal(state.reads,1)
  tick(1)
  assert.equal(state.reads,2)
})

test('a cold list has no second immediate read, and a busy or stale cycle is skipped',t=>{
  const {tick,state}=fixture(t)
  tick(14999)
  assert.equal(state.reads,0)
  state.ready=false
  tick(1)
  tick(15000)
  assert.equal(state.reads,0)
  state.ready=true
  tick(15000)
  assert.equal(state.reads,1)
})

test('a hidden, offline or cached list stays paused even on an early online event',t=>{
  const f=fixture(t)
  f.visible(false)
  f.tick(30000)
  f.visible(true)
  f.online(false)
  f.tick(30000)
  f.signal('pagehide')
  f.online(true)
  f.tick(30000)
  assert.equal(f.state.reads,0)
  f.signal('pageshow')
  f.tick(14999)
  assert.equal(f.state.reads,0)
  f.tick(1)
  assert.equal(f.state.reads,1)
})

for(const reason of ['abort','unmount'])test('no delayed list requests after '+reason,t=>{
  const f=fixture(t,true)
  if(reason==='abort')f.session.abort()
  else f.stop()
  f.signal('pageshow')
  f.online(true)
  f.tick(30000)
  assert.equal(f.state.reads,0)
})
