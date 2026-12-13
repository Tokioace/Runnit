import type { openingTrack } from './openingAudio'
import { announce } from './announcer'
import { getEffectsVolume, raceSoundAllowed, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio';
import { getMusicPreferences } from '../../lib/backgroundMusic';

// One second of mono noise supplies the wind, track grit and the torn ribbon.
// The shared music context outlives the intro. Only these sources are ours.
let wind: AudioBuffer | undefined;
function noise(ctx: AudioContext) {
  if (!wind || wind.sampleRate !== ctx.sampleRate) {
    wind = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = wind.getChannelData(0);
    for (let i=0; i<samples.length; ++i) samples[i]=Math.random()*2-1;
  }
  return wind;
}

function score(ctx: AudioContext, shot: number, elapsed: number, level: number) {
  const sources: AudioScheduledSourceNode[] = [];
  const mix = ctx.createGain();
  mix.gain.value = level;
  mix.connect(ctx.destination);
  const stop = () => {
    mix.disconnect();
    for (const source of sources) {
      try { source.stop(); } catch { /* Already ended or never started. */ }
      source.disconnect();
    }
    sources.length = 0;
  };
  // Match the current cut on late unlock. Never play a backlog of beats.
  const now=ctx.currentTime;
  function play(start:number, length:number, from:number, to:number, amplitude:number,
    type:'triangle'|'sine'|'air'='sine', pan=0, attack=.006) {
    if (start < elapsed-.035) return;
    const at=now+Math.max(0,start-elapsed)+.004;
    const end=at+length;
    const envelope=ctx.createGain();
    let source: AudioScheduledSourceNode;
    let pitch: AudioParam;
    if(type==='air'){
      const player=ctx.createBufferSource(), filter=ctx.createBiquadFilter();
      player.buffer=noise(ctx);
      filter.type='bandpass';
      filter.Q.value=1.3;
      player.connect(filter).connect(envelope);
      pitch=filter.frequency;
      source=player;
    } else {
      const oscillator=ctx.createOscillator();
      oscillator.type=type;
      oscillator.connect(envelope);
      pitch=oscillator.frequency;
      source=oscillator;
    }
    pitch.setValueAtTime(from,at);
    pitch.exponentialRampToValueAtTime(to,end);
    envelope.gain.setValueAtTime(0,at);
    envelope.gain.linearRampToValueAtTime(amplitude,at+attack);
    envelope.gain.exponentialRampToValueAtTime(.0001,end);
    if(pan && ctx.createStereoPanner){
      const side=ctx.createStereoPanner();
      side.pan.value=pan;
      envelope.connect(side).connect(mix);
    } else envelope.connect(mix);
    sources.push(source);
    source.start(at);
    source.stop(end+.004);
  }

  // The song supplies harmony, beats and the logo cadence. Keep only
  // diegetic accents and moving air on the effects bus.
  try {
    switch(shot) {
      case 0:
        play(.01,.89,240,4700,.48,'air',-.34,.54);
        break;
      case 1:
        for (const side of [-1,1])play(side<0?.2:.38,.45,4200,180,.51,'air',side*.7,.09);
        break;
      case 2:
        for(const t of [.25,.75,1.25])play(t,.12,784,784,.17,'triangle');
        break;
      case 3:
        for(let i=0;i<8;i++){
          const t=.12+i*.245, side=i%2?.28:-.28;
          play(t,.14,144,61,.38,'sine',side);
          play(t,.11,2540,410,.57,'air',side);
        }
        break;
      case 4:
        play(0,.5,5250,240,.71,'air',.46,.11);
        break;
      case 5:
        play(.92,.44,6400,270,.92,'air');
        break;
      case 6:
        play(.01,.66,2500,320,.63,'air');
        break;
      case 7:
        play(.02,.53,280,5000,.54,'air',.33,.29);
        break;
    }
  } catch { stop(); } // Audio is optional even on partial WebKit implementations.
  return stop;
}

// The announcer uses the same clock when music is playing, otherwise the
// reveal's own timeline. Never queue a missed title on a late unlock.
export function hearLogo(started:number, track:ReturnType<typeof openingTrack>, offset:number) {
  const ctx=sharedRaceAudioContext();
  if (!ctx || document.hidden) return;
  let stop:(()=>void)|undefined;
  const play=()=>{
    if(ctx.state !== 'running') return;
    ctx.removeEventListener('statechange',play);
    const elapsed=(performance.now()-started)/1000;
    if(document.hidden || !raceSoundAllowed() || elapsed>=.63) return;
    const position=track.position();
    const logoTime=position===undefined?elapsed:(position-offset)/1000;
    stop=announce(ctx,'logo',Math.min(.78,Math.max(0,.52-logoTime)));
  };
  ctx.addEventListener('statechange',play);
  play();
  return ()=>{
    ctx.removeEventListener('statechange',play);
    stop?.();
  };
}

export function hearCut(shot:number, started:number, blocked:(value:boolean)=>void,
  track:ReturnType<typeof openingTrack>, offset:number) {
  const music=getMusicPreferences();
  const scoreOn=music.enabled && music.volume>0;
  const level=scoreOn ? .48*Math.sqrt(music.volume)*getEffectsVolume() : 0;
  if(!scoreOn) track.stop();
  const ctx=sharedRaceAudioContext();
  if(!ctx) return;
  if(scoreOn) void track.load(ctx).catch(()=>{});
  let cancel:(()=>void)|undefined;
  const stop=()=>{ cancel?.(); cancel=undefined; };
  const sync=()=>{
    if (document.hidden || ctx.state!=='running') {
      stop();
      track.stop();
      // WebKit can also report an interrupted session after a call.
      blocked(ctx.state!=='closed');
      return;
    }
    blocked(false);
    if(scoreOn) track.sync(ctx,started-offset,music.volume);
    if(!cancel && level>0 && raceSoundAllowed()) {
      try {
        const elapsed=(performance.now()-started)/1000;
        cancel=score(ctx,shot,elapsed,level);
      }
      catch { /* Video continues silently. */ }
    }
  };
  // The first title-screen gesture unlocks audio. Never resume a suspended
  // context from a timeout, or on behalf of a hidden or skipped cut.
  sync();
  ctx.addEventListener('statechange',sync);
  document.addEventListener('visibilitychange',sync);
  const hide=()=>{stop();track.stop()};
  window.addEventListener('pagehide',hide);
  window.addEventListener('pageshow',sync);
  return ()=>{
    ctx.removeEventListener('statechange',sync);
    document.removeEventListener('visibilitychange',sync);
    window.removeEventListener('pagehide',hide);
    window.removeEventListener('pageshow',sync);
    stop();
  };
}
