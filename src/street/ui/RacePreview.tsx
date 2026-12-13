import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Crown, Trophy, Volume2, VolumeX, Clapperboard, Camera, Pause, Play, RotateCcw, X } from 'lucide-react'
import { sharedRaceAudioContext } from '../../lib/arcadeRaceAudio'
import { startCall } from '../motion/announcer'
import { requestedSprint } from '../../lib/sprintDistance'
import type { Point } from '../geometry'
import { getLook } from '../motion/settings'
import { openTrack } from '../motion/introTrack'
import Runner from '../motion/Runner'
import RouteTrace from '../RouteTrace'
import { Celebration, primeStadium } from './Celebration'
import { Wordmark } from './Home'
import './preview.css'

type PreviewProps = { distance:number, path?:Point[], userId?:string }

// The local demo reuses the film rig. Its clock only advances while the
// preview is running. Context loss and reduced motion keep a still reference.
type DemoFrame={elapsed:number, gap:number, remaining:number, stadium:boolean, photo:boolean}
function render(track:NonNullable<ReturnType<typeof openTrack>>,node:HTMLCanvasElement,frame:DemoFrame) {
  const {stadium,elapsed}=frame
  const w=stadium?480:260
  if(node.width!==w){
    node.width=w
    node.height=stadium?920:430
  }
  if(stadium)track.paint(4,elapsed,frame)
  else track.paintGhost(elapsed)
}
function Pacer({userId,...frame}:DemoFrame & {userId?:string}) {
  const {gap}=frame
  const canvas=useRef<HTMLCanvasElement>(null)
  const track=useRef<ReturnType<typeof openTrack>>(null)
  const latest=useRef(frame)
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
      track.current=openTrack(node,getLook(userId),true)
      if(track.current){
        node.dataset.live='true'
        render(track.current,node,latest.current)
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
    latest.current=frame
    if(track.current && canvas.current)render(track.current,canvas.current,frame)
  },[frame.elapsed,frame.stadium,frame.gap,frame.remaining,frame.photo])
  const approach=Math.min(1,Math.max(0,1-gap/.52))
  return <div className="demo-pacer" data-stadium={frame.stadium} aria-hidden style={{
    transform:'translateX('+Math.round(approach*65)+'%) scale('+(1+.48*approach)+')',
  }}><canvas ref={canvas}/></div>
}

// Cosmetic clock only. The preview has no sensor, race, ticket or persistence API.
function Playback({distance,path,userId,exit}:PreviewProps & {exit:()=>void}) {
  const {search}=useLocation()
  const [stadium,setStadium]=useState(()=>new URLSearchParams(search).get('view')==='stadium')
  const full=!path&&new URLSearchParams(search).get('start')==='1'
  const [entry,enter]=useState(()=>full||(!path&&new URLSearchParams(search).get('finale')==='1'))
  const [sound,enable]=useState(true)
  const [photo,closeUp]=useState(false)
  const [paused,pause]=useState(false)
  const [time,draw]=useState(0)
  const position=useRef(0)
  const runMs=path?10000:1250+distance*114
  const end=3000+runMs
  const finished=time>=end
  const counting=time<3000
  useLayoutEffect(()=>{
    if(paused||finished||entry)return
    let frame=0
    const start=performance.now()
    const offset=position.current
    let last=start
    const tick=(now:number)=>{
      const next=Math.min(end,offset+Math.max(0,now-start)*(photo?.25:1))
      if(now-last>=31||next===end){
        last=now
        position.current=next
        draw(next)
      }
      if(next<end)frame=requestAnimationFrame(tick)
    }
    const hide=()=>{if(document.hidden)pause(true)}
    document.addEventListener('visibilitychange',hide)
    frame=requestAnimationFrame(tick)
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',hide)}
  },[paused,finished,end,photo,entry])
  useEffect(()=>{
    if(entry||paused||!sound||finished||photo||position.current>=3000)return
    const ctx=sharedRaceAudioContext()
    if(!ctx)return
    const goAt=ctx.currentTime+(3000-position.current)/1000
    return startCall(ctx,goAt,full&&position.current===0)
  },[entry,paused,sound,finished,photo,full])
  const finishClip=end-1500
  function seek(ms:number,slow:boolean,freeze=false){
    position.current=ms
    draw(ms)
    closeUp(slow)
    pause(freeze)
  }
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
  function audioButton(){
    if(!sound)primeStadium()
    enable(!sound)
  }
  return <section onPointerDown={()=>{if(sound&&!finished)primeStadium()}} className="sr-preview" data-sprint={phase} data-paused={paused} data-photo={photo&&!finished} aria-label="Rennvorschau">
    <header>
      <Wordmark/>
      <button className="aero-button demo-sound" aria-label="Stadionton" aria-pressed={sound}
        onClick={audioButton}>{sound?<Volume2 size={19}/>:<VolumeX size={19}/>}</button>
      {!path&&!finished&&<button className="aero-button demo-camera" aria-label="3D-Kamera" aria-pressed={stadium}
        onClick={()=>setStadium(value=>!value)}><Camera size={18}/>3D</button>}
      <button className="aero-button" aria-label="Vorschau schließen" onClick={exit}><X/></button>
    </header>
    <div className="demo-label">DEMO · {path?'STREET ROUTES':photo&&!finished?'ZIEL · 0,25×':'SPRINT'} · {total} m</div>
    {entry?<div className="demo-entry">
      <h1 className="aero-title">{full?'Sprint':'Zielsprint'}</h1>
      <p>{full?'Mit Arcade-Stimme gegen den Ghost':'Die letzten 20 Meter gegen den Ghost'}</p>
      <button className="aero-cta" onClick={()=>{
        if(sound)primeStadium()
        if(full){enter(false);return}
        let lo=0,hi=1
        for(let i=0;i<18;i++){
          const mid=(hi+lo)/2
          if(distance*mid*(1-(1-mid)**5)<distance-20)lo=mid
          else hi=mid
        }
        enter(false)
        seek(3000+hi*runMs,false)
      }}><Play size={22} fill="currentColor"/> {full?'Rennen starten':'Finale ansehen'}</button>
    </div>:counting?<div className="demo-count">
      <div className="race-arcade-caption">{count===2?'Ready':count===1?'Set':'Start in'}</div>
      <div className="race-arcade-time-ring">
        <Runner userId={userId} className="st-clock-runner" portrait/>
        <div className="race-arcade-number" key={count}>{count}</div>
      </div>
    </div>:finished?<div className="demo-finish" data-victory={!path}>
      <Celebration kind={path?'finish':'win'} userId={userId} sound={sound} auto={!photo} repeatable/>
      {path?<><h1 className="aero-title">Im Ziel!</h1><p>Vorschau beendet · {total} m</p></>:<>
        <div className="demo-verdict"><Crown size={37} fill="currentColor" aria-hidden/>
          <h1 className="aero-title">Sieg!</h1><b>{clock}<em> s</em></b>
        </div>
        <p className="demo-margin"><Trophy size={19} aria-hidden/>Ghost geschlagen · {Math.abs(gap).toFixed(2).replace('.',',')} s vorn</p>
      </>}
      {!path&&<div className="demo-board aero-glass">
        <div><span>Deine Demozeit</span><strong>{clock} s</strong><i/></div>
        <div><span>Ghost</span><strong>{(seconds-gap).toFixed(2).replace('.',',')} s</strong><i style={{width:(seconds/(seconds-gap))*90+'%'}}/></div>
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
      {!path&&<Pacer photo={photo} remaining={distance*(1-progress)} stadium={stadium} elapsed={seconds} gap={gap} userId={userId}/>}
      <div className="demo-road" aria-hidden><i/><i/><i/></div>
      {path&&<div className="aero-glass demo-path"><RouteTrace path={path} progress={distance*progress}/></div>}
      {photo&&paused&&<label className="demo-jog">
        <span>Zielsprint</span>
        <input aria-label="Zeitlupe spulen" type="range" min={finishClip} max={end-1} step={1}
          value={Math.round(time)} aria-valuetext={clock+' Sekunden'} onChange={e=>seek(e.currentTarget.valueAsNumber,true,true)}/>
      </label>}
      <div className="demo-ends"><span>{path?'Start':'0 m'}</span>
        <span>{path?'Ziel':total+' m'}</span></div>
      <div className="runnit-ghost-progress" role="progressbar" aria-label="Vorschau" aria-valuenow={Math.floor(progress*100)}>
        <span style={{width:progress*100+'%'}}/>
      </div>
    </>}
    <footer>
      <p>{path?'Zeitraffer · ':''}Ohne GPS · Keine Wertung oder Speicherung</p>
      {finished&&!path&&<button className="aero-cta demo-slow" onClick={()=>{setStadium(true);seek(finishClip,true)}}>
        <Clapperboard/> Zielsprint in Zeitlupe
      </button>}
      {!entry&&(finished?<button className={path?'aero-cta':'aero-button'} onClick={()=>seek(0,false)}><RotateCcw/>Nochmal ansehen</button>
        :<button className="aero-button" onClick={()=>pause(!paused)}>{paused?<><Play/>Fortsetzen</>:<><Pause/>Pause</>}</button>)}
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
