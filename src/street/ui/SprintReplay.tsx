import { memo, useState, useEffect, useRef, useMemo, useLayoutEffect } from 'react'
import { Flag, Maximize2, X, Pause, Play } from 'lucide-react'
import ReplayRunner from '../motion/ReplayRunner'
import RouteTrace from '../RouteTrace'
import { atTime, type Progress, type Point } from '../geometry'
import { formatRaceTime } from '../../lib/runnerHistory'
import { isRecordedDistance } from '../../lib/sprintDistance'
import { raceCentiseconds, formatRaceClock } from '../../lib/raceTimeDisplay'
import Sprinter, { animateSprinter } from '../motion/Sprinter'
import { getLook, type Look } from '../motion/settings'
import { teamModel } from '../motion/studio/teamLook'
import './timing.css'
import './finish.css'

// The parent owns evidence, eligibility and account lifetime. The replay
// receives only relative progress and, for routes, the planned course.
export type SprintReplayProps = {
  userId:string
  distance:number
  ms:number
  points?:Progress[]
  path?:Point[]
  mode?:'solo'|'ghost'|'duel'|'route'
  label?:string
}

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
const replayDistance=(m:number)=>m.toFixed(1).replace('.',',')+' m'

function SprintLane({outfit,m,distance,goTo,expanded,follow,ready}:{ready:number,follow:boolean,expanded:boolean,outfit:Look,m:number,distance:number,goTo:(m:number)=>void}){
  const rig=useRef<HTMLDivElement>(null)
  // Horizontal position is trace data. The joint cycle is an illustration,
  // locked to displacement so a stationary sample holds the exact same pose.
  const fraction=Math.min(1,Math.max(0,m/distance))
  useLayoutEffect(()=>{
    const svg=rig.current?.querySelector<SVGSVGElement>('svg.stride')
    if(!svg)return
    const launch=Math.max(0,1-m/2)
    animateSprinter(svg,.08+m/3.8,launch*launch,Math.max(0,1-m/16))
  },[m])
  // A tracking shot in the result leaves the narrow space between the
  // two readouts clear for the head. Markers always use the full distance.
  const camera=follow?.45+fraction*.04:fraction
  const flag=follow?camera+Math.min(.5,(1-fraction)*distance/14):1
  return <div className="st-lane" data-photo={follow?distance-m<1:fraction>.9}>
    <div className="st-stadium" style={{transform:'translateX('+(-fraction*18)+'%)'}}/>
    <div className="st-hashmarks" style={{transform:'translateX('+(-m*31%88)+'px)'}}/>
    <div className="st-straight">
      <div className="st-finish-post" style={{left:flag*100+'%'}}/>
      <div className="st-gates">
        {[0,.25,.5,.75,1].map(gate=><i key={gate} data-cleared={m+.01>=distance*gate}/>)}
      </div>
      <div className="st-progress" style={{transform:'scaleX('+fraction+')'}}/>
      <div className="st-pacer" data-moving={m>0} style={{transform:'translateX('+camera*100+'%)'}} ref={rig}>
        {expanded&&<ReplayRunner look={outfit} ready={ready} m={m} distance={distance}/>}
        <Athlete athlete={outfit}/>
      </div>
      <input type="range" min={0} max={distance} step={.1} value={m}
        aria-label="Streckenposition im Replay" aria-valuetext={replayDistance(m)}
        title="Zur ersten Überquerung springen" onChange={e=>goTo(Number(e.target.value))}/>
    </div>
  </div>
}

export default function SprintReplay({points,distance,ms,userId,path,mode,label='RUNNIT'}:SprintReplayProps){
  // The set animation is a visual lead-in only. Never pass negative
  // time to the trace, controls, split selection or race clock.
  const leadIn=780
  const [playing,toggle]=useState(false)
  const [stamp,seek]=useState(0)
  const elapsed=Math.max(0,stamp)
  const ready=stamp<0?1+stamp/leadIn:stamp>0||playing?1:0
  const [rate,speed]=useState(1)
  const [cut,recut]=useState(0)
  const theater=useRef<HTMLDialogElement>(null)
  const inline=useRef<HTMLElement>(null)
  const [expanded,expand]=useState(0)
  useLayoutEffect(()=>{
    if(expanded && !theater.current?.open)theater.current?.showModal()
  },[expanded])
  // Freeze one outfit per view. A quick tap before the model finishes
  // loading must use the same start sequence as a tap after the first draw.
  const outfit=useMemo(()=>getLook(userId),[userId,expanded])
  const pos=useRef(0)
  const onCourse=path?.length>1
  const replayTime=(t:number)=>onCourse||mode==='route'?formatRaceClock(t):t?formatRaceTime(t):'0,00 s'
  const canExpand=!onCourse&&mode!=='route'&&isRecordedDistance(distance)
  const splits=useMemo(()=>{
    if(onCourse||!points||points.length<2)return []
    return [0,1,2,3,4].flatMap(index=>{
      const m=distance*index/4
      const time=crossing(points,distance,ms,m)
      return time===null?[]:[{m,time}]
    })
  },[points,distance,ms,onCourse])
  // Four equal distances. Never award a section to a missing first
  // crossing or separate times that tie at the displayed precision.
  const sectors=useMemo(()=>{
    if(splits.length!==5)return []
    const rows=splits.slice(1).map(({m,time},i)=>({
      label:[splits[i].m,m].map(x=>String(x).replace('.',',')).join('–'),
      from:splits[i].time,to:time,duration:time-splits[i].time
    }))
    // A trace containing only its endpoints supports an interpolated
    // illustration, not a meaningful comparison of four sections.
    if(rows.some(row=>row.duration<=0||!points?.some(p=>p.ms>row.from&&p.ms<=row.to)))return []
    const best=Math.min(...rows.map(row=>raceCentiseconds(row.duration)))
    const slowest=Math.max(...rows.map(row=>row.duration))
    const tied=best===raceCentiseconds(slowest)
    return rows.map(row=>({...row,fastest:!tied&&best===raceCentiseconds(row.duration),
      width:row.duration/slowest*100+'%'}))
  },[splits,points])
  useEffect(()=>{
    if(!playing)return
    let frame:number, last=0, next=0
    const start=performance.now(), initial=pos.current
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
    const interval=1000/60
    function render(now:number){
      pos.current=Math.min(ms,initial+Math.max(0,now-start)*rate)
      // The dialog may open or close mid-run. Change only the paint
      // cadence, keeping the same playback clock and exact finish time.
      const smooth=theater.current?.open&&!reduced.matches
      if(pos.current===ms||(smooth?now+1>=next:now-last>=30)){
        seek(pos.current)
        last=now
        // Keep sub-millisecond rounding from dropping every other frame
        // at 60 Hz. After a stall, skip missed frames instead of queuing.
        next=smooth&&next&&now-next<interval?next+interval:now+interval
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
  const readout=<span>{replayTime(elapsed)} · {replayDistance(m)}</span>
  function play(){
    if(!playing&&(elapsed>=ms||stamp===0)){
      const team=theater.current?.open&&teamModel(outfit)!==undefined
      pos.current=team&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches?-leadIn:0
      seek(pos.current)
    }
    toggle(!playing)
  }
  const controls=<>
    {onCourse?<RouteTrace path={path} progress={m}/>:<>
      <SprintLane ready={ready} follow={canExpand&&!expanded} expanded={expanded>0} outfit={outfit} m={m} distance={distance} goTo={jumpDistance}/>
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
      <button aria-label={playing?'Pause':'Replay starten'} onClick={play}>{playing?<Pause/>:<Play/>}</button>
      <input type="range" min={0} max={ms} step={1} aria-label="Zeit im Replay"
        style={{backgroundSize:(elapsed/ms*100)+'% 6px,100% 6px'}}
        aria-valuetext={replayTime(elapsed)+' · '+replayDistance(m)} value={elapsed} onChange={e=>jump(Number(e.target.value))}/>
      <button aria-label="Wiedergabetempo" onClick={()=>speed(rate===1?2:rate===2?5:rate===5?0.5:1)}>{String(rate).replace('.',',')}×</button>
      <button className="st-slo" aria-label="Zielsprint in Zeitlupe" title="Letzte 1,5 Sekunden mit Vierteltempo" onClick={finale}>
        <Flag size={14} aria-hidden/>Zeitlupe
      </button>
    </div>
    <span className="st-reconstruction">{onCourse?'Rekonstruktion':'Illustration'} · Zwischenwerte interpoliert</span>
  </>
  return <>
    <section ref={inline} className="st-timeline aero-glass" style={expanded?{height:expanded}:undefined}>
      <div className="st-readout">
        {!canExpand?<small><Play size={14} fill="currentColor" aria-hidden/>Replay</small>:
          <button type="button" className="st-expand" aria-label="Replay vergrößern" aria-haspopup="dialog"
            onClick={e=>{e.currentTarget.focus({preventScroll:true});expand(inline.current?.offsetHeight||1)}}>
            <Maximize2 size={17} aria-hidden/> Replay
          </button>}
        {readout}
      </div>
      {!expanded&&controls}
    </section>
    {canExpand&&<dialog className="st-theater" ref={theater} aria-label="Sprint-Replay" onClose={()=>{if(pos.current<0)jump(0);expand(0)}}>
      {expanded>0&&<section className="st-timeline">
        <div className="st-cut-title">
          <div><small>{label} · {distance} m</small><h2>Sprint Replay</h2></div>
          <button type="button" aria-label="Replay schließen" className="st-close aero-glass" onClick={()=>theater.current?.close()}><X/></button>
        </div>
        <div className="st-clock"><b>{replayTime(elapsed)}</b><span>{stamp<0?(ready<.45?'Startposition':'Fertig'):replayDistance(m)}</span></div>
        {controls}
        {sectors.length>0&&<section className="st-sectors" aria-label="Abschnittszeiten">
          <div><h3>Abschnitte</h3><span>{sectors.some(s=>s.fastest)?<><Flag size={14} aria-hidden/> Schnellste Zeit</>:'Zeitgleich'}</span></div>
          {sectors.map((sector,i)=><button type="button" key={sector.label} data-fast={sector.fastest}
            aria-label={sector.label+' Meter, '+replayTime(sector.duration)+(sector.fastest?', schnellste Zeit':'')+'. Zum Abschnitt springen'}
            aria-current={elapsed>=sector.from&&(elapsed<sector.to||i===3)?'step':undefined}
            onClick={()=>jump(sector.from)}>
            <span>{sector.label} m</span><i><i style={{width:sector.width}}/></i>
            <b>{sector.fastest&&<Flag size={14} aria-hidden/>}{replayTime(sector.duration)}</b>
          </button>)}
        </section>}
      </section>}
    </dialog>}
  </>
}
