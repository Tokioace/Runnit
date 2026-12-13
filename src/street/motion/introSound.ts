import { announce } from './announcer'
import { getEffectsVolume, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio';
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

  // The scan's rising fifth becomes the finish fanfare. The two cast tags
  // answer each other in stereo, then the lights set the three launch beats.
  const strike=(t:number,power=1)=>{
    play(t,.31,151,35,.66*power);
    play(t,.075,1450,205,.49*power,'air');
  };
  const glass=(t:number,note:number,pan=0)=>{
    play(t,.72,note,note,.26,'triangle',pan);
    play(t+.01,.39,note*2,note*2,.09,'sine',pan);
    play(t+.147,.51,note,note,.08,'sine',-pan);
  };
  try {
    switch(shot) {
      case 0:
        play(.01,.95,240,4700,.62,'air',-.34,.54);
        play(.1,.77,98,587,.19,'sine',.21,.43);
        strike(.73);
        glass(.8,392);
        glass(1.05,587.33,.42);
        break;
      case 1:
        for (const side of [-1,1]) {
          const t=side<0?.2:.38;
          play(t,.47,4200,180,.66,'air',side*.7,.09);
          glass(t+.08,side<0?293.66:440,side*.56);
        }
        break;
      case 2:
        for(const t of [.30,.84,1.38]){
          strike(t,.62);
          play(t,.16,784,784,.23,'triangle');
        }
        play(1.53,.46,170,2900,.89,'air',0,.32);
        break;
      case 3:
        strike(0);
        play(0,.82,2000,110,.78,'air',-.24,.08);
        for(let i=0;i<8;i++){
          const t=.12+i*.245, side=i%2?.28:-.28;
          play(t,.14,144,61,.38,'sine',side);
          play(t,.11,2540,410,.57,'air',side);
        }
        break;
      case 4:
        play(0,.5,5250,240,.71,'air',.46,.11);
        strike(.26);
        play(.27,.58,1175,293.66,.19,'triangle',-.34);
        break;
      case 5:
        play(.02,.91,190,4050,.79,'air',0,.62);
        strike(.92);
        play(.92,.44,6400,270,.92,'air');
        glass(1,587.33);
        glass(1.25,784,.34);
        break;
      case 6:
        play(.01,.66,2500,320,.63,'air');
        play(.23,.76,196,392,.2,'sine',0,.54);
        break;
      case 7:
        play(.02,.91,280,5000,.72,'air',.33,.49);
        strike(.72);
        [392,587.33,784,987.77].forEach((note,i)=>glass(.73+i*.127,note,i%2?.4:-.4));
        break;
      case 8:
        strike(.17,.61);
        glass(.21,784,-.27);
        glass(.29,1174.66,.27);
        break;
    }
  } catch { stop(); } // Audio is optional even on partial WebKit implementations.
  return stop;
}

export function hearCut(shot:number, started:number, blocked:(value:boolean)=>void) {
  const music=getMusicPreferences();
  const level=.48*Math.sqrt(music.volume)*getEffectsVolume();
  if(!music.enabled || !level) return;
  const ctx=sharedRaceAudioContext();
  if(!ctx) return;
  let cancel:(()=>void)|undefined;
  const stop=()=>{ cancel?.(); cancel=undefined; };
  const sync=()=>{
    if (document.hidden || ctx.state!=='running') {
      stop();
      blocked(ctx.state==='suspended');
      return;
    }
    blocked(false);
    if(!cancel) {
      try {
        const elapsed=(performance.now()-started)/1000;
        const stopScore=score(ctx,shot,elapsed,level);
        const title=shot===7 && elapsed<.63 ? announce(ctx,'logo',Math.max(0,.52-elapsed)) : undefined;
        cancel=()=>{title?.();stopScore();};
      }
      catch { /* Video continues silently. */ }
    }
  };
  // Background music already owns gesture unlock. Never resume a suspended
  // context from a timeout, or on behalf of a hidden or skipped cut.
  sync();
  ctx.addEventListener('statechange',sync);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',stop);
  window.addEventListener('pageshow',sync);
  return ()=>{
    ctx.removeEventListener('statechange',sync);
    document.removeEventListener('visibilitychange',sync);
    window.removeEventListener('pagehide',stop);
    window.removeEventListener('pageshow',sync);
    stop();
  };
}
