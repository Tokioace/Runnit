import { cityMode } from './city/mode'
import { memo,useState,useEffect,useRef,useMemo,useLayoutEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Flag, History, Pause, Play, RotateCcw, Share2, Trophy } from 'lucide-react'
import { api } from './api'
import RouteTrace from './RouteTrace'
import { atTime,type Progress,type Point } from './geometry'
import { formatRaceTime } from '../lib/runnerHistory'
import Sprinter, { animateSprinter } from './motion/Sprinter'
import { raceSoundAllowed, sharedRaceAudioContext } from '../lib/arcadeRaceAudio'
import { announce } from './motion/announcer'
import { Celebration } from './ui/Celebration'
import { getLook, readPref } from './motion/settings'
import type { Account } from './Street'
import './street.css'
import './ui/timing.css'
import './ui/finish.css'

type Run = {
  userId:string,id:string,distance:number,ms:number,mode:'solo'|'ghost'|'duel'|'route',
  speed?:number|null,accel?:number|null,steps?:number|null,opponentMs?:number|null,points?:Progress[],
  path?:Point[], duelId?:string, routeId?:string, historic?:boolean
}
type Stored = Run & {route_id?:string,duel_id?:string,created:number,complete?:number,eligible?:number}

// Sprint traces can pause or move backwards. A distance jump seeks its
// first crossing, while time scrubbing preserves every reversal and hold.
function crossing(points:Progress[],distance:number,ms:number,m:number){
  if(m<=0)return 0
  if(m>=distance)return ms
  const i=points.findIndex(p=>p.m>=m)
  if(i<=0)return null
  const a=points[i-1],b=points[i]
  return Math.round(a.ms+(m-a.m)/(b.m-a.m)*(b.ms-a.ms))
}

const Athlete=memo(Sprinter)
const replayTime=(t:number)=>t?formatRaceTime(t):'0,00 s'
const replayDistance=(m:number)=>m.toFixed(1).replace('.',',')+' m'

function SprintLane({userId,m,distance,goTo}:{userId:string,m:number,distance:number,goTo:(m:number)=>void}){
  const rig=useRef<HTMLDivElement>(null)
  const outfit=useMemo(()=>getLook(userId),[userId])
  // Horizontal position is trace data. The joint cycle is an illustration,
  // locked to displacement so a stationary sample holds the exact same pose.
  const fraction=Math.min(1,Math.max(0,m/distance))
  useLayoutEffect(()=>{
    const svg=rig.current?.querySelector('svg')
    if(!svg)return
    const launch=Math.max(0,1-m/2)
    animateSprinter(svg,.08+m/3.8,launch*launch,Math.max(0,1-m/16))
  },[m])
  return <div className="st-lane" data-photo={fraction>.9}>
    <div className="st-stadium" style={{transform:'translateX('+(-fraction*18)+'%)'}}/>
    <div className="st-hashmarks" style={{transform:'translateX('+(-m*31%88)+'px)'}}/>
    <div className="st-straight">
      <div className="st-finish-post"/>
      <div className="st-gates">
        {[0,.25,.5,.75,1].map(gate=><i key={gate} data-cleared={m+.01>=distance*gate}/>)}
      </div>
      <div className="st-progress" style={{transform:'scaleX('+fraction+')'}}/>
      <div className="st-pacer" data-moving={m>0} style={{transform:'translateX('+fraction*100+'%)'}} ref={rig}>
        <Athlete athlete={outfit}/>
      </div>
      <input type="range" min={0} max={distance} step={.1} value={m}
        aria-label="Streckenposition im Replay" aria-valuetext={replayDistance(m)}
        title="Zur ersten Überquerung springen" onChange={e=>goTo(Number(e.target.value))}/>
    </div>
  </div>
}

export function Replay({points,distance,ms,userId,path}:Pick<Run,'path'|'points'|'distance'|'ms'|'userId'>){
  const [elapsed,seek]=useState(0)
  const [playing,toggle]=useState(false)
  const [rate,speed]=useState(1)
  const [cut,recut]=useState(0)
  const pos=useRef(0)
  const onCourse=path?.length>1
  const splits=useMemo(()=>{
    if(onCourse||!points||points.length<2)return []
    return [0,1,2,3,4].flatMap(index=>{
      const m=distance*index/4
      const time=crossing(points,distance,ms,m)
      return time===null?[]:[{m,time}]
    })
  },[points,distance,ms,onCourse])
  useEffect(()=>{
    if(!playing)return
    let frame:number, last=0
    const start=performance.now(), initial=pos.current
    function render(now:number){
      pos.current=Math.min(ms,initial+Math.max(0,now-start)*rate)
      if(pos.current===ms||now-last>=30){
        seek(pos.current)
        last=now
      }
      if(pos.current<ms)frame=requestAnimationFrame(render)
      else {
        toggle(false)
        if(rate===.25)speed(1)
      }
    }
    const stop=()=>{if(document.hidden)toggle(false)}
    frame=requestAnimationFrame(render)
    document.addEventListener('visibilitychange',stop)
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',stop)}
  },[playing,rate,ms,cut])
  if(!points || points.length<2)return <p>Keine vollständige Spur für das Replay.</p>
  const m=atTime(points,elapsed)
  const jump=(time:number)=>{toggle(false);pos.current=time;seek(time)}
  function finale(){
    pos.current=Math.max(0,ms-1500)
    seek(pos.current)
    speed(.25)
    recut(n=>n+1)
    toggle(true)
  }
  const jumpDistance=(target:number)=>{
    const time=crossing(points,distance,ms,target)
    if(time!==null)jump(time)
  }
  return <section className="st-timeline aero-glass">
    <div className="st-readout">
      <small><Play size={14} fill="currentColor" aria-hidden/>Replay{!onCourse&&<em>Illustration</em>}</small>
      <span>{replayTime(elapsed)} · {replayDistance(m)}</span>
    </div>
    {onCourse?<RouteTrace path={path} progress={m}/>:<>
      <SprintLane userId={userId} m={m} distance={distance} goTo={jumpDistance}/>
      <div className="st-cuts" aria-label="Zur Zwischenzeit springen" role="group">
        {splits.map((split,index)=>{
          const next=splits[index+1]
          return <button key={index} onClick={()=>jump(split.time)}
            aria-current={elapsed>=split.time&&(!next||elapsed<next.time)?'step':undefined}>
            <small>{String(split.m).replace('.',',')} m</small>
            <span>{replayTime(split.time)}</span>
          </button>
        })}
      </div>
    </>}
    <div className="st-transport">
      <button aria-label={playing?'Pause':'Replay starten'} onClick={()=>{if(elapsed>=ms)pos.current=0;toggle(!playing)}}>{playing?<Pause/>:<Play/>}</button>
      <input type="range" min={0} max={ms} step={1} aria-label="Zeit im Replay" aria-valuetext={replayTime(elapsed)+' · '+replayDistance(m)} value={elapsed} onChange={e=>jump(Number(e.target.value))}/>
      <button aria-label="Wiedergabetempo" onClick={()=>speed(rate===1?2:rate===2?5:rate===5?0.5:1)}>{String(rate).replace('.',',')}×</button>
      <button className="st-slo" aria-label="Zielsprint in Zeitlupe" title="Letzte 1,5 Sekunden mit Vierteltempo" onClick={finale}>
        <Flag size={14} aria-hidden/>Zeitlupe
      </button>
    </div>
    <span className="st-reconstruction">Rekonstruktion · Zwischenwerte interpoliert</span>
  </section>
}

async function share(run:Run){
  const canvas=document.createElement('canvas')
  canvas.width=1080;canvas.height=1080
  const c=canvas.getContext('2d')
  if(!c)throw Error()
  const art=new Image()
  const chased=run.opponentMs && run.opponentMs<=run.ms
  art.src=chased?'/street/duel.webp':'/street/finish.webp'
  await art.decode()
  c.drawImage(art,(1080-1080*art.width/art.height)*(chased?1:.5),0,1080*art.width/art.height,1080)
  const shade=c.createLinearGradient(0,0,0,1080)
  shade.addColorStop(0,'#02458180');shade.addColorStop(.4,'#00123533');shade.addColorStop(1,'#001435ff')
  c.fillStyle=shade;c.fillRect(0,0,1080,1080)
  const logo=new Image()
  logo.src='/street/wordmark.svg'
  await logo.decode();c.drawImage(logo,52,52,560,144)
  c.save()
  c.transform(1,-.034,-.24,1,0,660)
  const foil=c.createLinearGradient(0,0,0,287)
  foil.addColorStop(0,'#83deff')
  foil.addColorStop(.025,'#097cbe88')
  foil.addColorStop(.36,'#03254cc9')
  foil.addColorStop(.98,'#001431de')
  foil.addColorStop(1,'#52d6ff')
  c.fillStyle=foil;c.fillRect(0,0,1230,287)
  for(let row=0;row<7;row++)for(let col=0;col<6;col++){
    c.fillStyle=(row+col)%2?'#011734bc':'#f3ffffbb'
    c.fillRect(926+col*41,row*41,41,41)
  }
  c.fillStyle='#caff17';c.fillRect(882,0,23,287)
  c.restore()
  c.font='italic 900 61px "Exo 2", sans-serif';c.fillStyle='#caff17'
  c.fillText((run.routeId?'STREET ROUTES':modeNames[run.mode].toUpperCase())+'  /  '+Math.round(run.distance)+' M',64,736,734)
  const chrome=c.createLinearGradient(0,759,0,888)
  chrome.addColorStop(0,'#b3edff')
  chrome.addColorStop(.36,'#fff')
  chrome.addColorStop(.54,'#97bad9')
  chrome.addColorStop(.74,'#fff')
  chrome.addColorStop(1,'#9bdbff')
  c.fillStyle=chrome;c.font='italic 900 158px "Exo 2", sans-serif'
  c.fillText(formatRaceTime(run.ms),60,885,732)
  c.fillStyle='#fff'
  c.font='500 33px "Exo 2", sans-serif';c.fillText('Persönliche Laufzeit  ·  Web-Beta  ·  ungeprüft',68,988)
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject()))
  const file=new File([blob],'RUNNIT.png',{type:'image/png'})
  if(navigator.canShare?.({files:[file]})) return navigator.share({files:[file]})
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

const modeNames={route:'Street Routes',duel:'1v1',solo:'Solo',ghost:'Ghost'}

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
  const delta=compared ? Math.abs(ms-opponentMs) : 0
  // A later review may still award a record badge. Do not start a second
  // crowd or interrupt a victory if the server responds mid-celebration.
  const [kind,celebrate]=useState<'win'|'record'|'finish'>()
  const complete=review?.complete
  useEffect(()=>{
    if(kind||historic||complete===false)return
    if(win)return celebrate('win')
    if(record)return celebrate('record')
    if(compared||mode==='duel')return
    if(complete)return celebrate('finish')
    const timer=setTimeout(()=>celebrate('finish'),550)
    return ()=>clearTimeout(timer)
  },[kind,historic,complete,win,record,compared,mode])
  const sound=mode!=='route'||readPref(run.userId,'audio')==='on'
  useEffect(()=>{
    if(!sound||historic||!compared||win||kind||record||complete===false)return
    let cancel:(()=>void)|undefined
    const timer=setTimeout(()=>{
      if(!raceSoundAllowed()||document.hidden)return
      const ctx=sharedRaceAudioContext()
      if(ctx?.state==='running')cancel=announce(ctx,delta===0?'draw':'loss')
    },520)
    return ()=>{clearTimeout(timer);cancel?.()}
  },[sound,historic,compared,win,kind,record,complete,delta])
  const gap=typeof pb==='number'?ms-pb:null
  const focus=win?formatRaceTime(delta)+' Vorsprung':compared
    ? delta===0?'Gleiche Zeit. Wer holt die Revanche?':formatRaceTime(delta)+' bis zum Gleichstand'
    :review?.complete&&pb===null?'Erste Zeit über '+Math.round(distance)+' m'
    :gap===0?'Bestzeit eingestellt!':gap>0?formatRaceTime(gap)+' bis zur Bestzeit':''
  const cheer=kind && !historic && review?.complete!==false
  return <section className="st-result" data-podium={cheer?kind:undefined}>
    <header className={win||!compared?'st-victory':'st-chase'}>
      <small><Flag size={16} aria-hidden/> {modeNames[mode]} · {Math.round(distance)} m · Web-Beta</small>
      {cheer&&<Celebration kind={kind} userId={run.userId} repeatable race
        sound={sound}/>}
      {focus&&!record&&<span className="st-gap">{win&&<Trophy size={15} aria-hidden/>}{focus}</span>}
      <div className="st-verdict" role="status" aria-atomic="true">
        <h2>{heading}</h2><b>{formatRaceTime(ms)}</b>
      </div>
    </header>
    {record&&<div className="st-record"><Trophy size={20} aria-hidden/>Neue Bestzeit!<strong>−{formatRaceTime(pb-ms)}</strong></div>}
    {review?.complete===false&&<p>Kein bestätigter Vergleich. Keine Rangwertung.</p>}
    <div className="st-classification">
      {compared&&<section className="st-race-pair aero-glass">
        <div className="st-readout">
          <small>{mode==='ghost'?'Du vs. Ghost':'Zeitvergleich'}</small>
          <span>{delta>0?formatRaceTime(delta)+(win?' vorn':' zurück'):'Zeitgleich'}</span>
        </div>
        {/* Bar length is relative speed over this same course, never a rank. */}
        {[ms,opponentMs].map((time,i)=><div className="st-split" key={i}>
          <strong>{i===0?'Du':mode==='ghost'?'Ghost':mode==='duel'?'Rivale':'Vergleich'}</strong>
          <div aria-hidden><i style={{width:Math.min(ms,opponentMs)/time*100+'%'}}/></div>
          <b>{formatRaceTime(time)}</b>
        </div>)}
      </section>}
      <div className="st-race-data aero-glass">
        {typeof pb==='number'&&!record&&<div className="st-row"><Trophy size={20}/>Bisherige Bestzeit<strong>{formatRaceTime(pb)}</strong></div>}
        {review?.rank&&<div className="st-row"><Flag size={20}/>Testrang im Ziel<strong>{review.previous?'#'+review.previous+' → ':''}#{review.rank}</strong></div>}
        <Link className="st-row st-metrics" to={run.userId&&run.userId!=='guest'?'/community-profile/'+run.userId:'/profile'}>
          <img src="/street/finish-helix.webp" width={39} height={52} alt=""/><span>Runner DNA<small>{run.speed>0?'Spitze '+(run.speed*3.6).toFixed(1).replace('.',',')+' km/h':review?.complete?'Ø '+(distance*3600/ms).toFixed(1).replace('.',',')+' km/h':'Zum Profil'}</small></span>
          {run.steps>0&&<span>{run.steps} Schritte</span>}<ChevronRight size={18}/>
        </Link>
      </div>
    </div>
    <Replay {...run}/>
    <div className="st-duo">
      {cityMode?<Link className="aero-button" to="/rivals">Demo-Crew</Link>:<button className="aero-button" onClick={()=>share(run).catch(e=>{if(e.name!=='AbortError')setNote('Teilen nicht möglich.')})}><Share2 size={16}/>Karte teilen</button>}
      <Link className="aero-cta" to={routeId?'/routes?id='+routeId:mode==='duel'?'/map?distance='+distance:'/races?distance='+distance+'&mode='+mode}><RotateCcw size={16}/>{compared?'Revanche':'Nochmal'}</Link>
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
  return <main className="aero-page st-history"><div className="aero-wrap st-stack">
    <header className="st-history-head">
      {selected?<button className="aero-glass" aria-label="Zurück zum Verlauf" onClick={()=>{request.current?.abort();open(undefined)}}><ArrowLeft/></button>:<Link className="aero-glass" to="/profile" aria-label="Profil"><ArrowLeft/></Link>}
      <div><small><History size={17} aria-hidden/>Verlauf</small><h1>Meine Rennen</h1></div>
    </header>
    {error&&<p role="alert">{error}</p>}
    {selected&&<Result key={selected.id} {...selected} userId={userId} routeId={selected.route_id} historic/>}
    <section className="aero-glass st-box st-ledger">
      <small>LETZTE 200 LÄUFE · UNGEPRÜFTE TESTWERTE</small>
      {!runs&&!error && <p>Läufe werden geladen …</p>}
      {runs?.length===0&&<><h2>Dein erster Lauf wartet.</h2><Link to="/races" className="aero-cta"><Flag/>Zum Start</Link></>}
      {runs?.map(r=><button key={r.id} className="st-row" aria-pressed={selected?.id===r.id} onClick={async()=>{
        request.current?.abort();const c=request.current=new AbortController()
        try{
          const data=await api('run.read',{id:r.id},c.signal)
          if(!c.signal.aborted){open(data);warn('');window.scrollTo(0,0)}
        }catch{if(!c.signal.aborted)warn('Lauf nicht abrufbar.')}
      }}>
        <i data-mode={r.mode} aria-hidden/>
        <span>{Math.round(r.distance)} m · {modeNames[r.mode]}<small>{new Date(r.created).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})}</small></span><strong>{formatRaceTime(r.ms)}</strong><ChevronRight size={16}/></button>)}
    </section>
  </div></main>
}
