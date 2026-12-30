import {getEffectsVolume, observeEffectsVolume, raceSoundAllowed, sharedRaceAudioContext} from '../../lib/arcadeRaceAudio'
import {raceForeground} from '../../lib/raceForeground'
import {buttonsEnabled} from './interfaceSound'

type Kind='tap'|'incoming'|'dismiss'
const buffers=new WeakMap<AudioContext,Partial<Record<Kind,AudioBuffer>>>()
const turn=2*Math.PI

function synth(ctx:AudioContext,kind:Kind){
  const cache=buffers.get(ctx)??{}
  if(cache[kind])return cache[kind]
  const tap=kind==='tap',rate=ctx.sampleRate
  const duration=kind==='dismiss' ? .15 : tap ? .238 : .309
  const buffer=ctx.createBuffer(2,Math.ceil(rate*duration),rate)
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
  function bubble(delay:number,frequency:number,level:number){
    const offset=Math.round(delay*rate)
    for(let i=offset;i<left.length;i++){
      const t=(i-offset)/rate
      // A soft contact drops into the cavity, then rises as the bubble
      // contracts. Keep the rounded core in mono for phone speakers.
      const bend=1-Math.exp(-t*55)
      const phase=turn*(frequency*(t-.0125*bend)+1.55*(1-Math.exp(-t*350)))
      const pressure=turn*(203*t+1.23*(1-Math.exp(-t*183)))
      const attack=1-Math.exp(-t*390)
      const body=attack*Math.exp(-t*34)*(Math.sin(phase)+Math.exp(-t*32)*
        (.36*Math.sin(pressure)+.17*Math.sin(phase*2.04)))
      const envelope=level*Math.min(1,(left.length-1-i)/(.012*rate))
      left[i]+=envelope*body
      right[i]+=envelope*body
      if(!tap || t<=.013)continue
      // Only the tap opens into a moving, diffuse glint. Blend it in
      // under the original impact so it never sounds like a second click.
      const u=t-.013
      const shine=envelope*.21*(1-Math.exp(-u*66))**2*Math.exp(-u*23)
      const ripple=turn*(733*u+678*u*u+2.25*Math.sin(37*u))
      const spread=.48*Math.sin(91*u)
      left[i]+=shine*(Math.sin(ripple+spread)+.29*Math.sin(ripple*1.58))
      right[i]+=shine*(Math.sin(ripple-spread)+.29*Math.sin(ripple*1.61))
    }
  }
  if(tap)bubble(0,648,.5)
  // One low, round plop as the orb collapses. No opening shimmer or repeat.
  else if(kind==='dismiss')bubble(0,405,.41)
  else {
    bubble(0,523,.24)
    bubble(.116,716,.29)
  }
  buffers.set(ctx,cache)
  return cache[kind]=buffer
}

let active:{kind:Kind;at:number;stop:()=>void}|undefined

export function playBubbleSound(kind:Kind,session:AbortSignal):void {
  if(session.aborted||typeof document==='undefined'||!buttonsEnabled()||!raceSoundAllowed())return
  const foreground=raceForeground()
  if(!foreground.visible())return
  const at=performance.now()
  if(active && (kind==='incoming'||(active.kind===kind && at-active.at<110)))return
  const ctx=sharedRaceAudioContext()
  // An incoming message may never unlock audio or queue a sound for later.
  if(!ctx || (kind==='incoming' && ctx.state!=='running'))return
  active?.stop()
  let src:AudioBufferSourceNode|undefined,gain:GainNode|undefined
  let deadline:ReturnType<typeof setTimeout>|undefined
  const interrupt=()=>{if(ctx.state!=='running')stop()}
  const stop=()=>{
    if(active?.stop!==stop)return
    active=undefined
    clearTimeout(deadline)
    unwatch()
    unsubscribe()
    session.removeEventListener('abort',stop)
    ctx.removeEventListener('statechange',interrupt)
    if(src){
      src.onended=null
      try{src.stop()}catch{/* Already ended or never started. */}
      src.disconnect()
    }
    gain?.disconnect()
  }
  const unwatch=foreground.subscribe(()=>{if(!foreground.visible())stop()})
  const unsubscribe=observeEffectsVolume(value=>{
    if(!value)stop()
    else if(gain)gain.gain.value=value
  })
  active={kind,at,stop}
  // The audio context outlives a login. Retire this source even if the
  // gesture is still waiting for the context to resume.
  session.addEventListener('abort',stop,{once:true})
  const start=()=>{
    if(active?.stop!==stop)return
    clearTimeout(deadline)
    if(!foreground.visible()||ctx.state!=='running'||!buttonsEnabled()||
      !raceSoundAllowed()||performance.now()-at>110)return stop()
    const buffer=synth(ctx,kind)
    src=ctx.createBufferSource()
    src.buffer=buffer
    gain=ctx.createGain()
    gain.gain.value=getEffectsVolume()
    src.connect(gain).connect(ctx.destination)
    src.onended=stop
    src.start()
  }
  try{
    ctx.addEventListener('statechange',interrupt)
    if(ctx.state==='running')start()
    else {
      deadline=setTimeout(stop,110)
      void ctx.resume().then(start).catch(stop)
    }
  }catch{stop()}
}
