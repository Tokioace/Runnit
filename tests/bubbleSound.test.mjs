import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {raceForeground} from '../src/lib/raceForeground.ts'

const source=readFileSync(new URL('../src/street/motion/bubbleSound.ts',import.meta.url),'utf8')
const load=new Function('exports','require','document','performance',ts.transpileModule(source,{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText)

function fixture(rate=48000){
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'}),win=new EventTarget()
  const pending=Promise.withResolvers(),effects=new Set(),exports={}
  const state={volume:.6,buttons:true,time:0,opened:0,resumes:0,played:[],effects,doc,win}
  const ctx=Object.assign(new EventTarget(),{
    sampleRate:rate,state:'running',destination:{},
    resume(){state.resumes++;return pending.promise},
    createBuffer(count,length,sampleRate){
      assert.equal(sampleRate,rate)
      const channels=Array.from({length:count},()=>new Float32Array(length))
      return {getChannelData:n=>channels[n]}
    },
    createGain(){return {gain:{value:0},connect(){},disconnect(){this.closed=true}}},
    createBufferSource(){return {
      connect(output){return this.output=output},start(){state.played.push(this)},
      stop(){this.stopped=true},disconnect(){this.closed=true},
    }},
  })
  const deps={
    '../../lib/raceForeground':{raceForeground:()=>raceForeground(doc,win)},
    './interfaceSound':{buttonsEnabled:()=>state.buttons},
    '../../lib/arcadeRaceAudio':{
      raceSoundAllowed:()=>state.volume>0,getEffectsVolume:()=>state.volume,
      sharedRaceAudioContext:()=>{state.opened++;return ctx},
      observeEffectsVolume:fn=>{effects.add(fn);return ()=>effects.delete(fn)},
    },
  }
  load(exports,name=>deps[name],doc,{now:()=>state.time})
  return Object.assign(state,{play:exports.playBubbleSound,ctx,
    unlock:async()=>{ctx.state='running';pending.resolve();await pending.promise},
    setVolume(value){state.volume=value;effects.forEach(fn=>fn(value))},
  })
}

test('the original tap has a soft stereo tail, incoming has two quiet transients and no clipping',()=>{
  for(const rate of [44100,48000]){
    const f=fixture(rate)
    f.play('tap')
    f.played[0].onended()
    f.play('incoming')
    const [tap,arrival]=f.played.map(src=>src.buffer.getChannelData(0))
    const rms=(samples,from,to)=>{
      const part=samples.slice(Math.round(from*rate),Math.round(to*rate))
      return Math.sqrt(part.reduce((sum,n)=>sum+n*n,0)/part.length)
    }
    for(const samples of [tap,arrival]){
      assert.ok(samples.every(n=>Number.isFinite(n)&&Math.abs(n)<.6))
      assert.equal(Math.abs(samples[0]),0)
      assert.equal(Math.abs(samples.at(-1)),0)
      assert.ok(samples.length/rate<.32)
    }
    assert.ok(rms(tap,0,.03)>rms(arrival,0,.03))
    assert.ok(rms(tap,.06,.085)>.01)
    assert.ok(tap.some((n,i)=>n!==f.played[0].buffer.getChannelData(1)[i]))
    assert.ok(rms(arrival,0,.03)>.06 && rms(arrival,.12,.15)>.08)
    assert.ok(rms(arrival,.085,.11)<.015)
    f.played[1].onended()
    assert.equal(f.effects.size,0)
  }
})

test('muted, hidden or native paused menus stay silent and arrivals cannot unlock audio',()=>{
  const f=fixture()
  f.buttons=false;f.play('tap')
  f.buttons=true;f.setVolume(0);f.play('incoming')
  f.setVolume(1);f.doc.visibilityState='hidden';f.play('tap')
  f.doc.visibilityState='visible';f.doc.dispatchEvent(new Event('pause'));f.play('incoming')
  assert.equal(f.opened,0)
  f.doc.dispatchEvent(new Event('resume'))
  f.ctx.state='suspended'
  f.play('incoming')
  assert.equal(f.resumes,0)
  assert.equal(f.played.length,0)
})

test('a gesture unlocks once, duplicate clicks do not stack and live FX changes retire the sound',async()=>{
  const f=fixture()
  f.ctx.state='suspended'
  f.play('tap');f.play('tap')
  assert.equal(f.resumes,1)
  await f.unlock()
  f.play('incoming')
  assert.equal(f.played.length,1)
  const [src]=f.played
  assert.equal(src.output.gain.value,.6)
  f.setVolume(.25)
  assert.equal(src.output.gain.value,.25)
  f.setVolume(0)
  assert.ok(src.stopped && src.closed && src.output.closed)
  assert.equal(f.effects.size,0)
})

test('a burst of messages keeps one double bubble and a real tap takes priority',()=>{
  const f=fixture()
  f.play('incoming')
  f.time=145
  f.play('incoming')
  assert.equal(f.played.length,1)
  f.play('tap')
  assert.equal(f.played.length,2)
  assert.ok(f.played[0].closed)
  f.doc.visibilityState='hidden'
  f.doc.dispatchEvent(new Event('visibilitychange'))
  assert.ok(f.played[1].closed)
  assert.equal(f.effects.size,0)
})

test('a stale unlock, suspension or page switch never replays the second bubble',async()=>{
  for(const event of ['expired','pause','pagehide','mute','interrupted']){
    const f=fixture()
    f.ctx.state='suspended'
    f.play('tap')
    if(event==='expired')f.time=150
    if(event==='pause')for(const name of ['pause','resume'])f.doc.dispatchEvent(new Event(name))
    if(event==='pagehide')for(const name of ['pagehide','pageshow'])f.win.dispatchEvent(new Event(name))
    if(event==='mute'){f.setVolume(0);f.setVolume(1)}
    if(event==='interrupted')f.ctx.dispatchEvent(new Event('statechange'))
    await f.unlock()
    assert.equal(f.played.length,0,event)
    assert.equal(f.effects.size,0,event)
    f.play('incoming')
    f.ctx.state='suspended'
    f.ctx.dispatchEvent(new Event('statechange'))
    assert.ok(f.played[0].stopped && f.played[0].closed)
  }
})
