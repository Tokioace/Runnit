import {useEffect, useRef, useState} from 'react'
import { createPortal } from 'react-dom'
import { PartyPopper } from 'lucide-react'
import { raceSoundAllowed, getEffectsVolume, sharedRaceAudioContext, unlockRaceAudio } from '../../lib/arcadeRaceAudio'
import { readPref } from '../motion/settings'
import { announce, announcerEnabled } from '../motion/announcer'
import { playStadium, type Finish } from '../motion/stadiumSound'
import { burst } from './confetti'
import './celebration.css'

type Props={kind:Finish; race?:boolean; preview?:boolean; userId?:string; sound:boolean; repeatable?:boolean; auto?:boolean}

// Browser autoplay may be suspended until the next tap. Never queue a
// delayed crowd on a locked or interrupted context.
export function primeStadium(){
  if(getEffectsVolume())void unlockRaceAudio()
}
export function Celebration({kind,userId,sound,race=false,preview=false,repeatable=false,auto=true}:Props){
  const [replay,again]=useState(0)
  const marker=useRef<HTMLSpanElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const [stage,mount]=useState<Element|null>(null)
  const enabled=useRef(sound)
  const stopSound=useRef<()=>void>()
  const [motion,animate]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(()=>{
    enabled.current=sound
    if(!sound)stopSound.current?.()
  },[sound])
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)')
    const update=()=>animate(!media.matches)
    media.addEventListener('change',update)
    // A native dialog has its own top layer. Outside it avoid transformed
    // ancestors, which would otherwise clip fixed-position confetti.
    mount(marker.current?.closest('dialog[open]')??document.body)
    return ()=>media.removeEventListener('change',update)
  },[])
  const active=auto||replay>0
  useEffect(()=>{
    if(!stage||!active||!motion||document.hidden||!canvas.current)return
    const stop=burst(canvas.current,kind)
    const hide=()=>{if(document.hidden)stop?.()}
    document.addEventListener('visibilitychange',hide)
    return ()=>{document.removeEventListener('visibilitychange',hide);stop?.()}
  },[kind,stage,active,motion,replay])
  useEffect(()=>{
    if(!stage||!active||document.hidden)return
    let ctx:AudioContext|null=null
    let stop:undefined|(()=>void)
    function silence(){stop?.();stop=undefined}
    function hidden(){if(document.hidden)silence()}
    function interrupted(){if(ctx?.state!=='running')silence()}
    const timer=window.setTimeout(()=>{
      if(document.hidden)return
      if(readPref(userId,'pulse')==='on'&&kind!=='training'){
        try{navigator.vibrate?.(kind==='finish'?34:[45,75,90])}catch{/* Optional feedback. */}
      }
      if(!enabled.current||!raceSoundAllowed())return
      ctx=sharedRaceAudioContext()
      if(!ctx||ctx.state!=='running')return
      try{
        const voiced=kind!=='training'&&announcerEnabled()
        const crowd=playStadium(ctx,kind,getEffectsVolume()*(voiced?.52:1))
        const voice=kind!=='training'?announce(ctx,kind,.13):undefined
        stop=()=>{voice?.();crowd()}
        stopSound.current=silence
        ctx.addEventListener('statechange',interrupted)
      }catch{silence()}
    // Leave room for the first race finish chime before the crowd rises.
    },replay?55:race?440:100)
    document.addEventListener('visibilitychange',hidden)
    return ()=>{
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',hidden)
      ctx?.removeEventListener('statechange',interrupted)
      silence()
    }
  },[stage,active,replay,kind,userId,race])
  return <>
    <span ref={marker} hidden/>
    {stage&&active&&motion&&createPortal(<canvas ref={canvas} aria-hidden="true" className="sr-confetti" data-event={kind} data-preview={preview||undefined}/>,stage)}
    {repeatable&&<button type="button" className="sr-roar aero-glass" aria-label="Jubel wiederholen"
      onClick={()=>{if(sound)primeStadium();again(n=>n+1)}}>
      <PartyPopper key={replay} size={19} aria-hidden/>Jubel
    </button>}
  </>
}
