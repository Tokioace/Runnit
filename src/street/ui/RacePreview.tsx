import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Pause, Play, RotateCcw, X } from 'lucide-react'
import { requestedSprint } from '../../lib/sprintDistance'
import type { Point } from '../geometry'
import Runner from '../motion/Runner'
import RouteTrace from '../RouteTrace'
import { Wordmark } from './Home'
import './preview.css'

type PreviewProps = { distance:number, path?:Point[], userId?:string }

// Cosmetic clock only. The preview has no sensor, race, ticket or persistence API.
function Playback({distance,path,userId,exit}:PreviewProps & {exit:()=>void}) {
  const [paused,pause]=useState(false)
  const [time,draw]=useState(0)
  const position=useRef(0)
  const runMs=path?10000:1250+distance*114
  const end=3000+runMs
  const finished=time>=end
  const counting=time<3000
  useEffect(()=>{
    if(paused||finished)return
    let frame=0
    const start=performance.now()-position.current
    const tick=(now:number)=>{
      const next=Math.min(end,now-start)
      if(next-position.current>=32||next===end){
        position.current=next
        draw(next)
      }
      if(next<end)frame=requestAnimationFrame(tick)
    }
    const hide=()=>{if(document.hidden)pause(true)}
    document.addEventListener('visibilitychange',hide)
    frame=requestAnimationFrame(tick)
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',hide)}
  },[paused,finished,end])
  const phase=counting?'countdown':finished?'finished':'running'
  const fraction=Math.max(0,(time-3000)/runMs)
  const progress=fraction*(1-.38*(1-fraction)**5)
  const count=3-Math.floor(time/1000)
  const total=Math.round(distance)
  return <section className="sr-preview" data-sprint={phase} data-paused={paused} aria-label="Rennvorschau">
    <header>
      <Wordmark/>
      <button className="aero-button" aria-label="Vorschau schließen" onClick={exit}><X/></button>
    </header>
    <div className="demo-label">DEMO · {path?'STREET ROUTES':'SPRINT'} · {total} m</div>
    {counting?<div className="demo-count">
      <div className="race-arcade-caption">Start in</div>
      <div className="race-arcade-time-ring">
        <Runner userId={userId} className="st-clock-runner" portrait/>
        <div className="race-arcade-number" key={count}>{count}</div>
      </div>
    </div>:finished?<div className="demo-finish">
      <h1 className="aero-title">Im Ziel!</h1>
      <p>Vorschau beendet · {total} m</p>
    </div>:<>
      <div className="runnit-ghost-timer">{((time-3000)/1000).toFixed(2).replace('.',',')}<small> s</small></div>
      <div className="runnit-ghost-distance">{Math.floor(total*progress)} / {total} m</div>
      <div className="demo-road" aria-hidden><i/><i/><i/></div>
      {path&&<div className="aero-glass demo-path"><RouteTrace path={path} progress={distance*progress}/></div>}
      <div className="runnit-ghost-progress" role="progressbar" aria-label="Vorschau" aria-valuenow={Math.floor(progress*100)}>
        <span style={{width:progress*100+'%'}}/>
      </div>
    </>}
    <footer>
      <p>{path?'Zeitraffer · ':''}Ohne GPS · Keine Wertung oder Speicherung</p>
      {finished?<button className="aero-cta" onClick={()=>{position.current=0;draw(0);pause(false)}}><RotateCcw/>Nochmal ansehen</button>
        :<button className="aero-button" onClick={()=>pause(!paused)}>{paused?<><Play/>Fortsetzen</>:<><Pause/>Pause</>}</button>}
      <button className="aero-button" onClick={exit}>Zurück zur Auswahl</button>
    </footer>
  </section>
}

export default function RacePreview({userId}:{userId?:string}){
  const {search,state}=useLocation()
  const go=useNavigate()
  const distance=requestedSprint(search)
  return <main><Playback key={distance} distance={distance} userId={userId}
    exit={()=>state?.fromPicker?go(-1):go('/races?distance='+distance,{replace:true})}/></main>
}

// Keep the private route in the current screen, out of the URL and history.
export function CoursePreview(props:PreviewProps){
  const dialog=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  return <>
    <button className="sr-demo-link" onClick={()=>{dialog.current?.showModal();setOpen(true)}}><Play size={16}/> Rennvorschau ohne GPS</button>
    <dialog ref={dialog} className="demo-dialog" aria-label="Streckenvorschau" onClose={()=>setOpen(false)}>
      {open&&<Playback {...props} exit={()=>dialog.current?.close()}/>}
    </dialog>
  </>
}
