import test from 'node:test'
import assert from 'node:assert/strict'
import {startNativeAccount} from '../src/lib/nativeAccountStartup.ts'

function phone(initial='visible') {
  const win=new EventTarget(), doc=new EventTarget()
  doc.visibilityState=initial
  const states=[], pending=[]
  const gate=startNativeAccount(()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),
    state=>states.push(state),win,doc)
  const send=event=>win.dispatchEvent(new Event(event))
  const visibility=state=>{
    doc.visibilityState=state
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  return {...gate,states,pending,send,visibility}
}

test('a locked iPhone can recover at the next foreground transition without a tap',async()=>{
  const p=phone()
  p.pending[0].reject(new Error('locked'))
  await Promise.resolve()
  assert.deepEqual(p.states,['checking','paused'])
  p.send('online'); p.send('focus'); p.send('pageshow'); p.visibility('visible')
  assert.equal(p.pending.length,1)
  p.visibility('hidden'); p.send('focus'); await p.retry()
  assert.equal(p.pending.length,1)
  p.visibility('visible'); p.send('pageshow'); p.send('focus'); await p.retry()
  assert.equal(p.pending.length,2)
  p.pending[1].resolve(true)
  await Promise.resolve()
  p.visibility('hidden'); p.visibility('visible'); await p.retry()
  assert.deepEqual(p.states,['checking','paused','checking','ready'])
  assert.equal(p.pending.length,2)
})

test('coalesce returns during a slow failure and never repeat a successful read',async()=>{
  for(const first of [true,false]){
    const p=phone()
    for(let i=0;i<3;i++){p.visibility('hidden'); p.visibility('visible')}
    assert.equal(p.pending.length,1)
    p.pending[0].resolve(first)
    await Promise.resolve()
    assert.equal(p.pending.length,first?1:2)
    if(!first){
      p.pending[1].resolve(false)
      await Promise.resolve()
      assert.deepEqual(p.states,['checking','paused'])
      assert.equal(p.pending.length,2)
      const done=p.retry()
      p.pending[2].resolve(true)
      await done
    }
    assert.equal(p.states.at(-1),'ready')
    p.dispose()
  }
})

test('defer opening until both the page and the document have returned',async()=>{
  const p=phone('hidden')
  p.send('pagehide'); p.visibility('visible'); await p.retry()
  assert.equal(p.pending.length,0)
  p.send('pageshow')
  assert.equal(p.pending.length,1)
  p.send('pagehide')
  p.pending[0].resolve(true)
  await Promise.resolve()
  assert.deepEqual(p.states,['checking'])
  p.visibility('hidden'); p.send('pageshow')
  assert.equal(p.pending.length,1)
  p.visibility('visible')
  assert.equal(p.pending.length,2)
  p.pending[1].resolve(true)
  await Promise.resolve()
  assert.equal(p.states.at(-1),'ready')
})

test('disposing during a keychain read cancels the queued check and late result',async()=>{
  for(const value of [true,false]){
    const p=phone()
    p.send('pagehide');p.send('pageshow')
    p.dispose()
    p.pending[0].resolve(value)
    await Promise.resolve()
    p.send('pagehide');p.send('pageshow');await p.retry()
    assert.deepEqual(p.states,['checking'])
    assert.equal(p.pending.length,1)
  }
})
