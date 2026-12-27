import test from 'node:test'
import assert from 'node:assert/strict'
import {releaseDetachedCanvas,ReplayStart,nextReplaySpeed,replaySpeed,watchReplay} from '../src/street/motion/replayClock.ts'

const installed=new WeakSet()
function replay(t,{playing=true,time=-780,reduced=false,rate=1,loading=false,hidden=false,firstFinishMs}={}){
  const media=Object.assign(new EventTarget(),{matches:reduced})
  const page=Object.assign(new EventTarget(),{hidden})
  let now=1000,frame=0
  const queue=new Map(),painted=[],stopped=[]
  t.mock.method(performance,'now',()=>now)
  const globals={
    window:Object.assign(new EventTarget(),{matchMedia:()=>media}),document:page,
    requestAnimationFrame:cb=>{queue.set(++frame,cb);return frame},
    cancelAnimationFrame:id=>queue.delete(id)
  }
  for(const [name,value] of Object.entries(globals)){
    // A test may mount several clocks. Restore only the original globals,
    // never a previous fake window that would leak into profile rendering.
    if(!installed.has(t)){
      const old=Object.getOwnPropertyDescriptor(globalThis,name)
      t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name]})
    }
    Object.defineProperty(globalThis,name,{value,configurable:true})
  }
  installed.add(t)
  const position={current:time}
  const model=new ReplayStart()
  model.prepare(loading)
  const close=watchReplay({model,position,playing,duration:9000,firstFinishMs,rate,expanded:()=>true,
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
  return {model,position,advance,change,painted,stopped,queue,close,page}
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

test('quarter-speed set and first steps run on one clock before the return to 1×',t=>{
  const r=replay(t,{rate:'start'})
  r.advance(3112)
  assert.equal(r.painted.at(-1),-2)
  r.advance(8)
  assert.equal(r.painted.at(-1),0)
  r.advance(5992)
  assert.equal(r.painted.at(-1),1498)
  assert.equal(replaySpeed('start',r.position.current),.25)
  r.advance(8)
  assert.equal(r.painted.at(-1),1500)
  assert.equal(replaySpeed('start',r.position.current),1)
  r.advance(120)
  assert.equal(r.painted.at(-1),1620)
  r.advance(7380)
  assert.deepEqual(r.stopped,[true])
  assert.equal(r.painted.at(-1),9000)
  r.close()
})

test('a late frame accounts for both speed changes without replaying missed frames',t=>{
  const r=replay(t,{rate:'start'})
  r.advance(9220)
  assert.deepEqual(r.painted,[1600])
  assert.equal(r.queue.size,1)
  r.close()
})

test('resuming during the first steps slows only the remaining fraction',t=>{
  const r=replay(t,{rate:'start',time:1350})
  r.advance(500)
  assert.equal(r.painted.at(-1),1475)
  r.advance(145)
  assert.equal(r.painted.at(-1),1545)
  r.close()
})

test('resuming after the first steps proceeds at normal pace',t=>{
  const r=replay(t,{rate:'start',time:3100})
  r.advance(80)
  assert.equal(r.painted.at(-1),3180)
  r.close()
})

test('a change to reduced motion skips only the set and keeps the requested slow start',t=>{
  const r=replay(t,{rate:'start'})
  r.advance(2000)
  assert.equal(r.position.current,-280)
  r.change(true)
  assert.equal(r.painted.at(-1),0)
  r.advance(4000)
  assert.equal(r.painted.at(-1),1000)
  r.advance(2200)
  assert.equal(r.painted.at(-1),1700)
  r.close()
})

test('finish slowdown remains at quarter speed even after a seek to the start',t=>{
  const r=replay(t,{time:0,rate:.25})
  r.advance(8000)
  assert.equal(r.painted.at(-1),2000)
  assert.equal(replaySpeed(.25,r.position.current),.25)
  r.close()
})

test('failed model loading cancels the lead-in and keeps quarter speed from zero',t=>{
  const r=replay(t,{rate:'start'})
  r.advance(800)
  assert.equal(r.position.current,-580)
  r.model.fail()
  assert.equal(r.painted.at(-1),0)
  r.advance(100)
  assert.equal(r.painted.at(-1),25)
  r.model.fail()
  r.advance(100)
  assert.equal(r.position.current,50)
  r.close()
})

test('context loss leaves a paused start at zero without scheduling a frame',t=>{
  const r=replay(t,{rate:'start',playing:false,time:-345})
  r.model.fail()
  assert.deepEqual(r.painted,[0])
  assert.equal(r.position.current,0)
  assert.equal(r.queue.size,0)
  r.close()
  r.position.current=-345
  r.model.fail()
  assert.equal(r.position.current,-345)
})

test('a cold 3D start uses the first painted frame as its time origin',t=>{
  const r=replay(t,{loading:true,rate:'start'})
  r.advance(260)
  r.advance(320)
  assert.deepEqual(r.painted,[])
  assert.equal(r.position.current,-780)
  assert.equal(r.queue.size,1)
  r.model.prepare(false)
  r.advance(20)
  assert.deepEqual(r.painted,[-780])
  r.advance(800)
  assert.equal(r.position.current,-580)
  r.advance(2320)
  assert.equal(r.position.current,0)
  r.close()
})

test('a stalled model yields to the runner at GO and a late paint cannot rewind time',t=>{
  const r=replay(t,{loading:true})
  r.advance(799)
  assert.deepEqual(r.painted,[])
  r.advance(1)
  assert.deepEqual(r.painted,[0])
  r.advance(100)
  r.model.prepare(false)
  r.advance(550)
  assert.equal(r.position.current,650)
  r.close()
})

test('a cold start immediately honors failure, pause cleanup and reduced motion',t=>{
  const r=replay(t,{loading:true})
  r.advance(240)
  r.model.fail()
  assert.deepEqual(r.painted,[0])
  r.advance(50)
  assert.equal(r.position.current,50)
  r.close()
  assert.equal(r.queue.size,0)
  const second=replay(t,{loading:true,rate:'start'})
  second.advance(240)
  second.change(true)
  second.advance(100)
  assert.deepEqual(second.painted,[0,25])
  second.close()
})

test('a pending model never delays positive seeks or moves a paused or retired player',t=>{
  const r=replay(t,{time:3100,loading:true})
  r.advance(80)
  assert.equal(r.position.current,3180)
  r.close()
  const paused=replay(t,{playing:false,loading:true})
  paused.advance(1000)
  paused.model.prepare(false)
  assert.equal(paused.queue.size,0)
  assert.equal(paused.position.current,-780)
  paused.close()
  const hidden=replay(t,{loading:true})
  hidden.page.hidden=true
  hidden.page.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(hidden.stopped,[false])
  hidden.close()
  hidden.model.prepare(false)
  hidden.advance(1000)
  assert.deepEqual(hidden.painted,[])
})

test('the loading state is observable and a rate change cannot extend the wait',()=>{
  const model=new ReplayStart()
  const states=[]
  const stop=model.listen(()=>states.push(model.loading()))
  model.prepare(true)
  assert.equal(model.waitUntil(25),825)
  assert.equal(model.waitUntil(675),825)
  model.prepare(false)
  model.prepare(true)
  assert.equal(model.waitUntil(1000),1800)
  model.fail()
  stop()
  model.prepare(true)
  assert.deepEqual(states,[true,false,true,false])
})

for(const hz of [60,90,120]){
  test('expanded replay keeps its 60 Hz cadence on a jittered '+hz+' Hz display',t=>{
    const r=replay(t,{time:0,rate:.25})
    let previous=0
    const frames=[]
    for(let frame=1;frame<=hz*3;frame++){
      // An early tick can be 2 ms ahead of the first tick's phase.
      const now=frame*1000/hz+[1,1,-1,-1][(frame-1)%4]
      const before=r.painted.length
      r.advance(now-previous)
      previous=now
      if(r.painted.length>before)frames.push(frame)
    }
    assert.equal(frames.length,180)
    assert.deepEqual(frames,Array.from({length:180},(_,i)=>1+Math.ceil(i*hz/60)))
    assert.ok(Math.abs(r.position.current-previous*.25)<1e-7)
    r.close()
    r.advance(500)
    assert.equal(r.painted.length,180)
  })
}

test('manual quarter speed spans the sprint and leaves the route cycle unchanged',t=>{
  for(const sprint of [true,false]){
    let pace=1
    for(const expected of sprint?[2,5,.5,.25,1]:[2,5,.5,1]){
      pace=nextReplaySpeed(pace,sprint)
      assert.equal(pace,expected)
    }
  }
  const r=replay(t,{time:1400,rate:nextReplaySpeed(.5,true)})
  r.advance(2000)
  assert.equal(r.position.current,1900)
  r.close()
})

for(const event of ['pause','pagehide','visibilitychange','native pause','native resume']){
  test(event+' freezes the last tick before cleanup and never resumes on its own',t=>{
    const r=replay(t,{time:2000,rate:5})
    r.advance(100)
    r.advance(8)
    assert.deepEqual(r.painted,[2500])
    const queued=[...r.queue.values()][0]
    if(event==='pause')r.model.pause()
    else if(event==='pagehide')window.dispatchEvent(new Event(event))
    else if(event.startsWith('native '))r.page.dispatchEvent(new Event(event.slice(7)))
    else {
      r.page.hidden=true
      r.page.dispatchEvent(new Event(event))
    }
    assert.deepEqual(r.painted,[2500,2540])
    assert.equal(r.queue.size,0)
    window.dispatchEvent(new Event('pagehide'))
    r.page.hidden=false
    r.page.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pageshow'))
    r.page.dispatchEvent(new Event('resume'))
    queued(18000)
    r.advance(16000)
    assert.equal(r.position.current,2540)
    assert.deepEqual(r.stopped,[false])
    assert.equal(r.queue.size,0)
    r.close()
  })
}

test('hiding during a cold start cannot skip to GO or schedule a late model',t=>{
  const r=replay(t,{rate:'start',loading:true})
  r.advance(120)
  window.dispatchEvent(new Event('pagehide'))
  r.model.prepare(false)
  window.dispatchEvent(new Event('pageshow'))
  r.advance(16000)
  assert.equal(r.position.current,-780)
  assert.deepEqual(r.painted,[])
  assert.deepEqual(r.stopped,[false])
  assert.equal(r.queue.size,0)
  r.close()
})

test('a player mounted in the background never starts a playback loop',t=>{
  const r=replay(t,{time:2000,hidden:true})
  assert.equal(r.queue.size,0)
  r.advance(20000)
  assert.equal(r.position.current,2000)
  assert.deepEqual(r.stopped,[false])
  r.close()
})

test('both runners finish loading before the same set pose, regardless of paint order',t=>{
  for(const ownFirst of [true,false]){
    const r=replay(t,{loading:true})
    const other={}
    r.model.prepare(true,other)
    r.advance(150)
    r.model.prepare(false,ownFirst?r.model:other)
    r.advance(260)
    assert.equal(r.model.loading(),true)
    assert.deepEqual(r.painted,[])
    r.model.prepare(false,ownFirst?other:r.model)
    r.advance(10)
    assert.deepEqual(r.painted,[-780])
    r.advance(780)
    assert.equal(r.position.current,0)
    r.close()
  }
})

test('the second model shares the existing wait budget even if the first finishes early',t=>{
  const r=replay(t,{loading:true})
  const other={}
  r.model.prepare(true,other)
  r.advance(500)
  r.model.prepare(false)
  assert.equal(r.model.waitUntil(1500),1800)
  r.advance(300)
  assert.deepEqual(r.painted,[0])
  r.advance(50)
  r.model.prepare(false,other)
  r.advance(50)
  assert.equal(r.position.current,100)
  r.close()
})

test('a failed lane cancels only the set pose and the other lane cannot clear that failure',t=>{
  const r=replay(t,{loading:true})
  const other={}
  r.model.prepare(true,other)
  r.advance(200)
  r.model.fail(other)
  assert.deepEqual(r.painted,[0])
  r.model.prepare(false)
  assert.equal(r.model.unavailable,true)
  assert.equal(r.model.loading(),false)
  r.advance(300)
  assert.equal(r.position.current,300)
  r.model.prepare(true,other)
  assert.equal(r.model.unavailable,false)
  r.model.prepare(false,other)
  r.advance(100)
  assert.equal(r.position.current,400)
  r.close()
})

function device(){
  return {
    pending:true,deleted:[],SYNC_GPU_COMMANDS_COMPLETE:1,TIMEOUT_EXPIRED:2,
    fenceSync:(condition,flags)=>{assert.deepEqual([condition,flags],[1,0]);return {}},
    clientWaitSync(fence,flags,timeout){
      assert.deepEqual([flags,timeout],[0,0])
      return this.pending?2:3
    },
    deleteSync(fence){assert.ok(!this.deleted.includes(fence));this.deleted.push(fence)}
  }
}

test('a late second model publishes GO even when the first draw is still pending',t=>{
  const r=replay(t,{loading:true})
  const gpu=device()
  r.model.submitted(gpu)
  r.advance(800)
  assert.deepEqual(r.painted,[0])
  r.advance(20)
  assert.deepEqual(r.painted,[0])
  r.model.prepare(false)
  r.model.release(gpu)
  r.advance(20)
  assert.deepEqual(r.painted,[0,40])
  r.close()
})

test('the first finish survives a pending draw without pausing the second lane',t=>{
  const r=replay(t,{time:8900,firstFinishMs:8910,rate:.25})
  const gpu=device()
  r.advance(20)
  r.model.submitted(gpu)
  r.advance(24)
  assert.deepEqual(r.painted,[8905,8911])
  assert.deepEqual(r.stopped,[])
  r.advance(24)
  assert.equal(r.position.current,8917)
  assert.deepEqual(r.painted,[8905,8911])
  r.advance(332)
  assert.deepEqual(r.painted,[8905,8911,9000])
  assert.deepEqual(r.stopped,[true])
  r.model.release(gpu)
  r.close()
})

test('a close pair can cross on adjacent 120 Hz ticks or together in one late frame',t=>{
  const r=replay(t,{time:8976,firstFinishMs:8992})
  r.advance(8)
  r.advance(8)
  r.advance(8)
  assert.deepEqual(r.painted,[8984,8992,9000])
  assert.deepEqual(r.stopped,[true])
  r.close()
  const late=replay(t,{time:8984,firstFinishMs:8992})
  late.advance(30)
  assert.deepEqual(late.painted,[9000])
  assert.deepEqual(late.stopped,[true])
  late.close()
})

test('solo GPU backpressure preserves the slow cut boundary and resumes on release',t=>{
  const r=replay(t,{time:1490,rate:'start'})
  const gpu=device()
  r.advance(16)
  r.model.submitted(gpu)
  r.advance(16)
  assert.equal(r.position.current,1498)
  assert.deepEqual(r.painted,[1494])
  r.advance(8)
  assert.deepEqual(r.painted,[1494,1500])
  r.model.submitted(gpu)
  assert.equal(gpu.deleted.length,1)
  r.advance(24)
  assert.equal(r.position.current,1524)
  assert.deepEqual(r.painted,[1494,1500])
  r.model.release(gpu)
  assert.equal(gpu.deleted.length,2)
  r.advance(20)
  assert.deepEqual(r.painted,[1494,1500,1544])
  r.close()
})

test('a slow rival coalesces both draws without moving the finish or blocking the UI',t=>{
  const r=replay(t,{time:0})
  const own=device(),peer=device()
  r.advance(20)
  r.model.submitted(own)
  r.model.submitted(peer)
  own.pending=false
  r.advance(20)
  assert.equal(r.position.current,40)
  assert.deepEqual(r.painted,[20])
  assert.equal(own.deleted.length,1)
  peer.pending=false
  r.advance(40)
  assert.deepEqual(r.painted,[20,80])
  assert.equal(peer.deleted.length,1)
  peer.pending=true
  r.model.submitted(peer)
  r.advance(150)
  assert.equal(r.painted.at(-1),230)
  r.model.submitted(peer)
  r.advance(8700)
  r.advance(70)
  assert.equal(r.painted.at(-1),9000)
  assert.deepEqual(r.stopped,[true])
  r.model.release(peer)
  assert.equal(peer.deleted.length,3)
  assert.equal(r.model.busy(),false)
})

test('a delayed compositor leaves one frame for input before publishing the current pair',t=>{
  const r=replay(t,{time:0,rate:.25})
  const own=device(),peer=device()
  r.advance(20)
  r.model.submitted(own)
  r.model.submitted(peer)
  own.pending=peer.pending=false
  r.advance(800)
  assert.deepEqual(r.painted,[5])
  assert.equal(r.model.hasDraws,false)
  assert.equal(r.position.current,205)
  r.advance(20)
  assert.deepEqual(r.painted,[5,210])
  r.model.submitted(own)
  r.advance(20)
  assert.deepEqual(r.painted,[5,210,215])
  r.close()
})

test('a pair delayed beyond a second leaves a real input window even with an overdue fence',t=>{
  for(const pending of [true,false]){
    const r=replay(t,{time:4000,rate:.25,firstFinishMs:7000})
    const own=device(),peer=device()
    r.advance(20)
    r.model.submitted(own)
    r.model.submitted(peer)
    own.pending=false
    peer.pending=pending
    r.advance(1780)
    for(let frame=0;frame<5;frame++)r.advance(16)
    assert.deepEqual(r.painted,[4005])
    assert.equal(r.position.current,4470)
    r.advance(20)
    assert.deepEqual(r.painted,[4005,4475])
    r.model.release(peer)
    r.advance(20)
    assert.equal(r.painted.at(-1),4480)
    r.close()
  }
})

test('a paired finish overrides the input window and publishes both arrivals on time',t=>{
  const r=replay(t,{time:7000,firstFinishMs:8850})
  r.advance(20)
  r.model.submitted(device())
  r.advance(1780)
  assert.equal(r.position.current,8800)
  assert.deepEqual(r.painted,[7020])
  r.advance(50)
  r.advance(150)
  assert.deepEqual(r.painted,[7020,8850,9000])
  assert.deepEqual(r.stopped,[true])
  r.close()
})

test('repeated GPU stalls back off together and immediately resume at the common clock',t=>{
  const r=replay(t,{time:0})
  const slow=device()
  r.model.submitted(slow)
  r.advance(30)
  assert.deepEqual(r.painted,[])
  let elapsed=30
  for(const delay of [120,300,600,1200,1200]){
    const count=r.painted.length
    r.advance(delay-1)
    assert.equal(r.painted.length,count)
    r.advance(1)
    elapsed+=delay
    assert.equal(r.painted.at(-1),elapsed)
    r.model.submitted(slow)
  }
  slow.pending=false
  r.advance(30)
  assert.equal(r.painted.at(-1),elapsed+30)
  slow.pending=true
  r.model.submitted(slow)
  r.advance(150)
  assert.equal(r.painted.at(-1),elapsed+180)
  r.advance(9000)
  assert.equal(r.painted.at(-1),9000)
  assert.deepEqual(r.stopped,[true])
  r.model.release(slow)
  r.close()
})

test('context loss after a successful draw notifies a paused replay until recovery',()=>{
  const model=new ReplayStart()
  const states=[]
  const stop=model.listen(()=>states.push([model.loading(),model.unavailable]))
  const lane={}
  model.prepare(false,lane)
  model.fail(lane)
  model.fail(lane)
  model.prepare(true,lane)
  model.prepare(false,lane)
  stop()
  model.fail(lane)
  assert.deepEqual(states,[[false,true],[true,false],[false,false]])
})

test('a dialog pause commits the queued animation tick with the stop even before a GPU stall',t=>{
  const r=replay(t,{time:166,rate:.25})
  r.advance(32)
  assert.equal(r.position.current,174)
  // The animation requested 174, but React may defer this update behind
  // the dialog's discrete focus event. Simulate an uncommitted frame.
  assert.deepEqual(r.painted.splice(0),[174])
  const queued=[...r.queue.values()][0]
  r.model.pause()
  assert.deepEqual(r.stopped,[false])
  assert.deepEqual(r.painted,[174])
  queued(2000)
  r.advance(500)
  assert.deepEqual(r.painted,[174])
  assert.equal(r.queue.size,0)
  r.close()
})

test('a manual pause publishes a coalesced GPU tick once and retires the old callback before a seek',t=>{
  const r=replay(t,{time:1600,rate:2})
  const gpu=device()
  r.advance(20)
  r.model.submitted(gpu)
  r.advance(85)
  assert.deepEqual(r.painted,[1640])
  assert.equal(r.position.current,1810)
  const pending=[...r.queue.values()][0]
  r.model.pause()
  r.model.pause()
  assert.deepEqual(r.stopped,[false])
  assert.deepEqual(r.painted,[1640,1810])
  assert.equal(r.queue.size,0)
  r.position.current=3777
  pending(5500)
  assert.equal(r.position.current,3777)
  assert.deepEqual(r.painted,[1640,1810])
  r.model.release(gpu)
  r.close()
})

test('a tempo change and immediate pause preserve an outstanding tick before the next paint',t=>{
  const r=replay(t,{time:1600,rate:2})
  const gpu=device()
  r.advance(20)
  r.model.submitted(gpu)
  r.advance(85)
  r.close()
  assert.equal(r.painted.at(-1),1640)
  assert.equal(r.position.current,1810)
  const close=watchReplay({model:r.model,position:r.position,displayed:r.painted.at(-1),
    playing:true,duration:9000,rate:.5,expanded:()=>true,
    seek:value=>r.painted.push(value),stop:done=>r.stopped.push(done)})
  r.model.pause()
  r.advance(200)
  assert.deepEqual(r.stopped,[false])
  assert.deepEqual(r.painted,[1640,1810])
  assert.equal(r.position.current,1810)
  r.model.release(gpu)
  close()
})

test('release only the replay context removed at the end of the commit',async()=>{
  const node={isConnected:true}
  let releases=0,queries=0,lost=false
  const gl={
    isContextLost:()=>lost,
    getExtension(name){
      assert.equal(name,'WEBGL_lose_context')
      queries++
      return {loseContext(){releases++;lost=true}}
    }
  }
  releaseDetachedCanvas(node,gl)
  node.isConnected=false
  node.isConnected=true
  await Promise.resolve()
  assert.equal(queries,0)
  releaseDetachedCanvas(node,gl)
  node.isConnected=false
  assert.equal(releases,0)
  await Promise.resolve()
  assert.equal(releases,1)
  releaseDetachedCanvas(node,gl)
  releaseDetachedCanvas(node,{isContextLost:()=>false,getExtension:()=>null})
  await Promise.resolve()
  assert.equal(queries,1)
})
