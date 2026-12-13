import {getEffectsVolume,observeEffectsVolume,raceSoundAllowed,sharedRaceAudioContext} from '../../lib/arcadeRaceAudio'

// Download only in the opening. The decoded music belongs to one visit.
// The short crowd buffer can keep playing as the title gives way to Home.
async function decode(ctx:AudioContext,name:string){
  const res=await fetch('/street/'+name+'.mp3')
  if(!res.ok)throw Error('Missing opening audio')
  return ctx.decodeAudioData(await res.arrayBuffer())
}
let fans:Promise<AudioBuffer>|undefined
function loadFans(ctx:AudioContext){
  return fans??=decode(ctx,'terraces').catch(err=>{fans=undefined;throw err})
}
export function prepareFans(){
  if(!raceSoundAllowed())return
  const ctx=sharedRaceAudioContext()
  if(ctx)void loadFans(ctx).catch(()=>{})
}
let stand:undefined|(()=>void)
export function stopFans(){stand?.()}
export function entrance(){
  stopFans()
  if(document.hidden||!raceSoundAllowed())return
  const ctx=sharedRaceAudioContext()
  if(!ctx)return
  const tapped=performance.now()
  let src:AudioBufferSourceNode|undefined,gain:GainNode|undefined
  const stop=()=>{
    unsubscribe()
    if(stand===stop)stand=undefined
    document.removeEventListener('visibilitychange',stop)
    window.removeEventListener('pagehide',stop)
    ctx.removeEventListener('statechange',interrupt)
    if(src){
      src.onended=null
      try{src.stop()}catch{/* Already ended. */}
      src.disconnect()
      src=undefined
    }
    gain?.disconnect()
  }
  const unsubscribe=observeEffectsVolume(volume=>{
    if(!volume)return stop()
    gain?.gain.setTargetAtTime(.64*volume,ctx.currentTime,.008)
  })
  const interrupt=()=>{if(ctx.state!=='running')stop()}
  stand=stop
  document.addEventListener('visibilitychange',stop)
  window.addEventListener('pagehide',stop)
  // Unlock from the tap itself, never from a decoder or a timer.
  let resume:Promise<void>
  try{resume=ctx.state==='running'?Promise.resolve():ctx.resume()}
  catch{stop();return}
  void Promise.all([loadFans(ctx),resume]).then(([buffer])=>{
    if(stand!==stop||performance.now()-tapped>600||document.hidden||
        ctx.state!=='running'||!raceSoundAllowed())return stop()
    ctx.addEventListener('statechange',interrupt)
    src=ctx.createBufferSource()
    src.buffer=buffer
    gain=ctx.createGain()
    gain.gain.value=.64*getEffectsVolume()
    src.connect(gain).connect(ctx.destination)
    src.onended=stop
    src.start()
  }).catch(stop)
  return stop
}

export function openingTrack(){
  let buffer:Promise<AudioBuffer>|undefined
  let source:AudioBufferSourceNode|undefined,gain:GainNode|undefined
  let zero=0,revision=0
  function stop(){
    ++revision
    if(source){
      try{source.stop()}catch{/* Already ended. */}
      source.disconnect()
      source=undefined
    }
    gain?.disconnect()
    gain=undefined
  }
  function position(){
    return source?.context.state==='running'?(source.context.currentTime-zero)*1000:undefined
  }
  function load(ctx:AudioContext){
    return buffer??=decode(ctx,'slipstream').catch(error=>{buffer=undefined;throw error})
  }
  // One uninterrupted audio source. Once playing, the edit follows the
  // audio clock, not the time it took the phone to draw the preceding frame.
  function sync(ctx:AudioContext,start:number,volume:number){
    if(source)return
    const token=++revision
    void load(ctx).then(audio=>{
      if(token!==revision||ctx.state!=='running'||document.hidden)return
      const elapsed=Math.max(0,(performance.now()-start)/1000)
      if(elapsed>=audio.duration)return
      source=ctx.createBufferSource()
      source.buffer=audio
      gain=ctx.createGain()
      source.connect(gain).connect(ctx.destination)
      const now=ctx.currentTime
      zero=now-elapsed
      gain.gain.setValueAtTime(0,now)
      gain.gain.linearRampToValueAtTime(Math.sqrt(volume)*.88,now+.012)
      source.start(now,elapsed)
    }).catch(()=>{if(token===revision)stop()})
  }
  return {sync,stop,position,load}
}
