import { useState,useEffect,useRef } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Dna, Flag, Pause, Play, RotateCcw, Share2, Trophy } from 'lucide-react'
import { api } from './api'
import RouteTrace from './RouteTrace'
import { atTime,type Progress,type Point } from './geometry'
import { formatRaceTime } from '../lib/runnerHistory'
import Runner from './motion/Runner'
import type { Account } from './Street'
import './street.css'

type Run = {
  userId:string,id:string,distance:number,ms:number,mode:'solo'|'ghost'|'duel'|'route',
  speed?:number|null,accel?:number|null,steps?:number|null,opponentMs?:number|null,points?:Progress[],
  path?:Point[], duelId?:string, routeId?:string, historic?:boolean
}
type Stored = Run & {route_id?:string,duel_id?:string,created:number,complete?:number,eligible?:number}

export function Replay({points,distance,ms,userId,path}:Pick<Run,'path'|'points'|'distance'|'ms'|'userId'>){
  const [elapsed,seek]=useState(0)
  const [playing,toggle]=useState(false)
  const [rate,speed]=useState(1)
  const pos=useRef(0)
  useEffect(()=>{
    if(!playing)return
    let frame:number
    const start=performance.now(), initial=pos.current
    function render(now:number){
      pos.current=Math.min(ms,initial+Math.max(0,now-start)*rate)
      seek(pos.current)
      if(pos.current<ms)frame=requestAnimationFrame(render)
      else toggle(false)
    }
    const stop=()=>{if(document.hidden)toggle(false)}
    frame=requestAnimationFrame(render)
    document.addEventListener('visibilitychange',stop)
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',stop)}
  },[playing,rate,ms])
  if(!points || points.length<2)return <p>Keine vollständige Spur für das Replay.</p>
  const m=atTime(points,elapsed)
  return <section className="st-timeline">
    <small>REPLAY · REKONSTRUKTION</small>
    {path?.length>1?<RouteTrace path={path} progress={m}/>:<div className="st-lane"><div style={{position:'absolute',left:'calc('+Math.min(100,m/distance*100)+'% - '+Math.min(10,m/distance*10)+'px)',bottom:0}}><Runner userId={userId} portrait/></div></div>}
    <div className="st-transport">
      <button aria-label={playing?'Pause':'Replay starten'} onClick={()=>{if(elapsed>=ms)pos.current=0;toggle(!playing)}}>{playing?<Pause/>:<Play/>}</button>
      <input type="range" min={0} max={ms} step={1} aria-label="Zeit im Replay" value={elapsed} onChange={e=>{toggle(false);pos.current=Number(e.target.value);seek(pos.current)}}/>
      <button aria-label="Wiedergabetempo" onClick={()=>speed(rate===1?2:rate===2?5:rate===5?0.5:1)}>{rate}×</button>
    </div>
    <p>{elapsed?formatRaceTime(elapsed):'0,00 s'} · {m.toFixed(1).replace('.',',')} m</p>
  </section>
}

async function share(run:Run){
  const canvas=document.createElement('canvas')
  canvas.width=1080;canvas.height=1080
  const c=canvas.getContext('2d')
  if(!c)throw Error()
  const art=new Image()
  art.src=run.opponentMs && run.opponentMs<=run.ms?'/street/river.webp':'/street/finish.webp'
  await art.decode()
  c.drawImage(art,(1080-1080*art.width/art.height)/2,0,1080*art.width/art.height,1080)
  const shade=c.createLinearGradient(0,0,0,1080)
  shade.addColorStop(0,'#02458180');shade.addColorStop(.4,'#00123533');shade.addColorStop(1,'#001435ff')
  c.fillStyle=shade;c.fillRect(0,0,1080,1080)
  const logo=new Image()
  logo.src='/runnit-metal-logo.svg'
  await logo.decode();c.drawImage(logo,52,60,520,108)
  c.font='italic 900 68px "Exo 2", sans-serif';c.fillStyle='#caff17'
  c.fillText((run.routeId?'STREET ROUTES':'SPRINT')+'  /  '+Math.round(run.distance)+' M',68,730)
  c.fillStyle='#fff';c.font='italic 900 152px "Exo 2", sans-serif'
  c.fillText(formatRaceTime(run.ms),60,886,960)
  c.font='500 33px "Exo 2", sans-serif';c.fillText('Persönliche Laufzeit  ·  Web-Beta  ·  ungeprüft',68,988)
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject()))
  const file=new File([blob],'RUNNIT.png',{type:'image/png'})
  if(navigator.canShare?.({files:[file]})) return navigator.share({files:[file]})
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

export default function Result(run:Run){
  const {id,duelId,mode,distance,ms,opponentMs,routeId,historic}=run
  const [note,setNote]=useState('')
  const [review,update]=useState<{complete:boolean,pb?:number,rank?:number,previous?:number}>()
  const pb=review?.pb
  useEffect(()=>{
    if(!id&&!duelId)return
    const controller=new AbortController()
    async function record(){
      const signal=controller.signal
      if(!routeId&&!historic){
        const outcome=await api('run.save',run,signal)
        if(!outcome.complete)return
      }
      const evidence=await api('run.review',{id,duelId},signal)
      if(!signal.aborted)update(evidence)
    }
    record().catch(()=>{if(!controller.signal.aborted)setNote('Verlauf gerade nicht verfügbar.')})
    return ()=>controller.abort()
  },[id,duelId,routeId,historic,distance,ms,opponentMs])
  const compared=typeof opponentMs==='number' && opponentMs>0
  const win=compared&&ms<opponentMs
  const record=typeof pb==='number'&&ms<pb
  const heading=compared ? ms===opponentMs?'Gleichstand':ms<opponentMs?'Sieg!':'Niederlage': 'Im Ziel'
  return <section className="st-result aero-glass st-box">
    <small>{routeId?'STREET ROUTES':mode==='duel'?'DUELL':mode.toUpperCase()} · {Math.round(distance)} M · WEB-BETA</small>
    <header className={win||record||!compared?'st-victory':'st-chase'}><span className="st-lime">{heading}</span><b>{formatRaceTime(ms)}</b></header>
    {compared&&<p>Vergleich {formatRaceTime(opponentMs)} · {formatRaceTime(Math.abs(ms-opponentMs))} {ms<opponentMs?'vorn':ms>opponentMs?'zurück':''}</p>}
    {review?.complete===false&&<p>Kein bestätigter Vergleich. Keine Rangwertung.</p>}
    {typeof pb==='number' && <div className="st-row"><Trophy size={20}/>{record?'Neue Bestzeit!':'Bisherige Bestzeit'}<strong>{record?'−'+formatRaceTime(pb-ms):formatRaceTime(pb)}</strong></div>}
    {review?.rank&&<div className="st-row"><Flag size={20}/>Testrang bei Zielankunft<strong>{review.previous?'#'+review.previous+' → ':''}#{review.rank}</strong></div>}
    <Link className="st-row st-metrics" to={run.userId&&run.userId!=='guest'?'/community-profile/'+run.userId:'/profile'}><Dna size={20}/><span>Runner DNA<small>{run.speed>0?'Spitze '+(run.speed*3.6).toFixed(1).replace('.',',')+' km/h':review?.complete?'Ø '+(distance*3600/ms).toFixed(1).replace('.',',')+' km/h':'Zum Profil'}</small></span>{run.steps>0&&<span>{run.steps} Schritte</span>}<ChevronRight size={16}/></Link>
    <Replay {...run}/>
    <div className="st-duo">
      <button className="aero-button" onClick={()=>share(run).catch(e=>{if(e.name!=='AbortError')setNote('Teilen nicht möglich.')})}><Share2 size={16}/>Karte teilen</button>
      <Link className="aero-cta" to={routeId?'/routes?id='+routeId:mode==='duel'?'/map?distance='+distance:'/races?distance='+distance}><RotateCcw size={16}/>{compared?'Revanche':'Nochmal'}</Link>
    </div>
    {note&&<p role="status">{note}</p>}
  </section>
}

export function HistoryView({userId}:Account){
  const [runs,set]=useState<Stored[]>()
  const [selected,open]=useState<Stored>()
  const [error,warn]=useState('')
  const request=useRef<AbortController>()
  useEffect(()=>{
    const c=new AbortController()
    api('summary',{},c.signal).then(r=>set(r.runs)).catch(()=>{if(!c.signal.aborted)warn('Verlauf nicht erreichbar.')})
    return ()=>{c.abort();request.current?.abort()}
  },[])
  return <main className="aero-page"><div className="aero-wrap st-stack">
    <div className="st-head"><Link className="aero-button" to="/profile">Profil</Link><h1>Meine Rennen</h1></div>
    {error&&<p role="alert">{error}</p>}
    {selected&&<Result key={selected.id} {...selected} userId={userId} routeId={selected.route_id} historic/>}
    <section className="aero-glass st-box">
      <small>LETZTE 200 LÄUFE · UNGEPRÜFTE TESTWERTE</small>
      {!runs&&!error && <p>Läufe werden geladen …</p>}
      {runs?.length===0&&<><h2>Dein erster Lauf wartet.</h2><Link to="/races" className="aero-cta"><Flag/>Zum Start</Link></>}
      {runs?.map(r=><button key={r.id} className="st-row" onClick={async()=>{
        request.current?.abort();const c=request.current=new AbortController()
        try{
          const data=await api('run.read',{id:r.id},c.signal)
          if(!c.signal.aborted){open(data);warn('');window.scrollTo(0,0)}
        }catch{if(!c.signal.aborted)warn('Lauf nicht abrufbar.')}
      }}><span>{Math.round(r.distance)} m · {r.mode}<small>{new Date(r.created).toLocaleDateString('de-DE')}</small></span><strong>{formatRaceTime(r.ms)}</strong><ChevronRight size={16}/></button>)}
    </section>
  </div></main>
}
