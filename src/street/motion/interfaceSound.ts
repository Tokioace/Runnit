import { sharedRaceAudioContext, getEffectsVolume, raceSoundAllowed } from '../../lib/arcadeRaceAudio'
import { readPref, writePref } from './settings'

type Hit = 'select'|'back'|'confirm'
let enabled=readPref(undefined,'buttons')!=='off'
let variation=0
export const buttonsEnabled=()=>enabled
export function toggleButtons(on:boolean){
  enabled=on
  writePref(undefined,'buttons',on?'on':'off')
  if(on)play('confirm')
}

// A swept band of noise, a second short closing consonant and a low skid.
// Generate each timbre once, with a tiny speed variation on subsequent taps.
const sounds=new Map<Hit,AudioBuffer>()
function synth(ctx:AudioContext,kind:Hit){
  const cached=sounds.get(kind)
  if(cached)return cached
  const confirm=kind==='confirm',back=kind==='back'
  const rate=ctx.sampleRate
  const buf=ctx.createBuffer(1,Math.round(rate*(confirm?.157:.118)),rate)
  const data=buf.getChannelData(0)
  let seed=73973,low=0,high=0
  for(let i=0;i<data.length;i++){
    const t=i/rate
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const noise=seed/2147483648-1
    const sweep=back?1.35-7*t:.72+6*t
    low+=(noise-low)*(1-Math.exp(-2*Math.PI*1800*sweep/rate))
    high+=(noise-high)*(1-Math.exp(-2*Math.PI*7400*sweep/rate))
    const bite=t-.043
    const edge=(1-Math.exp(-550*t))*Math.exp(-t*40)+(bite>0?.59*Math.exp(-bite*113):0)
    const body=Math.sin(2*Math.PI*((back?106:162)*t+2.55*(1-Math.exp(-t*90))))
    const chime=confirm?.09*Math.sin(2*Math.PI*740*t)*Math.exp(-t*23):0
    data[i]=((high-low)*edge+.26*body*Math.exp(-52*t)+chime)*Math.min(1,t*1200,(data.length-1-i)/240)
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
    gain.gain.value=.5*getEffectsVolume()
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
