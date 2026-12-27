import { sharedRaceAudioContext, getEffectsVolume, raceSoundAllowed } from '../../lib/arcadeRaceAudio'
import { readPref, writePref } from './settings'

type Hit = 'select'|'back'|'confirm'
let enabled=readPref(undefined,'buttons')!=='off'
export const timbres=['Aero','Orbit','Prism'] as const
type Timbre=typeof timbres[number]
let style=timbres.find(t=>t===readPref(undefined,'timbre'))??'Aero'
export const buttonStyle=()=>style
export function chooseStyle(next:Timbre){
  style=next
  writePref(undefined,'timbre',next)
  sounds.clear()
  play('select')
}
let variation=0
export const buttonsEnabled=()=>enabled
export function toggleButtons(on:boolean){
  enabled=on
  writePref(undefined,'buttons',on?'on':'off')
  if(on)play('confirm')
}

// A tuned resonator over a quick downward impulse. The higher partial
// answers from the other channel. No sampled menu sounds or noise bursts.
const sounds=new Map<Hit,AudioBuffer>()
function synth(ctx:AudioContext,kind:Hit){
  const cached=sounds.get(kind)
  if(cached)return cached
  const confirm=kind==='confirm',back=kind==='back'
  const rate=ctx.sampleRate
  const buf=ctx.createBuffer(2,Math.round(rate*(confirm?.287:.214)),rate)
  const orbit=style==='Orbit',prism=style==='Prism'
  const base=(back?329.63:confirm?523.25:440)*(orbit?.76:prism?1.26:1)
  const bend=orbit?.020:prism?-.0019:.0059
  const glint=orbit?.008:prism?.0003:.00024
  const ring=orbit?1.333:prism?1.91:2.33
  const tau=Math.PI*2
  for(let ear=0;ear<2;ear++){
    const data=buf.getChannelData(ear)
    const side=ear?1:-1
    for(let i=0;i<data.length;i++){
      const t=i/rate
      const phase=tau*base*(t+bend*(1-Math.exp(-t*(orbit?61:142))))
      const mod=Math.sin(phase*1.52+side*.24)
      const scan=Math.sin(phase+1.1*mod*Math.exp(-t*53))
      const inner=tau*((back?378:628)*t+(back?21:15)*(1-Math.exp(-t*99)))
      const pulse=Math.sin(inner+2.9*Math.sin(inner*ring)*Math.exp(-t*25))
      const low=Math.sin(tau*(159*t+2.14*(1-Math.exp(-212*t))))
      const u=Math.max(0,t-(confirm?.052:.028)-side*.0011)
      const reply=tau*base*(back?.75:prism?2.006:confirm||orbit?1.5:2.001)*(u+glint*(1-Math.exp(-u*155)))
      const bell=Math.sin(reply)+.45*Math.sin(reply*2.011)+.22*Math.sin(reply*3.93)
      const shimmer=Math.sin(phase*3.017)+.34*Math.sin(phase*4.985)
      const ping=bell*Math.exp(-u*(orbit?21:prism?13:18))*Math.min(1,u*950)
      const x=orbit
        ?.29*low*Math.exp(-39*t)+.235*scan*Math.exp(-28*t)+.087*pulse*Math.exp(-33*t)
          +.155*Math.sin(tau*(748*t+55*(1-Math.exp(-31*t)))+mod)*Math.exp(-19*t)
          +(confirm?.16:.11)*ping
        :prism
        ?.19*low*Math.exp(-45*t)+.23*scan*Math.exp(-35*t)+.121*shimmer*Math.exp(-30*t)
          +.034*pulse*Math.exp(-59*t)+(confirm?.16:.115)*ping
        :.31*low*Math.exp(-38*t)+.19*scan*Math.exp(-32*t)+.14*pulse*Math.exp(-34*t)
          +.067*shimmer*Math.exp(-37*t)+.079*Math.sin(tau*(890*t+30*(1-Math.exp(-39*t))))*Math.exp(-26*t)+(confirm?.198:.134)*ping
      data[i]=x*Math.min(1,t*800,(data.length-1-i)/350)
    }
  }
  sounds.set(kind,buf)
  return buf
}
function play(kind:Hit){
  if(!enabled||document.hidden||!raceSoundAllowed())return
  const ctx=sharedRaceAudioContext()
  if(!ctx)return
  try{
    if(ctx.state!=='running')void ctx.resume().catch(()=>{})
    const src=ctx.createBufferSource(), gain=ctx.createGain()
    src.buffer=synth(ctx,kind)
    src.playbackRate.value=[1,.977,1.023,.991][variation++%4]
    gain.gain.value=.48*getEffectsVolume()
    src.connect(gain).connect(ctx.destination)
    src.onended=()=>{src.disconnect();gain.disconnect()}
    src.start()
  }catch{/* A missing audio output must never stop an action. */}
}

export function mountButtonSounds(){
  function press(event:MouseEvent){
    const button=event.target instanceof Element?event.target.closest('button,a[href],summary,[role="button"],input[type="checkbox"],input[type="radio"]'):null
    if(!button||button.matches(':disabled,[aria-disabled="true"],[data-quiet]')||event.button!==0)return
    if(button.matches('.gt-pad,.rx-pad')||button.closest('.race-arcade-screen'))return
    const label=button.getAttribute('aria-label')||button.textContent||''
    const kind= /zurück|schließen|abbrechen|beenden/i.test(label)?'back':
      button.matches('.aero-cta,.aero-dock a,button[type=submit]')?'confirm':'select'
    play(kind)
  }
  // One event for keyboard, pointer, assistive tech and touch. No sound
  // on a pointer-down that becomes a scroll, nor a duplicate on label clicks.
  document.addEventListener('click',press,true)
  return ()=>document.removeEventListener('click',press,true)
}
