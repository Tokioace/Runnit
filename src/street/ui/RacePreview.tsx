import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Pause, Play, RotateCcw, X } from 'lucide-react'
import { requestedSprint } from '../../lib/sprintDistance'
import type { Point } from '../geometry'
import { getLook } from '../motion/settings'
import { openTrack } from '../motion/introTrack'
import Runner from '../motion/Runner'
import RouteTrace from '../RouteTrace'
import { Wordmark } from './Home'
import './preview.css'

type PreviewProps = { distance:number, path?:Point[], userId?:string }

// The local demo reuses the film rig. Its clock only advances while the
// preview is running. Context loss and reduced motion keep a still reference.
function Pacer({elapsed, userId, gap}:{elapsed:number, userId?:string, gap:number}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const track=useRef<ReturnType<typeof openTrack>>(null)
  const frameTime=useRef(elapsed)
  useEffect(()=>{
    const node=canvas.current!
    const media=window.matchMedia('(prefers-reduced-motion: reduce)')
    function close(){
      delete node.dataset.live
      track.current?.close()
      track.current=null
    }
    function prepare(){
      close()
      if(media.matches)return
      node.width=260
      node.height=430
      track.current=openTrack(node,getLook(userId),true)
      if(track.current){
        node.dataset.live='true'
        track.current.paintGhost(frameTime.current)
      }
    }
    prepare()
    media.addEventListener('change',prepare)
    node.addEventListener('webglcontextlost',close)
    return ()=>{
      media.removeEventListener('change',prepare)
      node.removeEventListener('webglcontextlost',close)
      close()
    }
  },[userId])
  useEffect(()=>{
    if(frameTime.current===elapsed)return
    frameTime.current=elapsed
    track.current?.paintGhost(elapsed)
  },[elapsed])
  const approach=Math.min(1,Math.max(0,1-gap/.52))
  return <div className="demo-pacer" aria-hidden style={{
    transform:'translateX('+Math.round(approach*65)+'%) scale('+(1+.48*approach)+')',
  }}><canvas ref={canvas}/></div>
}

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
  const progress=fraction*(1-(1-fraction)**5)
  const count=3-Math.floor(time/1000)
  const total=Math.round(distance)
  const seconds=Math.max(0,time-3000)/1000
  // Synthetic split at the same progress. The ghost pulls ahead, then tires.
  const gap=.59*Math.sin(Math.PI*progress)-.23*progress
  const gapLabel=(gap>0?'−':'+')+Math.abs(gap).toFixed(2).replace('.',',')+' s'
  const speed=distance*3600/runMs*(1-(1-fraction)**4*(1-6*fraction))
  const clock=seconds.toFixed(2).replace('.',',')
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
      {!path&&<div className="demo-board aero-glass">
        <div><span>Deine Demozeit</span><strong>{clock} s</strong></div>
        <div><span>Ghost</span><strong>{(seconds-gap).toFixed(2).replace('.',',')} s</strong></div>
      </div>}
    </div>:<>
      <div className="runnit-ghost-timer">{clock}<small> s</small></div>
      <div className="runnit-ghost-distance">
        {path ? <>{Math.floor(total*progress)} / {total} m</> :
          <div className="demo-splits">
            <div><span>Distanz</span>{Math.floor(total*progress)} m</div>
            <div><span>Tempo</span>{speed.toFixed(1).replace('.',',')} km/h</div>
            <div><span>Zum Ghost</span><b data-lead={gap<=0}>{gapLabel}</b></div>
          </div>}
      </div>
      {!path&&<Pacer elapsed={seconds} gap={gap} userId={userId}/>}
      <div className="demo-road" aria-hidden><i/><i/><i/></div>
      {path&&<div className="aero-glass demo-path"><RouteTrace path={path} progress={distance*progress}/></div>}
      <div className="demo-ends"><span>{path?'Start':'0 m'}</span>
        <span>{path?'Ziel':total+' m'}</span></div>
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
