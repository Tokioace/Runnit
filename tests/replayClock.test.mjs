import test from 'node:test'
import assert from 'node:assert/strict'
import {watchReplay} from '../src/street/motion/replayClock.ts'

function replay(t,{playing=true,time=-780,reduced=false,rate=1}={}){
  const media=Object.assign(new EventTarget(),{matches:reduced})
  const page=Object.assign(new EventTarget(),{hidden:false})
  let now=1000,frame=0
  const queue=new Map(),painted=[],stopped=[]
  t.mock.method(performance,'now',()=>now)
  const globals={
    window:{matchMedia:()=>media},document:page,
    requestAnimationFrame:cb=>{queue.set(++frame,cb);return frame},
    cancelAnimationFrame:id=>queue.delete(id)
  }
  for(const [name,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name]})
  }
  const position={current:time}
  const close=watchReplay({position,playing,duration:9000,rate,expanded:()=>true,
    seek:value=>painted.push(value),stop:done=>stopped.push(done)})
  function advance(ms){
    now+=ms
    const frames=[...queue.values()]
    queue.clear()
    for(const paint of frames)paint(now)
  }
  function change(matches){
    media.matches=matches
    media.dispatchEvent(new Event('change'))
  }
  return {position,advance,change,painted,stopped,queue,close,page}
}

test('reduced motion drops the remaining start animation without advancing race time',t=>{
  const r=replay(t,{rate:.5})
  r.advance(200)
  assert.equal(r.position.current,-680)
  r.change(true)
  assert.equal(r.painted.at(-1),0)
  r.advance(60)
  assert.equal(r.painted.at(-1),30)
  r.change(false)
  r.advance(80)
  r.change(true)
  assert.equal(r.position.current,70)
  r.advance(20000)
  assert.deepEqual(r.stopped,[true])
  assert.equal(r.painted.at(-1),9000)
  assert.equal(r.queue.size,0)
  r.close()
})

test('paused start follows motion preferences but never schedules playback',t=>{
  const r=replay(t,{playing:false,time:-360})
  r.change(true)
  r.advance(1000)
  r.change(false)
  assert.equal(r.position.current,0)
  assert.deepEqual(r.painted,[0])
  assert.equal(r.queue.size,0)
  assert.deepEqual(r.stopped,[])
  r.close()
})

test('a late preference change is applied on mount and cleanup retires the clock',t=>{
  const r=replay(t,{reduced:true})
  assert.equal(r.position.current,0)
  r.advance(90)
  r.page.hidden=true
  r.page.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(r.stopped,[false])
  r.close()
  r.position.current=-780
  r.change(true)
  r.advance(500)
  assert.equal(r.position.current,-780)
  assert.equal(r.queue.size,0)
})

test('a pause just after GO cannot leave the last pre-start label visible at 120 Hz',t=>{
  const r=replay(t,{time:-12})
  r.advance(8)
  assert.equal(r.painted.at(-1),-4)
  r.advance(8)
  r.close()
  assert.equal(r.position.current,4)
  assert.equal(r.painted.at(-1),4)
})
