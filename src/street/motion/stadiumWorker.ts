// Short, original finish cues. A single stereo buffer contains the entire
// stand, so each spectator's claps and harmonics need no Web Audio nodes.
import type { Finish } from './stadiumSound';

const duration = { record:3.2, win:2.9, finish:1.85, training:1.2 };
const peak = { record:.72, win:.65, finish:.43, training:.28 };
const rate = 24000;
const tau = 2*Math.PI;
const table = Float32Array.from({length:4096},(_,i)=>Math.sin(i*tau/4096));
const sine = (cycles:number)=>table[(cycles*4096)&4095];
const frames = (seconds:number)=>Math.round(seconds*rate);

function stands(kind:Finish) {
  const size=frames(duration[kind]);
  const left=new Float32Array(size), right=new Float32Array(size);
  const winner=kind==='win' || kind==='record';
  const small=kind==='training';
  const crest=kind==='record'?1.12:kind==='win'?.85:small?.25:.46;
  // Repeatable timing and timbre on replay, without a sampled crowd.
  let seed=38155+size;
  const rand=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
  const noise=()=>2*rand()-1;

  // Distant terraces. Excite two broad vowel resonances per side and let
  // the second bank of supporters react slightly after the first.
  for(const channel of [left,right]){
    const lag=channel===left?.03:.094;
    const a=1.89*Math.cos(tau*(570+rand()*120)/rate);
    const b=1.81*Math.cos(tau*(1090+rand()*220)/rate);
    let mid=0,m1=0,upper=0,u1=0;
    for(let i=frames(lag);i<size;i++){
      const t=i/rate-lag;
      const surge=Math.min(1,t*3.8)*(.74+.16*sine(t*1.04)+.09*sine(t*2.7));
      const x=noise();
      const f1=x+a*mid-.945*.945*m1, f2=x+b*upper-.905*.905*u1;
      m1=mid;mid=f1;u1=upper;upper=f2;
      channel[i]=(mid*.008+upper*.012+x*.026)*surge;
    }
  }

  // Every clap has two palm contacts, a short resonant cup and a slower
  // scattering tail. Vary hand size, distance and tempo independently.
  const palms=Array.from({length:10},()=>{
    const sample=new Float32Array(frames(.037));
    const resonance=(750+rand()*1240)/rate;
    const second=frames(.002+rand()*.006);
    let prior=0,body=0,tail=0;
    for(let i=0;i<sample.length;i++){
      if(i===0 || i===second) body=1;
      tail+=.013*(body-tail);
      const x=noise();
      sample[i]=body*((x-prior)*.57+sine(i*resonance)*.45)+tail*x*.48;
      prior=x;body*=.982;
    }
    return sample;
  });
  const fans=winner?48:small?10:22;
  for(let n=0;n<fans;n++){
    const step=.15+.16*rand();
    const pan=noise()*.8;
    const level=.065+rand()*.125;
    for(let t=.06+.44*rand();t<duration[kind];t+=step+.036*noise()){
      const clap=palms[Math.floor(rand()*palms.length)];
      const l=level*(1-pan),r=level*(1+pan);
      const at=frames(t);
      const end=Math.min(clap.length,size-at);
      for(let j=0;j<end;j++){
        left[at+j]+=clap[j]*l;
        right[at+j]+=clap[j]*r;
      }
    }
  }

  // A rounded "woo" glides into falsetto and falls back. Pitch, breath,
  // vibrato and opening of the vowel are independent of clap tempo.
  function cheer(t:number, span:number, low:number, high:number, level:number, pan:number) {
    const start=frames(t), count=frames(span), end=Math.min(size-start,count);
    const wobble=(4.8+2.9*rand())/rate;
    let phase=rand(),grain=0;
    for(let i=0;i<end;i++){
      const u=i/count;
      const arc=Math.min(1,u*2.8)*(1-.9*u*u*u);
      const tremor=sine(i*wobble);
      grain=.958*grain+.042*noise();
      phase+=(low+(high-low)*arc)*(1+.026*tremor+.12*grain)/rate;
      const vowel=sine(phase)+(.54-.31*arc)*sine(2*phase)+.12*sine(3*phase);
      const value=level*Math.min(1,u*9,(1-u)*4)*(1+.09*tremor)*(vowel+.079*noise());
      left[start+i]+=value*(1-pan);
      right[start+i]+=value*(1+pan);
    }
  }
  for(let n=0;n<(winner?26:small?4:11);n++){
    const low=142+rand()*225;
    cheer(.02+rand()*duration[kind]*.68,.37+rand()*.65,low,low*(1.12+rand()*.7),.027,noise()*.78);
  }
  if(!small) cheer(.17,.69,268,623,.089,-.62);
  if(winner){
    cheer(crest-.06,.82,209,424,.087,.49);
    cheer(crest+.54,.71,312,715,.073,-.4);
  }

  // Echo the intro's rising fifth. The high bell and brass partials decay
  // independently. An octave below, a shorter attack marks each downbeat.
  function note(t:number, hz:number, span:number, level:number, pan:number, bell=false){
    const start=frames(t),count=frames(span),end=Math.min(count,size-start);
    const attack=bell?.005:.024;
    const fall=Math.exp(-(bell?6:2.7)/count);
    let phase=0,body=1;
    for(let i=0;i<end;i++){
      const s=i/rate;
      phase+=hz/rate*(1+(bell?0:.0035*sine(s*5)-.027*Math.max(0,1-s*31)));
      const strike=body*body;
      const harmonics=bell?.39*sine(2.013*phase)+.22*sine(3.88*phase):
        .54*sine(2*phase)+.29*sine(3*phase)+.12*sine(4*phase);
      const value=level*Math.min(1,s/attack,(count-i)/800)*body*(sine(phase)+harmonics*strike);
      left[start+i]+=value*(1-pan);
      right[start+i]+=value*(1+pan);
      body*=fall;
    }
  }
  function hit(t:number){
    const at=frames(t);
    let phase=0,body=1;
    for(let i=0;i<frames(.28);i++){
      phase+=(53+117*body*body)/rate;
      const value=.38*body*Math.min(1,i/62)*(sine(phase)+.38*sine(phase*2)+noise()*body**6);
      left[at+i]+=value;
      right[at+i]+=value;
      body*=.99922;
    }
  }
  hit(0);
  note(0,392,.57,.23,-.11);
  note(.03,784,.65,.133,.27,true);
  if(winner){
    note(0,196,.7,.21,.23);
    note(.21,493.88,.37,.22,.21);
    note(.42,587.33,.68,.28,-.12);
    note(.44,1174.66,.58,.104,.38,true);
    if(kind==='record') note(.77,880,.4,.22,.24);
    hit(crest);
    note(crest,196,1.14,.28,-.14);
    note(crest,587.33,1.12,.21,.34);
    note(crest,784,1.42,.28,-.19);
    note(crest+.07,987.77,.99,.14,.24,true);
    if(kind==='record') note(crest+.21,1568,1.18,.18,-.21,true);
  } else {
    note(crest,587.33,.66,.28,.14,true);
    if(!small) note(.22,493.88,.43,.19,-.18);
  }

  // Short, asymmetric stadium reflections, then a soft knee and measured
  // peak trim. Volume remains linear and applies after summing all voices.
  let maximum=0;
  const release=frames(duration[kind]*.36);
  for(let i=0;i<size;i++){
    if(i>1276) left[i]+=.23*right[i-1276];
    if(i>1851) right[i]+=.21*left[i-1851];
    const fade=Math.min(1,(size-i)/release);
    left[i]=fade*fade*left[i]/(1+.82*Math.abs(left[i]));
    right[i]=fade*fade*right[i]/(1+.82*Math.abs(right[i]));
    maximum=Math.max(maximum,Math.abs(left[i]),Math.abs(right[i]));
  }
  return {left,right,rate,trim:peak[kind]/Math.max(.001,maximum)};
}


// Transfer the two channels directly to the player. No copies, file downloads
// or media decoders are involved, including on iOS Safari.
self.onmessage=(event:MessageEvent<Finish>)=>{
  // A dedicated worker receives an empty origin from its owning Worker.
  if(event.origin!=='' && event.origin!==self.location.origin)return;
  const {data}=event;
  if(typeof data!=='string'||!Object.prototype.hasOwnProperty.call(peak,data))return;
  const result=stands(data);
  self.postMessage(result,{transfer:[result.left.buffer,result.right.buffer]});
};
