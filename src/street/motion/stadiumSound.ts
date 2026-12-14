import { nativeHaptic, nativeHapticsAvailable, webPulse } from '../../lib/nativeHaptics.ts'
import { getEffectsVolume, observeEffectsVolume, raceSoundAllowed, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio'
import { announce, announcerEnabled } from './announcer'
import { readPref } from './settings'

export type Finish = 'win' | 'record' | 'finish' | 'training';
type Stadium = { left: Float32Array; right: Float32Array; rate: number; trim: number };

// A mute retires the audio for this result, including the delay and worker.
// Haptics have an independent preference. Leaving retires both permanently.
export function scheduleCelebration(kind:Finish,userId:string|undefined,sound:boolean,delay:number){
  let audible=sound&&raceSoundAllowed()&&!document.hidden
  let ctx:AudioContext|null=null
  let stopCrowd:(()=>void)|undefined
  let stopVoice:(()=>void)|undefined
  let pulseUntil=0
  const unsubscribe=observeEffectsVolume(volume=>{if(!volume)silence()})
  function silence(){
    audible=false
    unsubscribe()
    ctx?.removeEventListener('statechange',interrupted)
    stopCrowd?.()
    stopVoice?.()
    stopCrowd=stopVoice=undefined
  }
  function interrupted(){if(ctx?.state!=='running')silence()}
  function hidden(){if(document.hidden)close()}
  function close(){
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange',hidden)
    window.removeEventListener('pagehide',close)
    silence()
    if(pulseUntil>performance.now()){
      webPulse(0)
    }
    pulseUntil=0
  }
  const timer=window.setTimeout(()=>{
    if(document.hidden)return close()
    if(kind!=='training'&&readPref(userId,'pulse')==='on'){
      const pattern=kind==='finish'?34:[45,75,90]
      if(nativeHapticsAvailable())nativeHaptic('finish')
      else if(webPulse(pattern))pulseUntil=performance.now()+(typeof pattern==='number'?pattern:pattern.reduce((a,b)=>a+b))
    }
    if(!audible||!raceSoundAllowed())return
    ctx=sharedRaceAudioContext()
    if(!ctx||ctx.state!=='running')return
    try{
      ctx.addEventListener('statechange',interrupted)
      const voiced=kind!=='training'&&announcerEnabled()
      stopCrowd=playStadium(ctx,kind,voiced?.52:1)
      if(voiced)stopVoice=announce(ctx,kind,.13)
    }catch{silence()}
  },delay)
  document.addEventListener('visibilitychange',hidden)
  window.addEventListener('pagehide',close)
  if(document.hidden)close()
  return {silence,close}
}

// Keep crowd synthesis off the animation thread. A late worker reply must
// sample the current volume, including any change during synthesis.
function playStadium(ctx:AudioContext,kind:Finish,mix:number):()=>void {
  const silent=()=>{}
  let scale=0
  const unsubscribe=observeEffectsVolume(volume=>{
    if(gain)gain.gain.value=scale*volume
  })
  let worker:Worker|undefined, source:AudioBufferSourceNode|undefined,gain:GainNode|undefined;
  const stop=()=>{
    unsubscribe()
    worker?.terminate(); worker=undefined;
    if(source){
      source.onended=null;
      try { source.stop(); } catch { /* Already stopped or never started. */ }
      source.disconnect();
      source=undefined;
    }
    gain?.disconnect(); gain=undefined;
  };
  try {
    worker=new Worker(new URL('./stadiumWorker.ts',import.meta.url),{type:'module'});
    worker.onerror=stop;
    worker.onmessageerror=stop;
    worker.onmessage=({data}:MessageEvent<Stadium>)=>{
      if(!worker) return;
      worker.terminate(); worker=undefined;
      if(ctx.state!=='running'||document.hidden||!raceSoundAllowed())return stop()
      try {
        const {left,right,rate,trim}=data;
        const buffer=ctx.createBuffer(2,left.length,rate);
        buffer.getChannelData(0).set(left);
        buffer.getChannelData(1).set(right);
        source=ctx.createBufferSource();
        source.buffer=buffer;
        gain=ctx.createGain();
        scale=trim*mix
        gain.gain.value=scale*getEffectsVolume()
        source.connect(gain).connect(ctx.destination);
        source.onended=stop;
        source.start();
      } catch { stop(); }
    };
    worker.postMessage(kind);
    return stop;
  } catch {
    stop();
    return silent;
  }
}
