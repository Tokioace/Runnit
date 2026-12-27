import { getEffectsVolume, observeEffectsVolume, raceSoundAllowed, registerStartVoice, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio'
import { readPref, writePref } from './settings'

// One locally produced mono reel. Offsets and lengths in seconds, separated
// by silence. Every outcome uses the same URL, including losses and records.
const clips = {
  logo: [0.0400, 1.2932],
  race: [1.4432, 1.0894],
  ready: [2.6426, 0.6795],
  set: [3.4322, 0.5712],
  go: [4.1135, 0.9242],
  win: [5.1477, 1.7278],
  loss: [6.9856, 1.9529],
  record: [9.0485, 1.5510],
  draw: [10.7095, 0.7931],
  finish: [11.6126, 0.9036],
} as const
export type Call = keyof typeof clips
type Stop = () => void
type Beat = readonly [Call, number]
let reel:Promise<AudioBuffer>|undefined
let current:Stop|undefined
let menu:Stop|undefined
let coachAfter=0
let enabled=readPref(undefined,'announcer')!=='off'
export const announcerEnabled=()=>enabled
export function toggleAnnouncer(on:boolean){
  enabled=on
  if(!on)current?.()
  return writePref(undefined,'announcer',on?'on':'off')
}
function load(ctx:AudioContext){
  return reel??=fetch('/street/voice/arcade-en.mp3').then(async response=>{
    if(!response.ok)throw Error('Missing announcer')
    return ctx.decodeAudioData(await response.arrayBuffer())
  }).catch(error=>{reel=undefined;throw error})
}
export function warmAnnouncer(){
  if(!enabled||!raceSoundAllowed())return
  const ctx=sharedRaceAudioContext()
  if(ctx)void load(ctx).catch(()=>{})
}

// Absolute times on the shared audio clock. Skip missed words individually.
// Stopping a line also invalidates a fetch/decode that is still in flight.
function schedule(ctx:AudioContext,beats:readonly Beat[],strict=false,level=1){
  if(!enabled||!raceSoundAllowed()||document.hidden)return
  current?.()
  const sources:AudioBufferSourceNode[]=[]
  let gain:GainNode|undefined
  let pending:AudioBuffer|undefined
  let expiry:number|undefined
  const requested=performance.now()
  const clock=ctx.currentTime
  const unlocking=ctx.state==='suspended'
  const stop=()=>{
    unsubscribe()
    clearTimeout(expiry)
    pending=undefined
    if(current===stop)current=undefined
    if(menu===stop){menu=undefined;coachAfter=0}
    document.removeEventListener('visibilitychange',stop)
    window.removeEventListener('pagehide',stop)
    ctx.removeEventListener('statechange',interrupt)
    for(const node of sources){
      node.onended=null
      try{node.stop()}catch{/* Already ended. */}
      node.disconnect()
    }
    sources.length=0
    gain?.disconnect()
  }
  // Subscribe before decoding. Muting must retire the pending line as
  // well, even if volume is restored before the download completes.
  const unsubscribe=observeEffectsVolume(volume=>{
    if(!volume)return stop()
    gain?.gain.setTargetAtTime(volume*level,ctx.currentTime,.008)
  })
  const interrupt=()=>{
    if(ctx.state!=='running')stop()
    else if(pending)play(pending)
  }
  current=stop
  document.addEventListener('visibilitychange',stop)
  window.addEventListener('pagehide',stop)
  ctx.addEventListener('statechange',interrupt)
  // A tap may unlock WebKit after React commits the new screen. Wait only
  // for that initial transition. Never revive interrupted or abandoned audio.
  if(unlocking)expiry=window.setTimeout(stop,500)
  function play(buffer:AudioBuffer){
    if(current!==stop)return
    if(unlocking&&ctx.state==='suspended'){pending=buffer;return}
    pending=undefined
    clearTimeout(expiry)
    const age=(performance.now()-requested)/1000
    if(document.hidden||ctx.state!=='running'||!raceSoundAllowed()||
        ((!strict||unlocking)&&age>.55))return stop()
    const drift=strict&&unlocking?Math.max(0,age-(ctx.currentTime-clock)):0
    try{
      gain=ctx.createGain()
      gain.gain.value=getEffectsVolume()*level
      gain.connect(ctx.destination)
      for(const [name,anchor] of beats){
        const at=anchor-drift
        if(strict&&at<ctx.currentTime-(name==='race'?.33:.035))continue
        const node=ctx.createBufferSource()
        sources.push(node)
        node.buffer=buffer
        node.connect(gain)
        node.start(Math.max(ctx.currentTime,at),...clips[name])
      }
      if(!sources.length)return stop()
      sources[sources.length-1].onended=stop
    }catch{stop()}
  }
  void load(ctx).then(play).catch(stop)
  return stop
}

export function startCall(ctx:AudioContext,goAt:number,menuCall=false,words:0|1|2=2){
  if(!raceSoundAllowed())return
  // A replacement plan may suppress Ready or Set at an interrupted
  // beat. Keep the same boundary as the warning tones, even on a warm reel.
  const beats:Beat[]=[['go',goAt]]
  if(words>=1)beats.unshift(['set',goAt-1])
  if(words===2)beats.unshift(['ready',goAt-2])
  if(menuCall)beats.unshift(['race',goAt-3])
  return schedule(ctx,beats,true,.92)
}
export function mountAnnouncer(){
  const unregister=registerStartVoice((ctx,goAt,words)=>startCall(ctx,goAt,false,words))
  return ()=>{unregister();current?.()}
}

export function announce(ctx:AudioContext,call:Call,delay=0){
  return schedule(ctx,[[call,ctx.currentTime+delay]],false,call==='logo'?.99:.91)
}
export function audition(call:Call|'countdown'){
  if(!enabled||document.hidden||!raceSoundAllowed())return
  const ctx=sharedRaceAudioContext()
  if(!ctx)return
  if(ctx.state!=='running')void ctx.resume().catch(()=>{})
  const t=ctx.currentTime
  return call==='countdown'
    ?schedule(ctx,[['ready',t+.1],['set',t+1.1],['go',t+2.1]])
    :announce(ctx,call)
}
export function letsRace(event:{metaKey:boolean;ctrlKey:boolean;shiftKey:boolean;altKey:boolean}){
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||menu)return
  menu=audition('race')
  if(menu)coachAfter=performance.now()+1200
}
export function leaveRaceMenu(){menu?.()}
export function coachDelay(){return Math.max(0,coachAfter-performance.now())}
