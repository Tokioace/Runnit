import {useEffect, useRef, useState} from 'react'
import { createPortal } from 'react-dom'
import { PartyPopper } from 'lucide-react'
import { raceSoundAllowed, unlockRaceAudio } from '../../lib/arcadeRaceAudio'
import { scheduleCelebration, type Finish } from '../motion/stadiumSound'
import { burst } from './confetti'
import './celebration.css'

type Props={kind:Finish; race?:boolean; preview?:boolean; userId?:string; sound:boolean; repeatable?:boolean; auto?:boolean}

// Browser autoplay may be suspended until the next tap. Never queue a
// delayed crowd on a locked or interrupted context.
export function primeStadium(){
  if(raceSoundAllowed())void unlockRaceAudio()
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
    // Keep the finish celebration inside the photo. A standalone preview
    // still needs its own dialog's top layer, or the page outside a dialog.
    mount(marker.current?.closest('.st-result header, dialog[open]')??document.body)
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
    // Leave room for the first race finish chime before the crowd rises.
    const feedback=scheduleCelebration(kind,userId,enabled.current,replay?55:race?440:100)
    stopSound.current=feedback.silence
    return ()=>{
      stopSound.current=undefined
      feedback.close()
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
