import test from 'node:test'
import assert from 'node:assert/strict'
import { getEffectsVolume, observeEffectsVolume, registerStartVoice, scheduleArcadeStartSfx,
  setEffectsVolume, setRaceAudioMuted } from '../src/lib/arcadeRaceAudio.ts'

test('a muted preview can retire while notifying listeners without replaying on unmute',()=>{
  const saved=getEffectsVolume()
  const preview=[],other=[]
  const detach=observeEffectsVolume(value=>{
    preview.push(value)
    if(!value)detach()
  })
  const unsubscribe=observeEffectsVolume(value=>other.push(value))
  try{
    setEffectsVolume(.25)
    setEffectsVolume(NaN)
    setRaceAudioMuted(true)
    setEffectsVolume(.8)
    assert.equal(getEffectsVolume(),.8)
    setRaceAudioMuted(false)
    setEffectsVolume(0)
    unsubscribe()
    setEffectsVolume(1)
    assert.deepEqual(preview,[.25,0])
    assert.deepEqual(other,[.25,0,0,.8,0])
  }finally{
    detach()
    unsubscribe()
    setRaceAudioMuted(false)
    setEffectsVolume(saved)
  }
})

test('announcer uses the original GO deadline, stops on abort or interruption and cannot break the tones',()=>{
  const original=globalThis.window, date=Date.now
  let ctx,now=10000,stops=0
  class FakeContext {
    state='running'
    destination={}
    currentTime=15
    nodes=[]
    listeners=new Set()
    constructor(){ctx=this}
    addEventListener(_,f){this.listeners.add(f)}
    removeEventListener(_,f){this.listeners.delete(f)}
    createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){return this}}}
    createOscillator(){
      const node={frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},
        connect(gain){return gain},start(at){this.at=at},stop(){}}
      this.nodes.push(node)
      return node
    }
  }
  globalThis.window={AudioContext:FakeContext}
  Date.now=()=>now
  const times=[]
  const detach=registerStartVoice((audio,at)=>{
    times.push([audio,at])
    return ()=>{stops++}
  })
  try{
    const abort=scheduleArcadeStartSfx(13000)
    assert.equal(times[0][0],ctx)
    assert.equal(times[0][1],18)
    assert.equal(times[0][1],ctx.nodes[3].at)
    abort()
    abort()
    assert.equal(stops,1)
    const good=scheduleArcadeStartSfx(13000)
    ctx.currentTime=18
    now=13000
    good(true)
    assert.equal(stops,1)
    scheduleArcadeStartSfx(16000)
    ctx.state='suspended'
    for(const f of [...ctx.listeners])f()
    assert.equal(stops,2)
    ctx.state='running'
    setRaceAudioMuted(true)
    assert.equal(scheduleArcadeStartSfx(16000),null)
    assert.equal(times.length,3)
    setRaceAudioMuted(false)
    const throwing=registerStartVoice(()=>{throw Error('voice unavailable')})
    const count=ctx.nodes.length
    const silent=scheduleArcadeStartSfx(16000)
    assert.equal(ctx.nodes.length-count,5)
    silent()
    throwing()
  } finally {
    setRaceAudioMuted(false)
    detach()
    globalThis.window=original
    Date.now=date
  }
})

test('slow tone construction does not shift GO and reactivation retires nearby words with their beeps',async()=>{
  // Separate module so the audio clock cannot be inherited from another test.
  const sound=await import('../src/lib/arcadeRaceAudio.ts?slow-tone-plan')
  const original=globalThis.window, date=Date.now
  let ctx,now=10000,delay=12
  class SlowContext {
    state='running'
    destination={}
    currentTime=15
    nodes=[]
    constructor(){ctx=this}
    createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){return this}}}
    createOscillator(){
      this.currentTime+=delay/1000
      now+=delay
      const node={frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},
        connect(gain){return gain},start(at){this.at=at},stop(){}}
      this.nodes.push(node)
      return node
    }
  }
  globalThis.window={AudioContext:SlowContext}
  Date.now=()=>now
  const plans=[]
  const detach=sound.registerStartVoice((audio,at,words)=>{
    plans.push({at,words})
  })
  try{
    const stop=sound.scheduleArcadeStartSfx(now+3500)
    assert.deepEqual(ctx.nodes.map(n=>n.at),[15.5,16.5,17.5,18.5,18.525])
    assert.equal(plans[0].at,18.5)
    stop()
    delay=0
    for(const [ms,words] of [[2250,2],[2140,1],[1980,1],[1140,0],[980,0],[30,0]]){
      const again=sound.scheduleArcadeStartSfx(now+ms,undefined,true)
      assert.equal(plans.at(-1).words,words,'milliseconds to GO '+ms)
      again()
    }
  } finally{
    detach()
    globalThis.window=original
    Date.now=date
  }
})
